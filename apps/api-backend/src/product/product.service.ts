import { Injectable, NotFoundException, BadRequestException, ForbiddenException, ConflictException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from '../notifications/sms.service';
import { NotificationService  } from '../notifications/notification.service';
import { ReservationExpiryService, paymentWindowMs } from './reservation-expiry.service';

/** Days a buyer has to confirm or dispute after the seller marks delivery (DELIVERY_AUTO_CONFIRM_DAYS, default 5). */
export function autoConfirmDays(): number {
  const d = Number(process.env.DELIVERY_AUTO_CONFIRM_DAYS);
  return Number.isFinite(d) && d >= 1 ? d : 5;
}

/** Optional map pin, rounded to about 1 km so a farm's exact spot is never published. */
export function coarsePin(lat: unknown, lng: unknown): { lat?: number; lng?: number } {
  const a = Number(lat);
  const b = Number(lng);
  if (lat === undefined || lat === null || lng === undefined || lng === null || lat === '' || lng === '') return {};
  if (!Number.isFinite(a) || !Number.isFinite(b) || Math.abs(a) > 90 || Math.abs(b) > 180) {
    throw new BadRequestException('That location pin is not valid.');
  }
  return { lat: Math.round(a * 100) / 100, lng: Math.round(b * 100) / 100 };
}

/** Listing pages: default and hard cap keep one request from loading the whole table. */
const MAX_PAGE = 300;
const roundMoney = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const PRODUCT_UNITS = new Set(['bags', 'kg', 'tons', 'crates', 'baskets']);
function pageSize(v: unknown) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, MAX_PAGE) : MAX_PAGE;
}
function pageOffset(v: unknown) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? Math.min(n, 100000) : 0;
}

@Injectable()
export class ProductService {
  constructor(
    private prisma: PrismaService,
    private sms: SmsService,
    private notifications: NotificationService,
    private expiry: ReservationExpiryService,
  ) {}

  // --- MARKETPLACE LOGIC ---
  // Only KYC-verified farmers (or admins) may post listings.
  private async assertVerified(userId: string) {
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found.');
    if (user.isSuspended) throw new ForbiddenException('This account is suspended. Contact AgriFlow support.');
    if (!user.isAdmin && !['FARMER', 'BOTH'].includes(user.accountType || 'FARMER')) {
      throw new ForbiddenException('A farmer or both-role account is required to publish produce or machinery listings.');
    }
    if (!user.isAdmin && user.kycStatus !== 'VERIFIED') {
      throw new ForbiddenException('Your account must be verified before you can post listings. Submit your ID in Profile.');
    }
  }

  async create(data: any) {
    await this.assertVerified(data.farmerId);
    const crop = typeof data.crop === 'string' ? data.crop.trim() : '';
    const location = typeof data.location === 'string' ? data.location.trim() : '';
    const unit = typeof data.unit === 'string' ? data.unit.trim().toLowerCase() : '';
    const price = Number(data.price);
    const quantity = Number(data.quantity);
    const images = data.images === undefined ? [] : data.images;

    if (!crop || crop.length > 80) throw new BadRequestException('Crop name is required and must be 80 characters or fewer.');
    if (!location || location.length > 120) throw new BadRequestException('Location is required and must be 120 characters or fewer.');
    if (!PRODUCT_UNITS.has(unit)) throw new BadRequestException('Choose a supported listing unit.');
    if (!Number.isFinite(price) || price <= 0 || price >= 1_000_000_000_000) throw new BadRequestException('Enter a valid price greater than zero.');
    if (!Number.isFinite(quantity) || quantity <= 0 || quantity > 1_000_000_000) throw new BadRequestException('Enter a valid quantity greater than zero.');
    if (!Array.isArray(images) || images.length > 5 || images.some((image: unknown) => {
      if (typeof image !== 'string' || image.length > 2048) return true;
      try {
        const url = new URL(image);
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        return url.protocol !== 'https:' || url.hostname !== 'res.cloudinary.com' || !cloudName || url.pathname.split('/')[1] !== cloudName;
      } catch { return true; }
    })) throw new BadRequestException('Add up to five valid AgriFlow Cloudinary images.');
    return this.prisma.product.create({
      data: {
        crop, quantity, price: roundMoney(price), unit, location,
        farmerId: data.farmerId, images,
        ...coarsePin(data.lat, data.lng),
      },
    });
  }

  /** Verified flag, profile picture and rating summary for a set of sellers. */
  private async sellerBadges(ids: string[]) {
    const unique = [...new Set(ids)];
    const [accounts, ratings] = await Promise.all([
      this.prisma.farmer.findMany({ where: { id: { in: unique } }, select: { id: true, kycStatus: true, avatarUrl: true } }),
      this.prisma.rating.groupBy({ by: ['farmerId'], where: { farmerId: { in: unique } }, _avg: { stars: true }, _count: { _all: true } }),
    ]);
    const map = new Map<string, { verified: boolean; avatarUrl: string | null; ratingAvg: number | null; ratingCount: number }>();
    for (const a of accounts) map.set(a.id, { verified: a.kycStatus === 'VERIFIED', avatarUrl: a.avatarUrl ?? null, ratingAvg: null, ratingCount: 0 });
    for (const r of ratings) {
      const entry = map.get(r.farmerId);
      if (entry) {
        entry.ratingAvg = r._avg.stars === null ? null : Math.round(r._avg.stars * 10) / 10;
        entry.ratingCount = r._count._all;
      }
    }
    return map;
  }

  async findAll(limit?: unknown, offset?: unknown) {
    await this.expiry.sweepIfStale();
    const products = await this.prisma.product.findMany({
      where: { status: 'AVAILABLE' },
      take: pageSize(limit),
      skip: pageOffset(offset),
      include: {
        farmer: { select: { name: true, phone: true, location: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const badges = await this.sellerBadges(products.map((p) => p.farmerId));
    return products.map((p) => ({ ...p, farmer: { ...p.farmer, ...badges.get(p.farmerId) } }));
  }

  /** Buyer rates the seller once, after confirming delivery. */
  async rateTransaction(transactionId: string, buyerId: string, stars: unknown, comment?: unknown) {
    const value = Number(stars);
    if (!Number.isInteger(value) || value < 1 || value > 5) throw new BadRequestException('Choose 1 to 5 stars.');
    const text = typeof comment === 'string' ? comment.trim().slice(0, 300) : '';
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!deal) throw new NotFoundException('Transaction not found');
    if (deal.buyerId !== buyerId) throw new ForbiddenException('Only the buyer can rate this seller.');
    if (deal.farmerId === buyerId) throw new BadRequestException('You cannot rate yourself.');
    if (deal.status !== 'COMPLETED') throw new BadRequestException('You can rate a seller after you confirm delivery.');
    try {
      await this.prisma.rating.create({
        data: { transactionId, farmerId: deal.farmerId, buyerId, stars: value, comment: text || null },
      });
    } catch (e: any) {
      if (e?.code === 'P2002') throw new ConflictException('You have already rated this deal.');
      throw e;
    }
    return { ok: true };
  }

  async createEquipment(data: any) {
    await this.assertVerified(data.ownerId);
    const name = typeof data.name === 'string' ? data.name.trim() : '';
    const type = typeof data.type === 'string' ? data.type.trim() : '';
    const location = typeof data.location === 'string' ? data.location.trim() : '';
    const rateUnit = typeof data.rateUnit === 'string' ? data.rateUnit.trim() : '';
    const rentalRate = Number(data.rentalRate);

    if (!name || !type || !location || !rateUnit || !data.ownerId) {
      throw new BadRequestException('Name, equipment type, location, rental rate unit and owner are required.');
    }
    if (!Number.isFinite(rentalRate) || rentalRate <= 0) {
      throw new BadRequestException('Enter a valid rental rate greater than zero.');
    }
    if (!['hour', 'day', 'week'].includes(rateUnit)) {
      throw new BadRequestException('Rental rate unit must be hour, day or week.');
    }

    const owner = await this.prisma.farmer.findUnique({ where: { id: data.ownerId } });
    if (!owner) throw new NotFoundException('Equipment owner not found.');

    return this.prisma.equipment.create({
      data: {
        name,
        type,
        description: typeof data.description === 'string' ? data.description.trim() : null,
        rentalRate,
        rateUnit,
        location,
        ownerId: data.ownerId,
        images: Array.isArray(data.images) ? data.images.filter((image: unknown) => typeof image === 'string') : [],
      },
      include: { owner: { select: { name: true, phone: true, location: true } } },
    });
  }

  async findAllEquipment(limit?: unknown, offset?: unknown) {
    const items = await this.prisma.equipment.findMany({
      where: { availability: 'AVAILABLE' },
      take: pageSize(limit),
      skip: pageOffset(offset),
      include: { owner: { select: { name: true, phone: true, location: true } } },
      orderBy: { createdAt: 'desc' },
    });
    const badges = await this.sellerBadges(items.map((i) => i.ownerId));
    return items.map((i) => ({ ...i, owner: { ...i.owner, ...badges.get(i.ownerId) } }));
  }

  async getMyListings(userId: string) {
    return this.prisma.product.findMany({
      where: { farmerId: userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  // Farmer marks their own listing as sold (e.g. sold offline/in person,
  // outside the app's escrow flow).
  async markAsSold(productId: string, farmerId: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.farmerId !== farmerId) {
      throw new ForbiddenException('You do not own this listing.');
    }
    if (product.status !== 'AVAILABLE') {
      throw new BadRequestException('Only available listings can be marked as sold.');
    }

    const changed = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.product.updateMany({ where: { id: productId, farmerId, status: 'AVAILABLE' }, data: { status: 'SOLD' } });
      if (claimed.count !== 1) throw new BadRequestException('This listing is no longer available.');
      await tx.transaction.updateMany({ where: { productId, status: 'PENDING' }, data: { status: 'REJECTED' } });
      return tx.product.findUnique({ where: { id: productId } });
    });
    return changed;
  }

  // Farmer removes a listing. True delete if it has no transaction
  // history at all; otherwise a soft "REMOVED" status to preserve
  // deal/offer history integrity (Transaction rows reference the product).
  async removeListing(productId: string, farmerId: string) {
    const product = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!product) throw new NotFoundException('Product not found');
    if (product.farmerId !== farmerId) {
      throw new ForbiddenException('You do not own this listing.');
    }
    if (product.status !== 'AVAILABLE') {
      throw new BadRequestException('Only available listings can be removed. This one is already locked, sold, or removed.');
    }

    return this.prisma.$transaction(async (tx) => {
      const transactionCount = await tx.transaction.count({ where: { productId } });
      const claimed = await tx.product.updateMany({ where: { id: productId, farmerId, status: 'AVAILABLE' }, data: { status: 'REMOVED' } });
      if (claimed.count !== 1) throw new BadRequestException('This listing is no longer available.');
      await tx.transaction.updateMany({ where: { productId, status: 'PENDING' }, data: { status: 'REJECTED' } });
      if (transactionCount === 0) {
        await tx.product.delete({ where: { id: productId } });
        return { deleted: true, removed: false, productId };
      }
      const updated = await tx.product.findUnique({ where: { id: productId } });
      return { deleted: false, removed: true, product: updated };
    });
  }

  // --- OFFER / ESCROW / DEALS LOGIC ---

  // Ensures a Buyer record exists for a given Farmer, using the SAME id
  // as the Farmer. This lets any registered farmer also act as a buyer
  // without a separate buyer registration flow, while keeping
  // Transaction.buyerId consistent with the logged-in user's id
  // everywhere else in the app (e.g. DealsScreen's isBuyer checks).
  private async ensureBuyerRecord(farmerId: string) {
    const farmer = await this.prisma.farmer.findUnique({ where: { id: farmerId } });
    if (!farmer) throw new NotFoundException('User not found');
    if (farmer.isSuspended) throw new ForbiddenException('This account is suspended. Contact AgriFlow support.');

    return this.prisma.buyer.upsert({
      where: { id: farmerId },
      update: { name: farmer.name, phone: farmer.phone },
      create: { id: farmerId, name: farmer.name, phone: farmer.phone },
    });
  }

  private async assertBuyer(userId: string) {
    const user = await this.prisma.farmer.findUnique({ where: { id: userId } });
    if (!user) throw new NotFoundException('Account not found.');
    if (user.isSuspended) throw new ForbiddenException('This account is suspended. Contact AgriFlow support.');
    if (!['BUYER', 'BOTH'].includes(user.accountType || 'FARMER')) {
      throw new ForbiddenException('A buyer or both-role account is required to make purchases.');
    }
  }

  // 1. Buyer places an offer on a product. Product stays AVAILABLE so
  //    multiple buyers can offer; farmer picks who to accept.
  async createOffer(productId: string, buyerId: string, proposedAmount?: unknown) {
    await this.assertBuyer(buyerId);
    const product = await this.prisma.product.findUnique({
      where: { id: productId },
      include: { farmer: true },
    });

    if (!product) throw new NotFoundException('Product not found');
    if (product.status !== 'AVAILABLE') {
      throw new BadRequestException('This product is no longer available.');
    }
    if (product.farmerId === buyerId) {
      throw new BadRequestException('You cannot make an offer on your own listing.');
    }

    // Auto-create/refresh the matching Buyer record for this user
    await this.ensureBuyerRecord(buyerId);

    const existingOffer = await this.prisma.transaction.findFirst({
      where: { productId, buyerId, status: 'PENDING' },
    });
    if (existingOffer) {
      throw new BadRequestException('You already have a pending offer on this product.');
    }

    const amount = this.validOfferAmount(proposedAmount, product.price);
    const serviceFee = roundMoney(amount * 0.03); // AgriFlow 3% revenue

    const offer = await this.prisma.transaction.create({
      data: {
        productId,
        buyerId,
        farmerId: product.farmerId,
        totalAmount: amount,
        serviceFee,
        status: 'PENDING',
        offerBy: 'BUYER',
      },
    });

    await this.sms.sendSms(
      product.farmer.phone,
      `AgriFlow: New offer of ₦${amount.toLocaleString()} received for your ${product.crop}. Open the app to accept, counter or decline.`,
    );
    await this.notifications.create(
      product.farmerId,
      `New offer of ₦${amount.toLocaleString()} received for your ${product.crop}.`,
      'OFFER_RECEIVED',
    );

    return offer;
  }

  /** An offer is the asking price, or a price between 30% of it and the asking price. */
  private validOfferAmount(raw: unknown, asking: number): number {
    if (raw === undefined || raw === null || raw === '') return asking;
    const n = Math.round(Number(raw) * 100) / 100;
    if (!Number.isFinite(n) || n <= 0) throw new BadRequestException('Enter a valid price.');
    if (n > asking) throw new BadRequestException('The price cannot be higher than the asking price.');
    if (n < asking * 0.3) throw new BadRequestException('That price is too low. Offer at least 30% of the asking price.');
    return n;
  }

  /** Whose turn it is: the person who did not make the current price. */
  private responderId(offer: { buyerId: string; farmerId: string; offerBy: string }) {
    return offer.offerBy === 'BUYER' ? offer.farmerId : offer.buyerId;
  }

  async counterOffer(transactionId: string, userId: string, amount: unknown) {
    const offer = await this.prisma.transaction.findUnique({ where: { id: transactionId }, include: { product: true } });
    if (!offer) throw new NotFoundException('Offer not found');
    if (offer.buyerId !== userId && offer.farmerId !== userId) throw new ForbiddenException('You are not a participant in this offer.');
    if (offer.status !== 'PENDING') throw new BadRequestException('This offer is no longer pending.');
    if (this.responderId(offer) !== userId) throw new BadRequestException('Wait for the other person to respond to your price.');
    if (amount === undefined || amount === null || amount === '') throw new BadRequestException('Enter your price.');
    const price = this.validOfferAmount(amount, offer.product.price);
    const me = userId === offer.farmerId ? 'FARMER' : 'BUYER';
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'PENDING', offerBy: offer.offerBy },
      data: { totalAmount: price, serviceFee: roundMoney(price * 0.03), offerBy: me },
    });
    if (claimed.count !== 1) throw new BadRequestException('This offer just changed. Refresh and try again.');
    const otherId = me === 'FARMER' ? offer.buyerId : offer.farmerId;
    await this.notifications.create(
      otherId,
      `${me === 'FARMER' ? 'The seller' : 'The buyer'} proposed ₦${price.toLocaleString()} for ${offer.product.crop}. Open Deals to accept, counter or decline.`,
      'OFFER_COUNTERED',
    );
    return this.prisma.transaction.findUnique({ where: { id: transactionId } });
  }

  async getMessages(transactionId: string, userId: string) {
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId }, select: { buyerId: true, farmerId: true } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== userId && deal.farmerId !== userId) throw new ForbiddenException('This chat is private to the buyer and seller.');
    return this.prisma.dealMessage.findMany({ where: { transactionId }, orderBy: { createdAt: 'asc' }, take: 200 });
  }

  async sendMessage(transactionId: string, userId: string, body: unknown) {
    const text = String(body ?? '').trim();
    if (!text) throw new BadRequestException('Type a message first.');
    if (text.length > 500) throw new BadRequestException('Keep messages under 500 characters.');
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId }, include: { product: { select: { crop: true } } } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== userId && deal.farmerId !== userId) throw new ForbiddenException('This chat is private to the buyer and seller.');
    if (['REJECTED', 'CANCELLED', 'EXPIRED'].includes(deal.status)) throw new BadRequestException('This deal is closed.');
    const count = await this.prisma.dealMessage.count({ where: { transactionId } });
    if (count >= 200) throw new BadRequestException('This chat is full. Contact support if you need help.');
    const recent = await this.prisma.dealMessage.findFirst({
      where: { transactionId, senderId: userId, createdAt: { gte: new Date(Date.now() - 10 * 60 * 1000) } },
    });
    const message = await this.prisma.dealMessage.create({ data: { transactionId, senderId: userId, body: text } });
    if (!recent) {
      const otherId = userId === deal.buyerId ? deal.farmerId : deal.buyerId;
      await this.notifications.create(otherId, `New message about ${deal.product.crop}. Open Deals to read it.`, 'DEAL_MESSAGE');
    }
    return message;
  }

  // 2. Farmer accepts an offer: reserves the product pending payment,
  //    and auto-rejects any other pending offers on the same product.
  async acceptOffer(transactionId: string, userId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const offer = await tx.transaction.findUnique({
        where: { id: transactionId },
        include: { product: true, buyer: true },
      });
      if (!offer) throw new NotFoundException('Offer not found');
      if (offer.farmerId !== userId && offer.buyerId !== userId) throw new ForbiddenException('You are not authorized to act on this offer.');
      if (offer.status !== 'PENDING') throw new BadRequestException('This offer is no longer pending.');
      if (this.responderId(offer) !== userId) throw new BadRequestException('Wait for the other person to respond to your price.');

      // The conditional product claim is the serialization point: only one
      // concurrent accept/mark-sold operation can move AVAILABLE away.
      const productClaim = await tx.product.updateMany({
        where: { id: offer.productId, status: 'AVAILABLE' },
        data: { status: 'RESERVED_AWAITING_PAYMENT' },
      });
      if (productClaim.count !== 1) throw new BadRequestException('This product has already been committed to another buyer.');

      const accepted = await tx.transaction.updateMany({
        where: { id: transactionId, status: 'PENDING' },
        data: { status: 'AWAITING_PAYMENT', paymentStatus: 'UNPAID', paymentDueAt: new Date(Date.now() + paymentWindowMs()) },
      });
      if (accepted.count !== 1) throw new BadRequestException('This offer just changed. Refresh and try again.');

      const otherOffers = await tx.transaction.findMany({
        where: { productId: offer.productId, status: 'PENDING', id: { not: transactionId } },
        include: { buyer: true },
      });
      const rejected = [];
      for (const other of otherOffers) {
        const changed = await tx.transaction.updateMany({
          where: { id: other.id, status: 'PENDING' }, data: { status: 'REJECTED' },
        });
        if (changed.count === 1) rejected.push(other);
      }
      const acceptedOffer = await tx.transaction.findUnique({ where: { id: transactionId } });
      return { acceptedOffer, offer, rejected };
    });

    // External side effects happen only after the state transition commits.
    const { offer, rejected } = result;
    for (const other of rejected) {
      await Promise.allSettled([
        this.sms.sendSms(other.buyer.phone, 'AgriFlow: Your offer on this listing was not accepted — it has been secured by another buyer.'),
        this.notifications.create(other.buyerId, `Your offer on ${offer.product.crop} was not accepted — secured by another buyer.`, 'OFFER_REJECTED'),
      ]);
    }
    const hours = Math.round(paymentWindowMs() / 3600000);
    if (userId === offer.farmerId) {
      await Promise.allSettled([
        this.sms.sendSms(offer.buyer.phone, `AgriFlow: Your offer of ₦${offer.totalAmount.toLocaleString()} was accepted. Open the app to pay securely within ${hours}h. Never send money outside the app.`),
        this.notifications.create(offer.buyerId, `Your offer of ₦${offer.totalAmount.toLocaleString()} on ${offer.product.crop} was accepted. Pay within ${hours}h to secure it. Never send money outside the app.`, 'OFFER_ACCEPTED'),
      ]);
    } else {
      await this.notifications.create(offer.farmerId, `The buyer accepted your price of ₦${offer.totalAmount.toLocaleString()} for ${offer.product.crop}. They have ${hours}h to pay; you will be notified when it is secured.`, 'OFFER_ACCEPTED').catch(() => undefined);
    }
    return result.acceptedOffer;
  }

  // 3. Farmer rejects a single offer. Product remains AVAILABLE for
  //    other offers.
  async rejectOffer(transactionId: string, userId: string) {
    const offer = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { buyer: true, farmer: true, product: { select: { crop: true } } },
    });

    if (!offer) throw new NotFoundException('Offer not found');
    if (offer.farmerId !== userId && offer.buyerId !== userId) {
      throw new ForbiddenException('You are not authorized to act on this offer.');
    }
    if (offer.status !== 'PENDING') {
      throw new BadRequestException('This offer is no longer pending.');
    }

    // The person whose turn it is declines; the person who made the price can withdraw it.
    const declining = this.responderId(offer) === userId;
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'PENDING' },
      data: { status: declining ? 'REJECTED' : 'CANCELLED' },
    });
    if (claimed.count !== 1) throw new BadRequestException('This offer is no longer pending.');

    const byFarmer = userId === offer.farmerId;
    const other = byFarmer ? offer.buyer : offer.farmer;
    const otherId = byFarmer ? offer.buyerId : offer.farmerId;
    const text = declining
      ? `${byFarmer ? 'The seller' : 'The buyer'} declined the offer on ${offer.product.crop}.`
      : `${byFarmer ? 'The seller' : 'The buyer'} withdrew their price for ${offer.product.crop}.`;
    await this.sms.sendSms(other.phone, `AgriFlow: ${text}`);
    await this.notifications.create(otherId, text, 'OFFER_REJECTED');

    return this.prisma.transaction.findUnique({ where: { id: transactionId } });
  }


  async cancelUnpaidOffer(transactionId: string, userId: string) {
    return this.prisma.$transaction(async (tx) => {
      const deal = await tx.transaction.findUnique({ where: { id: transactionId } });
      if (!deal) throw new NotFoundException('Offer not found.');
      if (deal.buyerId !== userId && deal.farmerId !== userId) {
        throw new ForbiddenException('You are not a participant in this offer.');
      }
      if (deal.status !== 'AWAITING_PAYMENT' || deal.paymentStatus !== 'UNPAID') {
        throw new BadRequestException('Only accepted offers awaiting payment can be cancelled.');
      }
      const cancelled = await tx.transaction.update({
        where: { id: transactionId },
        data: { status: 'CANCELLED' },
      });
      await tx.product.updateMany({
        where: { id: deal.productId, status: 'RESERVED_AWAITING_PAYMENT' },
        data: { status: 'AVAILABLE' },
      });
      return cancelled;
    });
  }

  async getDeals(userId: string) {
    await this.expiry.sweepIfStale();
    const deals = await this.prisma.transaction.findMany({
      where: {
        OR: [{ farmerId: userId }, { buyerId: userId }],
      },
      include: {
        product: true,
        farmer: { select: { name: true, phone: true } },
        buyer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    const rated = await this.prisma.rating.findMany({
      where: { transactionId: { in: deals.map((d) => d.id) } },
      select: { transactionId: true, stars: true },
    });
    const byDeal = new Map(rated.map((r) => [r.transactionId, r.stars]));
    return deals.map((d) => ({ ...d, myRating: byDeal.get(d.id) ?? null }));
  }

  /** Farmer tells the buyer when to expect the goods. */
  async setDeliveryDate(transactionId: string, farmerId: string, date: unknown) {
    const when = new Date(String(date ?? ''));
    if (Number.isNaN(when.getTime())) throw new BadRequestException('Choose a valid delivery date.');
    const now = Date.now();
    if (when.getTime() < now - 24 * 3600 * 1000 || when.getTime() > now + 60 * 24 * 3600 * 1000) {
      throw new BadRequestException('Delivery date must be within the next 60 days.');
    }
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId }, include: { product: { select: { crop: true } } } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.farmerId !== farmerId) throw new ForbiddenException('Only the seller can set the delivery date.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE', shippedAt: null },
      data: { deliveryExpectedAt: when },
    });
    if (claimed.count !== 1) throw new BadRequestException('You can set a delivery date only on a paid deal that has not been delivered.');
    await this.notifications.create(deal.buyerId, `The seller expects to deliver your ${deal.product.crop} on ${when.toLocaleDateString('en-NG', { day: 'numeric', month: 'short' })}.`, 'DELIVERY_DATE');
    return { deliveryExpectedAt: when };
  }

  /** Farmer says the goods are delivered; the buyer is asked to confirm, and it auto-confirms if they stay silent. */
  async markShipped(transactionId: string, farmerId: string) {
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId }, include: { product: { select: { crop: true } }, buyer: { select: { phone: true } } } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.farmerId !== farmerId) throw new ForbiddenException('Only the seller can mark this as delivered.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE', shippedAt: null },
      data: { shippedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This deal is not ready to be marked as delivered.');
    const days = autoConfirmDays();
    const msg = `The seller says your ${deal.product.crop} was delivered. Please confirm, or report a problem within ${days} days. After that it is confirmed automatically.`;
    await Promise.allSettled([
      this.notifications.create(deal.buyerId, msg, 'DELIVERY_MARKED'),
      this.sms.sendSms(deal.buyer.phone, 'AgriFlow: ' + msg),
    ]);
    return { shipped: true };
  }

  async completeTransaction(transactionId: string, buyerId: string) {
    await this.assertBuyer(buyerId);
    const transaction = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { farmer: true, product: true },
    });

    if (!transaction) throw new NotFoundException('Transaction not found');
    if (transaction.buyerId !== buyerId) {
      throw new ForbiddenException('Only the buyer can confirm delivery.');
    }
    if (transaction.paymentStatus !== 'PAID') {
      throw new BadRequestException('This deal cannot be completed because AgriFlow has not confirmed payment.');
    }
    if (transaction.disputeStatus === 'OPEN') {
      throw new BadRequestException('This deal has an open dispute. AgriFlow will resolve it first.');
    }
    if (transaction.status !== 'LOCKED') {
      throw new BadRequestException('Only paid, locked deals can be completed.');
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.transaction.updateMany({
        where: { id: transactionId, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE' },
        data: { status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING' },
      });
      if (claimed.count !== 1) throw new BadRequestException('This deal can no longer be completed.');
      const productClaim = await tx.product.updateMany({
        where: { id: transaction.productId, status: { in: ['PENDING_DELIVERY', 'RESERVED_AWAITING_PAYMENT'] } },
        data: { status: 'SOLD' },
      });
      if (productClaim.count !== 1) throw new BadRequestException('The listing could not be marked as sold. The completion was not saved.');
      return tx.transaction.findUnique({ where: { id: transactionId }, include: { farmer: true, product: true } });
    });
    if (!updated) throw new NotFoundException('Transaction not found');

    const payout = Math.round(updated.totalAmount - updated.serviceFee).toLocaleString('en-NG');
    await this.sms.sendSms(
      updated.farmer.phone,
      `AgriFlow: Delivery was confirmed. Your payout of ₦${payout} is being prepared.`,
    );
    await this.notifications.create(
      updated.farmerId,
      `Delivery confirmed for ${updated.product.crop}. Your payout of ₦${payout} is being prepared. Make sure your bank details are saved in your profile.`,
      'DELIVERY_COMPLETED',
    );

    return updated;
  }

  // --- REVENUE TRACKING (FOUNDER ANALYTICS) ---
  private async verifyAdmin(adminId: string) {
    const farmer = await this.prisma.farmer.findUnique({ where: { id: adminId } });
    if (!farmer || !farmer.isAdmin) {
      throw new ForbiddenException('Admin access required.');
    }
  }

  async getStartupAnalytics(adminId: string) {
    await this.verifyAdmin(adminId);

    const stats = await this.prisma.transaction.aggregate({
      _sum: { totalAmount: true, serviceFee: true },
      _count: { id: true },
    });

    const completedStats = await this.prisma.transaction.aggregate({
      where: { status: 'COMPLETED', paymentStatus: 'PAID' },
      _sum: { serviceFee: true },
    });

    return {
      totalVolume: stats._sum.totalAmount || 0,
      totalDeals: stats._count.id,
      potentialRevenue: stats._sum.serviceFee || 0,
      actualRevenue: completedStats._sum.serviceFee || 0,
    };
  }

  // Live monitoring feed: most recent transactions and listings platform-wide.
  async getRecentActivity(adminId: string, limit = 20) {
    await this.verifyAdmin(adminId);

    const transactions = await this.prisma.transaction.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        product: true,
        farmer: { select: { name: true, phone: true } },
        buyer: { select: { name: true, phone: true } },
      },
    });

    const listings = await this.prisma.product.findMany({
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        farmer: { select: { name: true, phone: true, location: true } },
      },
    });

    return { transactions, listings };
  }
}

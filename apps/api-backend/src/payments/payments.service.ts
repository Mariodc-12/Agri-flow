import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';
import { SmsService } from '../notifications/sms.service';
import { signedImageTicket, verifiedImageUrl } from './cloudinary';
import { RentalPaymentsService } from './rental-payments.service';
import {
  bankTransferDetails,
  CardProvider,
  flutterwaveEnabled,
  flutterwaveInitialize,
  flutterwaveVerify,
  paystackEnabled,
  paystackInitialize,
  paystackVerify,
  VerifiedPayment,
  ProviderHttpError,
} from './providers';
import {
  autoPayoutEnabled,
  autoPayoutLimit,
  namesMatch,
  payoutProvider,
  refundCard,
  resolveAccountName,
  resolveBank,
  sendTransfer,
  TransferState,
  verifyTransfer,
} from './payouts';

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const newReference = () => `AGF-${randomBytes(6).toString('hex').toUpperCase()}`;

@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly sms: SmsService,
    @Optional() private readonly rentals?: RentalPaymentsService,
  ) {}

  // ---------- helpers ----------

  methods() {
    return {
      paystack: paystackEnabled(),
      flutterwave: flutterwaveEnabled(),
      bankTransfer: bankTransferDetails() ? true : false,
    };
  }

  private async assertAdmin(adminId: string) {
    const admin = await this.prisma.farmer.findUnique({ where: { id: adminId }, select: { isAdmin: true } });
    if (!admin?.isAdmin) throw new ForbiddenException('Administrator access required.');
  }

  private async notifyAdmins(message: string, type: string) {
    const admins = await this.prisma.farmer.findMany({ where: { isAdmin: true }, select: { id: true } });
    await Promise.allSettled(admins.map((a) => this.notifications.create(a.id, message, type)));
  }

  private async audit(adminId: string, action: string, entity: string, entityId: string, metadata?: any) {
    await this.prisma.adminAuditLog.create({ data: { adminId, action, entity, entityId, metadata } });
  }

  /** The buyer's own deal that is still waiting for payment. */
  private async payableDeal(transactionId: string, buyerId: string) {
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== buyerId) throw new ForbiddenException('Only the buyer can pay for this deal.');
    if (deal.status === 'EXPIRED') throw new BadRequestException('This reservation has expired.');
    if (deal.status !== 'AWAITING_PAYMENT' || deal.paymentStatus !== 'UNPAID') {
      throw new BadRequestException('This deal is not waiting for payment.');
    }
    if (deal.paymentDueAt && deal.paymentDueAt.getTime() < Date.now()) {
      throw new BadRequestException('The payment time for this deal has passed.');
    }
    return deal;
  }

  private returnUrl(): string {
    const base = process.env.PAYMENT_RETURN_URL || (process.env.CORS_ORIGINS ?? '').split(',')[0]?.trim();
    if (!base) throw new ServiceUnavailableException('Online payment is not configured yet.');
    return base;
  }

  // ---------- card checkout (Paystack / Flutterwave) ----------

  async startCheckout(transactionId: string, buyerId: string, provider: unknown) {
    const p = String(provider ?? '').toUpperCase() as CardProvider;
    if (p !== 'PAYSTACK' && p !== 'FLUTTERWAVE') throw new BadRequestException('Choose a payment method.');
    if ((p === 'PAYSTACK' && !paystackEnabled()) || (p === 'FLUTTERWAVE' && !flutterwaveEnabled())) {
      throw new ServiceUnavailableException('This payment method is not available yet.');
    }
    const deal = await this.payableDeal(transactionId, buyerId);
    const buyer = await this.prisma.farmer.findUnique({
      where: { id: buyerId },
      select: { id: true, name: true, email: true, phone: true },
    });
    if (!buyer) throw new NotFoundException('Account not found.');

    const reference = newReference();
    await this.prisma.payment.create({
      data: { transactionId, method: p, reference, amount: deal.totalAmount, status: 'INITIATED' },
    });
    const input = {
      reference,
      amountNaira: Number(deal.totalAmount),
      email: buyer.email || `${buyer.id}@customers.agriflow.app`,
      name: buyer.name,
      phone: buyer.phone,
      returnUrl: this.returnUrl(),
    };
    try {
      const url = p === 'PAYSTACK' ? await paystackInitialize(input) : await flutterwaveInitialize(input);
      return { url, reference };
    } catch (e: any) {
      await this.prisma.payment.updateMany({
        where: { reference, status: 'INITIATED' },
        data: { status: 'FAILED', note: String(e?.message ?? 'Could not start checkout').slice(0, 300) },
      });
      this.log.warn(`${p} checkout failed: ${e?.message}`);
      throw new ServiceUnavailableException('Could not start the payment. Please try again.');
    }
  }

  /** Buyer returned from checkout (or pressed "check payment"): ask the provider, never trust the phone. */
  async verifyReference(reference: string, userId: string) {
    const payment = await this.prisma.payment.findUnique({ where: { reference: String(reference ?? '') } });
    if (!payment || (payment.method !== 'PAYSTACK' && payment.method !== 'FLUTTERWAVE')) {
      throw new NotFoundException('Payment not found.');
    }
    if (payment.kind === 'BOOKING') {
      const booking = await this.prisma.equipmentBooking.findUnique({ where: { id: payment.transactionId } });
      if (!booking || booking.renterId !== userId) throw new ForbiddenException('This payment belongs to another account.');
      return this.reconcile(payment.reference);
    }
    const deal = await this.prisma.transaction.findUnique({ where: { id: payment.transactionId } });
    if (!deal || deal.buyerId !== userId) throw new ForbiddenException('This payment belongs to another account.');
    return this.reconcile(payment.reference);
  }

  /** Re-check a card payment with the provider and apply it exactly once. */
  async reconcile(reference: string) {
    const payment = await this.prisma.payment.findUnique({ where: { reference } });
    if (!payment) return { status: 'UNKNOWN' };
    if (payment.status !== 'INITIATED') return { status: payment.status, transactionId: payment.transactionId, kind: payment.kind };
    let v: VerifiedPayment;
    try {
      v = payment.method === 'PAYSTACK' ? await paystackVerify(reference) : await flutterwaveVerify(reference);
    } catch (e: any) {
      this.log.warn(`Verify ${reference} failed: ${e?.message}`);
      return { status: 'PENDING', transactionId: payment.transactionId, kind: payment.kind };
    }
    if (!v.paid) return { status: 'PENDING', transactionId: payment.transactionId, kind: payment.kind };
    if (v.currency !== 'NGN' || Math.abs(v.amountNaira - Number(payment.amount)) > 0.5) {
      await this.prisma.payment.updateMany({
        where: { id: payment.id, status: 'INITIATED' },
        data: {
          status: 'AMOUNT_MISMATCH',
          providerRef: v.providerRef,
          note: `Expected NGN ${payment.amount}, provider reported ${v.currency} ${v.amountNaira}.`,
        },
      });
      await this.notifyAdmins(`A payment (${reference}) does not match the deal amount and needs review.`, 'PAYMENT_ATTENTION');
      return { status: 'AMOUNT_MISMATCH', transactionId: payment.transactionId };
    }
    const status = payment.kind === 'BOOKING' && this.rentals
      ? await this.rentals.applyPaid(payment.id, ['INITIATED'], { providerRef: v.providerRef })
      : await this.applyPaid(payment.id, ['INITIATED'], { providerRef: v.providerRef });
    return { status, transactionId: payment.transactionId, kind: payment.kind };
  }

  /**
   * Moves a payment to SUCCESS and locks the deal, atomically and only once.
   * If the deal can no longer take the money (expired, cancelled, paid twice) the payment is flagged for refund.
   */
  private async applyPaid(
    paymentId: string,
    fromStatuses: string[],
    extra: { providerRef?: string; confirmedBy?: string } = {},
  ): Promise<'SUCCESS' | 'NEEDS_REFUND' | 'ALREADY_PROCESSED'> {
    const outcome = await this.prisma.$transaction(async (tx: any) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: { in: fromStatuses } },
        data: { status: 'SUCCESS', confirmedAt: new Date(), ...extra },
      });
      if (claimed.count !== 1) return { kind: 'ALREADY_PROCESSED' as const };
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      const locked = await tx.transaction.updateMany({
        where: {
          id: payment.transactionId,
          status: 'AWAITING_PAYMENT',
          paymentStatus: { in: ['UNPAID', 'PENDING_CONFIRMATION'] },
        },
        data: { status: 'LOCKED', paymentStatus: 'PAID', paymentPaidAt: new Date(), paymentMethod: payment.method, paymentReference: payment.reference },
      });
      if (locked.count !== 1) {
        await tx.payment.update({
          where: { id: paymentId },
          data: { status: 'NEEDS_REFUND', note: 'Paid after the deal was no longer open. Refund the buyer.' },
        });
        return { kind: 'NEEDS_REFUND' as const, payment };
      }
      return { kind: 'SUCCESS' as const, payment };
    });

    if (outcome.kind === 'ALREADY_PROCESSED') return 'ALREADY_PROCESSED';
    const payment = (outcome as any).payment;
    const deal = await this.prisma.transaction.findUnique({
      where: { id: payment.transactionId },
      include: { product: { select: { crop: true } }, buyer: { select: { phone: true } }, farmer: { select: { phone: true } } },
    });
    if (!deal) return outcome.kind;

    if (outcome.kind === 'NEEDS_REFUND') {
      await this.notifyAdmins(`Payment ${payment.reference} (${naira(payment.amount)}) arrived for a deal that is no longer open. Refund it.`, 'PAYMENT_ATTENTION');
      await this.notifications.create(deal.buyerId, `Your payment of ${naira(payment.amount)} came in after the deal closed. It will be refunded.`, 'PAYMENT_REFUND');
      return 'NEEDS_REFUND';
    }
    const crop = deal.product.crop;
    await Promise.allSettled([
      this.notifications.create(deal.farmerId, `Payment of ${naira(Number(deal.totalAmount))} for ${crop} is secured by AgriFlow. Deliver the goods to the buyer.`, 'PAYMENT_SECURED'),
      this.notifications.create(deal.buyerId, `Your payment for ${crop} is confirmed and held safely. Confirm delivery when you receive it.`, 'PAYMENT_CONFIRMED'),
      this.sms.sendSms(deal.farmer.phone, `AgriFlow: payment for ${crop} is secured. Please deliver to the buyer.`),
      this.sms.sendSms(deal.buyer.phone, `AgriFlow: your payment for ${crop} is confirmed and held until you confirm delivery.`),
    ]);
    return 'SUCCESS';
  }

  // ---------- webhooks ----------

  async handlePaystackEvent(body: any) {
    const ev = String(body?.event ?? '');
    if (ev.startsWith('transfer.')) {
      const state: TransferState = ev === 'transfer.success' ? 'SUCCESS' : ev === 'transfer.reversed' ? 'REVERSED' : 'FAILED';
      if (ev === 'transfer.success' || ev === 'transfer.failed' || ev === 'transfer.reversed') {
        const ref = body?.data?.reference;
        if (ref) await this.finishPayout(String(ref), state, body?.data?.reason);
      }
      return;
    }
    if (ev !== 'charge.success') return;
    const reference = body?.data?.reference;
    if (reference) await this.reconcile(String(reference));
  }

  async handleFlutterwaveEvent(body: any) {
    if (body?.event === 'transfer.completed') {
      const ref = body?.data?.reference;
      const st = String(body?.data?.status ?? '').toUpperCase();
      if (ref && (st === 'SUCCESSFUL' || st === 'FAILED')) {
        await this.finishPayout(String(ref), st === 'SUCCESSFUL' ? 'SUCCESS' : 'FAILED', body?.data?.complete_message);
      }
      return;
    }
    if (!String(body?.event ?? '').startsWith('charge')) return;
    const reference = body?.data?.tx_ref ?? body?.txRef;
    if (reference) await this.reconcile(String(reference));
  }

  // ---------- bank transfer ----------

  async bankTransferInfo(transactionId: string, buyerId: string) {
    const bank = bankTransferDetails();
    if (!bank) throw new ServiceUnavailableException('Bank transfer is not available yet.');
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== buyerId) throw new ForbiddenException('Only the buyer can see this.');
    const pending = await this.prisma.payment.findFirst({
      where: { transactionId, method: 'BANK_TRANSFER', status: 'PENDING_REVIEW' },
    });
    return { bank, amount: deal.totalAmount, pendingReference: pending?.reference ?? null };
  }

  receiptTicket(buyerId: string) {
    return signedImageTicket('receipts', buyerId);
  }

  async submitBankTransfer(transactionId: string, buyerId: string, senderName: unknown, receiptPublicId?: unknown) {
    const bank = bankTransferDetails();
    if (!bank) throw new ServiceUnavailableException('Bank transfer is not available yet.');
    const name = String(senderName ?? '').trim();
    if (name.length < 2 || name.length > 120) throw new BadRequestException("Enter the name on the account you paid from.");

    const existing = await this.prisma.payment.findFirst({
      where: { transactionId, method: 'BANK_TRANSFER', status: 'PENDING_REVIEW' },
    });
    const owner = await this.prisma.transaction.findUnique({ where: { id: transactionId }, select: { buyerId: true } });
    if (existing && owner?.buyerId === buyerId) {
      return { reference: existing.reference, amount: existing.amount, bank };
    }

    const deal = await this.payableDeal(transactionId, buyerId);
    const receiptUrl = receiptPublicId ? await verifiedImageUrl('receipts', buyerId, receiptPublicId) : null;
    const reference = newReference();
    await this.prisma.$transaction(async (tx: any) => {
      const moved = await tx.transaction.updateMany({
        where: { id: transactionId, status: 'AWAITING_PAYMENT', paymentStatus: 'UNPAID' },
        data: { paymentStatus: 'PENDING_CONFIRMATION', paymentMethod: 'BANK_TRANSFER' },
      });
      if (moved.count !== 1) throw new BadRequestException('This deal is not waiting for payment.');
      await tx.payment.create({
        data: { transactionId, method: 'BANK_TRANSFER', reference, amount: deal.totalAmount, status: 'PENDING_REVIEW', senderName: name, receiptUrl },
      });
    });
    await this.notifyAdmins(`Bank transfer ${reference} of ${naira(Number(deal.totalAmount))} for ${deal.product.crop} is waiting for confirmation.`, 'BANK_TRANSFER_PENDING');
    return { reference, amount: deal.totalAmount, bank };
  }

  async adminConfirmTransfer(adminId: string, paymentId: string) {
    await this.assertAdmin(adminId);
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.method !== 'BANK_TRANSFER') throw new NotFoundException('Transfer not found.');
    const result = payment.kind === 'BOOKING' && this.rentals
      ? await this.rentals.applyPaid(paymentId, ['PENDING_REVIEW'], { confirmedBy: adminId })
      : await this.applyPaid(paymentId, ['PENDING_REVIEW'], { confirmedBy: adminId });
    if (result === 'ALREADY_PROCESSED') throw new BadRequestException('This transfer was already handled.');
    await this.audit(adminId, 'BANK_TRANSFER_CONFIRMED', 'Payment', paymentId, { result, reference: payment.reference });
    return { status: result };
  }

  async adminRejectTransfer(adminId: string, paymentId: string, note: unknown) {
    await this.assertAdmin(adminId);
    const text = String(note ?? '').trim().slice(0, 300);
    if (text.length < 3) throw new BadRequestException('Give a short reason for the buyer.');
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.method !== 'BANK_TRANSFER') throw new NotFoundException('Transfer not found.');
    if (payment.kind === 'BOOKING' && this.rentals) {
      const r = await this.rentals.rejectTransfer(adminId, payment, text);
      await this.audit(adminId, 'BANK_TRANSFER_REJECTED', 'Payment', paymentId, { reference: payment.reference, note: text });
      return r;
    }
    await this.prisma.$transaction(async (tx: any) => {
      const claimed = await tx.payment.updateMany({
        where: { id: paymentId, status: 'PENDING_REVIEW' },
        data: { status: 'REJECTED', note: text, confirmedBy: adminId, confirmedAt: new Date() },
      });
      if (claimed.count !== 1) throw new BadRequestException('This transfer was already handled.');
      await tx.transaction.updateMany({
        where: { id: payment.transactionId, paymentStatus: 'PENDING_CONFIRMATION' },
        data: { paymentStatus: 'UNPAID', paymentMethod: null },
      });
    });
    const deal = await this.prisma.transaction.findUnique({ where: { id: payment.transactionId } });
    if (deal) {
      await this.notifications.create(deal.buyerId, `We could not confirm your bank transfer (${payment.reference}): ${text}`, 'BANK_TRANSFER_REJECTED');
    }
    await this.audit(adminId, 'BANK_TRANSFER_REJECTED', 'Payment', paymentId, { reference: payment.reference, note: text });
    return { status: 'REJECTED' };
  }

  async adminMarkPaymentRefunded(adminId: string, paymentId: string, reference: unknown) {
    await this.assertAdmin(adminId);
    const ref = String(reference ?? '').trim().slice(0, 100);
    if (ref.length < 3) throw new BadRequestException('Enter the refund reference or note.');
    const claimed = await this.prisma.payment.updateMany({
      where: { id: paymentId, status: { in: ['NEEDS_REFUND', 'AMOUNT_MISMATCH'] } },
      data: { status: 'REFUNDED', note: `Refunded: ${ref}`, confirmedBy: adminId, confirmedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('Nothing to refund on this payment.');
    await this.audit(adminId, 'PAYMENT_REFUNDED', 'Payment', paymentId, { reference: ref });
    return { status: 'REFUNDED' };
  }

  // ---------- disputes ----------

  disputeTicket(buyerId: string) {
    return signedImageTicket('disputes', buyerId);
  }

  async openDispute(transactionId: string, buyerId: string, reason: unknown, photoPublicIds?: unknown) {
    const text = String(reason ?? '').trim();
    if (text.length < 10 || text.length > 500) throw new BadRequestException('Describe the problem in 10 to 500 characters.');
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== buyerId) throw new ForbiddenException('Only the buyer can report a problem.');
    const ids = Array.isArray(photoPublicIds) ? photoPublicIds.slice(0, 3) : [];
    const photos: string[] = [];
    for (const id of ids) photos.push(await verifiedImageUrl('disputes', buyerId, id));
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE' },
      data: { disputeStatus: 'OPEN', disputeReason: text, disputeOpenedAt: new Date(), disputeImages: photos },
    });
    if (claimed.count !== 1) throw new BadRequestException('You can only report a problem on a paid deal that is not yet completed.');
    await Promise.allSettled([
      this.notifications.create(deal.farmerId, `The buyer reported a problem with the ${deal.product.crop} deal. AgriFlow will review it.`, 'DISPUTE_OPENED'),
      this.notifyAdmins(`Dispute opened on the ${deal.product.crop} deal.`, 'DISPUTE_OPENED'),
    ]);
    return { status: 'OPEN' };
  }

  async adminResolveDispute(adminId: string, transactionId: string, decision: unknown, note: unknown) {
    await this.assertAdmin(adminId);
    const d = String(decision ?? '').toUpperCase();
    if (d !== 'RELEASE' && d !== 'REFUND') throw new BadRequestException('Decision must be RELEASE or REFUND.');
    const text = String(note ?? '').trim().slice(0, 500);
    if (text.length < 5) throw new BadRequestException('Write a short note explaining the decision.');
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) {
      if (this.rentals) return this.rentals.resolveDispute(adminId, transactionId, decision, note);
      throw new NotFoundException('Deal not found.');
    }
    const release = d === 'RELEASE';
    await this.prisma.$transaction(async (tx: any) => {
      const claimed = await tx.transaction.updateMany({
        where: { id: transactionId, disputeStatus: 'OPEN', status: 'LOCKED', paymentStatus: 'PAID' },
        data: {
          status: release ? 'COMPLETED' : 'REFUNDED',
          settlementStatus: release ? 'PAYOUT_PENDING' : 'REFUND_PENDING',
          disputeStatus: release ? 'RESOLVED_RELEASE' : 'RESOLVED_REFUND',
          disputeResolvedAt: new Date(),
          disputeNote: text,
        },
      });
      if (claimed.count !== 1) throw new BadRequestException('This dispute is not open.');
      await tx.product.updateMany({
        where: { id: deal.productId },
        data: { status: release ? 'SOLD' : 'AVAILABLE' },
      });
    });
    await this.audit(adminId, release ? 'DISPUTE_RELEASED' : 'DISPUTE_REFUNDED', 'Transaction', transactionId, { note: text });
    const crop = deal.product.crop;
    const toFarmer = release ? `The dispute on ${crop} was resolved in your favour. Your payout is being prepared.` : `The dispute on ${crop} was resolved: the buyer will be refunded.`;
    const toBuyer = release ? `The dispute on ${crop} was resolved: the payment goes to the farmer.` : `The dispute on ${crop} was resolved in your favour. Your refund is being prepared.`;
    await Promise.allSettled([
      this.notifications.create(deal.farmerId, toFarmer, 'DISPUTE_RESOLVED'),
      this.notifications.create(deal.buyerId, toBuyer, 'DISPUTE_RESOLVED'),
    ]);
    return { status: release ? 'RESOLVED_RELEASE' : 'RESOLVED_REFUND' };
  }

  // ---------- settlements (manual payouts and refunds) ----------

  async adminMarkSettled(adminId: string, transactionId: string, reference: unknown) {
    await this.assertAdmin(adminId);
    const ref = String(reference ?? '').trim().slice(0, 100);
    if (ref.length < 3) throw new BadRequestException('Enter the bank transfer reference or a short note.');
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) {
      if (this.rentals && (await this.prisma.equipmentBooking.findUnique({ where: { id: transactionId }, select: { id: true } }))) {
        return this.rentals.markSettled(adminId, transactionId, reference);
      }
      throw new NotFoundException('Deal not found.');
    }
    const payout = ['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED'].includes(deal.settlementStatus);
    if (!payout && !['REFUND_PENDING', 'REFUND_PROCESSING'].includes(deal.settlementStatus)) throw new BadRequestException('Nothing is waiting to be sent for this deal.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, settlementStatus: deal.settlementStatus },
      data: { settlementStatus: payout ? 'PAID_OUT' : 'REFUNDED', settlementReference: ref, settledAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This was already marked as sent.');
    await this.audit(adminId, payout ? 'PAYOUT_SENT' : 'REFUND_SENT', 'Transaction', transactionId, { reference: ref });
    const amount = payout ? Number(deal.totalAmount) - Number(deal.serviceFee) : Number(deal.totalAmount);
    await this.notifications.create(
      payout ? deal.farmerId : deal.buyerId,
      payout ? `${naira(amount)} for ${deal.product.crop} has been sent to your bank account.` : `Your refund of ${naira(amount)} for ${deal.product.crop} has been sent.`,
      payout ? 'PAYOUT_SENT' : 'REFUND_SENT',
    );
    return { status: payout ? 'PAID_OUT' : 'REFUNDED' };
  }

  // ---------- automatic payouts and refunds ----------

  async payoutInfo(adminId: string) {
    await this.assertAdmin(adminId);
    return { provider: payoutProvider(), auto: autoPayoutEnabled(), limit: autoPayoutLimit() };
  }

  private payoutAmount(d: { totalAmount: unknown; serviceFee: unknown }) {
    return Math.round((Number(d.totalAmount) - Number(d.serviceFee)) * 100) / 100;
  }

  /**
   * Send a farmer's payout through the payment provider. The deal is claimed first (PAYOUT_PROCESSING), so two
   * callers can never send twice, and a timeout leaves it in PROCESSING for a status check instead of guessing.
   */
  async sendPayout(actor: string | null, transactionId: string) {
    if (actor) await this.assertAdmin(actor);
    const provider = payoutProvider();
    if (!provider) throw new BadRequestException('Automatic payouts are not set up. Add PAYOUT_PROVIDER and the provider key on Render.');
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } }, farmer: { select: { name: true, bankName: true, bankAccountNumber: true, bankAccountName: true } } },
    });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (!['PAYOUT_PENDING', 'PAYOUT_FAILED'].includes(deal.settlementStatus) || deal.status !== 'COMPLETED' || deal.disputeStatus === 'OPEN') {
      throw new BadRequestException('This deal is not waiting for a payout.');
    }
    const amount = this.payoutAmount(deal);
    if (amount <= 0) throw new BadRequestException('Nothing to pay out for this deal.');
    if (!actor && amount > autoPayoutLimit()) throw new BadRequestException('Above the automatic limit; an admin must send it.');
    const { bankName, bankAccountNumber, bankAccountName } = deal.farmer;
    if (!bankName || !bankAccountNumber || !bankAccountName) {
      await this.failPayout(deal, 'The farmer has not saved bank details.', actor);
      throw new BadRequestException('The farmer has not saved bank details yet.');
    }
    const reference = `agfpo-${deal.id.toLowerCase()}-${deal.payoutAttempts + 1}`;
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: deal.id, settlementStatus: deal.settlementStatus },
      data: { settlementStatus: 'PAYOUT_PROCESSING', settlementReference: reference, settlementNote: null, payoutAttempts: { increment: 1 }, payoutStartedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This payout is already being sent.');
    await this.audit(actor ?? 'system', 'PAYOUT_STARTED', 'Transaction', deal.id, { reference, amount, provider });

    let result;
    try {
      const bank = await resolveBank(provider, bankName);
      const resolved = await resolveAccountName(provider, bank.code, bankAccountNumber);
      if (!namesMatch(bankAccountName, resolved)) {
        throw new ProviderHttpError(`The bank says this account belongs to "${resolved}", not "${bankAccountName}". Check the details before sending.`, 422);
      }
      result = await sendTransfer(provider, {
        reference,
        amountNaira: amount,
        bankCode: bank.code,
        accountNumber: bankAccountNumber,
        accountName: resolved,
        narration: `AgriFlow payout ${deal.product.crop}`.slice(0, 60),
      });
    } catch (e: any) {
      if (e instanceof ProviderHttpError || e?.definite) {
        await this.finishPayout(reference, 'FAILED', e.message);
        return { status: 'PAYOUT_FAILED', message: e.message };
      }
      if (e instanceof Error && !/abort|fetch|network|timeout|ECONN|ENOTFOUND/i.test(e.message)) {
        // Our own check failed before any money moved (e.g. unknown bank name).
        await this.finishPayout(reference, 'FAILED', e.message);
        return { status: 'PAYOUT_FAILED', message: e.message };
      }
      const note = 'Could not confirm with the provider. Use "Check status" before sending again.';
      await this.prisma.transaction.updateMany({ where: { id: deal.id, settlementStatus: 'PAYOUT_PROCESSING' }, data: { settlementNote: note } });
      this.log.warn(`Payout ${reference} unconfirmed: ${e?.message}`);
      return { status: 'PAYOUT_PROCESSING', message: note };
    }
    if (result.state === 'PENDING') return { status: 'PAYOUT_PROCESSING' };
    await this.finishPayout(reference, result.state, result.message);
    return { status: result.state === 'SUCCESS' ? 'PAID_OUT' : 'PAYOUT_FAILED', message: result.message };
  }

  private async failPayout(deal: any, note: string, actor: string | null) {
    await this.prisma.transaction.updateMany({
      where: { id: deal.id, settlementStatus: { in: ['PAYOUT_PENDING', 'PAYOUT_FAILED'] } },
      data: { settlementStatus: 'PAYOUT_FAILED', settlementNote: note.slice(0, 300) },
    });
    if (!actor) {
      await Promise.allSettled([
        this.notifications.create(deal.farmerId, 'We could not send your payout. Please check your bank details in Edit Profile.', 'PAYOUT_FAILED'),
        this.notifyAdmins(`Automatic payout failed for the ${deal.product.crop} deal: ${note}`, 'PAYOUT_FAILED'),
      ]);
    }
  }

  /** Apply a transfer result (from our own call, a signed webhook or a status check). Safe to repeat. */
  async finishPayout(reference: string, state: TransferState, message?: string) {
    if (reference.startsWith('agfpb-')) return this.rentals?.finishPayout(reference, state, message);
    if (!reference.startsWith('agfpo-')) return;
    const deal = await this.prisma.transaction.findFirst({
      where: { settlementReference: reference },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) return;
    const amount = this.payoutAmount(deal);
    if (state === 'SUCCESS') {
      const done = await this.prisma.transaction.updateMany({
        where: { id: deal.id, settlementReference: reference, settlementStatus: { in: ['PAYOUT_PROCESSING', 'PAYOUT_FAILED'] } },
        data: { settlementStatus: 'PAID_OUT', settledAt: new Date(), settlementNote: null },
      });
      if (done.count === 1) {
        await this.audit('system', 'PAYOUT_SENT', 'Transaction', deal.id, { reference, automatic: true });
        await this.notifications.create(deal.farmerId, `${naira(amount)} for ${deal.product.crop} has been sent to your bank account.`, 'PAYOUT_SENT');
      }
      return;
    }
    const note = (state === 'REVERSED' ? 'The transfer was reversed by the bank. ' : '') + (message ?? 'The transfer failed.');
    const done = await this.prisma.transaction.updateMany({
      where: { id: deal.id, settlementReference: reference, settlementStatus: { in: ['PAYOUT_PROCESSING', 'PAID_OUT'] } },
      data: { settlementStatus: 'PAYOUT_FAILED', settlementNote: note.slice(0, 300), settledAt: null },
    });
    if (done.count === 1) {
      await this.audit('system', 'PAYOUT_FAILED', 'Transaction', deal.id, { reference, note });
      await Promise.allSettled([
        this.notifications.create(deal.farmerId, 'We could not send your payout yet. AgriFlow is looking into it.', 'PAYOUT_FAILED'),
        this.notifyAdmins(`Payout failed for the ${deal.product.crop} deal: ${note}`, 'PAYOUT_FAILED'),
      ]);
    }
  }

  /** Ask the provider about a payout stuck in PROCESSING. */
  async checkPayout(actor: string | null, transactionId: string) {
    if (actor) await this.assertAdmin(actor);
    const provider = payoutProvider();
    if (!provider) throw new BadRequestException('Automatic payouts are not set up.');
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!deal && this.rentals) return this.rentals.checkPayout(actor, transactionId);
    if (!deal || deal.settlementStatus !== 'PAYOUT_PROCESSING' || !deal.settlementReference) {
      throw new BadRequestException('This payout is not being processed.');
    }
    const r = await verifyTransfer(provider, deal.settlementReference);
    if (r.state === 'PENDING') return { status: 'PAYOUT_PROCESSING' };
    await this.finishPayout(deal.settlementReference, r.state, r.message);
    return { status: r.state === 'SUCCESS' ? 'PAID_OUT' : 'PAYOUT_FAILED' };
  }

  /** Runs on a timer: sends small payouts by itself when AUTO_PAYOUT=true and re-checks stuck ones. */
  async sweepPayouts() {
    if (this.rentals) await this.rentals.sweep().catch((e: any) => this.log.warn('Rental sweep failed: ' + e?.message));
    if (!payoutProvider()) return;
    const stuck = await this.prisma.transaction.findMany({
      where: { settlementStatus: 'PAYOUT_PROCESSING', payoutStartedAt: { lt: new Date(Date.now() - 10 * 60 * 1000) } },
      take: 20,
    });
    for (const d of stuck) {
      try { await this.checkPayout(null, d.id); } catch (e: any) { this.log.warn(`Payout check ${d.id}: ${e?.message}`); }
    }
    if (!autoPayoutEnabled()) return;
    const due = await this.prisma.transaction.findMany({
      where: {
        settlementStatus: 'PAYOUT_PENDING',
        status: 'COMPLETED',
        disputeStatus: { not: 'OPEN' },
        farmer: { bankAccountNumber: { not: null } },
      },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    for (const d of due) {
      try { await this.sendPayout(null, d.id); } catch (e: any) { this.log.warn(`Auto payout ${d.id}: ${e?.message}`); }
    }
  }

  /** Refund a card payment back to the buyer's card through the same provider. */
  private async refundThroughProvider(payment: { method: string; reference: string; providerRef: string | null; amount: number }) {
    if (payment.method !== 'PAYSTACK' && payment.method !== 'FLUTTERWAVE') {
      throw new BadRequestException('This was a bank transfer. Send the money back by hand, then mark it as sent.');
    }
    if (payment.method === 'PAYSTACK' ? !paystackEnabled() : !flutterwaveEnabled()) {
      throw new BadRequestException('The provider key for this payment is not set.');
    }
    try {
      await refundCard(payment.method, { reference: payment.reference, providerRef: payment.providerRef, amountNaira: payment.amount });
    } catch (e: any) {
      throw new BadRequestException(e?.message || 'The provider did not accept the refund.');
    }
  }

  /** One button for admins: sends the payout or the refund, whichever is waiting. */
  async autoSettle(adminId: string, transactionId: string) {
    await this.assertAdmin(adminId);
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId } });
    if (!deal) {
      const booking = this.rentals ? await this.prisma.equipmentBooking.findUnique({ where: { id: transactionId }, select: { settlementStatus: true } }) : null;
      if (!booking) throw new NotFoundException('Deal not found.');
      return booking.settlementStatus === 'REFUND_PENDING' ? this.rentals!.autoRefund(adminId, transactionId) : this.rentals!.sendPayout(adminId, transactionId);
    }
    if (deal.settlementStatus === 'REFUND_PENDING') return this.autoRefundDeal(adminId, transactionId);
    return this.sendPayout(adminId, transactionId);
  }

  async autoRefundDeal(adminId: string, transactionId: string) {
    await this.assertAdmin(adminId);
    const deal = await this.prisma.transaction.findUnique({ where: { id: transactionId }, include: { product: { select: { crop: true } } } });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.settlementStatus !== 'REFUND_PENDING') throw new BadRequestException('No refund is waiting for this deal.');
    const payment = await this.prisma.payment.findFirst({ where: { transactionId, status: 'SUCCESS' } });
    if (!payment) throw new BadRequestException('No successful payment found for this deal.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, settlementStatus: 'REFUND_PENDING' },
      data: { settlementStatus: 'REFUND_PROCESSING' },
    });
    if (claimed.count !== 1) throw new BadRequestException('This refund is already being sent.');
    try {
      await this.refundThroughProvider(payment as any);
    } catch (e) {
      await this.prisma.transaction.updateMany({ where: { id: transactionId, settlementStatus: 'REFUND_PROCESSING' }, data: { settlementStatus: 'REFUND_PENDING' } });
      throw e;
    }
    await this.prisma.transaction.updateMany({
      where: { id: transactionId, settlementStatus: 'REFUND_PROCESSING' },
      data: { settlementStatus: 'REFUNDED', settlementReference: `${payment.method} refund of ${payment.reference}`, settledAt: new Date() },
    });
    await this.audit(adminId, 'REFUND_SENT', 'Transaction', transactionId, { automatic: true, payment: payment.reference });
    await this.notifications.create(deal.buyerId, `Your refund of ${naira(Number(payment.amount))} for ${deal.product.crop} was sent to your card. It can take a few days to show.`, 'REFUND_SENT');
    return { status: 'REFUNDED' };
  }

  async autoRefundPayment(adminId: string, paymentId: string) {
    await this.assertAdmin(adminId);
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || !['NEEDS_REFUND', 'AMOUNT_MISMATCH'].includes(payment.status)) throw new BadRequestException('Nothing to refund on this payment.');
    const claimed = await this.prisma.payment.updateMany({ where: { id: paymentId, status: payment.status }, data: { status: 'REFUNDED', note: 'Refunding…' } });
    if (claimed.count !== 1) throw new BadRequestException('This refund is already being sent.');
    try {
      await this.refundThroughProvider(payment as any);
    } catch (e) {
      await this.prisma.payment.updateMany({ where: { id: paymentId, status: 'REFUNDED', note: 'Refunding…' }, data: { status: payment.status, note: payment.note } });
      throw e;
    }
    await this.prisma.payment.updateMany({ where: { id: paymentId }, data: { note: 'Refunded through the provider', confirmedBy: adminId, confirmedAt: new Date() } });
    await this.audit(adminId, 'PAYMENT_REFUNDED', 'Payment', paymentId, { automatic: true });
    return { status: 'REFUNDED' };
  }

  // ---------- admin lists ----------

  async adminPayments(adminId: string) {
    await this.assertAdmin(adminId);
    const payments = await this.prisma.payment.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    const deals = await this.prisma.transaction.findMany({
      where: { id: { in: payments.map((p) => p.transactionId) } },
      include: { product: { select: { crop: true } }, buyer: { select: { name: true, phone: true } } },
    });
    const byId = new Map(deals.map((d) => [d.id, d]));
    const bookingIds = payments.filter((p) => p.kind === 'BOOKING').map((p) => p.transactionId);
    const bookings = bookingIds.length ? await this.prisma.equipmentBooking.findMany({ where: { id: { in: bookingIds } } }) : [];
    const gear = bookings.length ? await this.prisma.equipment.findMany({ where: { id: { in: bookings.map((b) => b.equipmentId) } }, select: { id: true, name: true } }) : [];
    const renters = bookings.length ? await this.prisma.farmer.findMany({ where: { id: { in: bookings.map((b) => b.renterId) } }, select: { id: true, name: true, phone: true } }) : [];
    const gearName = new Map(gear.map((g) => [g.id, g.name]));
    const renterById = new Map(renters.map((r) => [r.id, r]));
    const bookingById = new Map(bookings.map((b) => [b.id, b]));
    return payments.map((p) => {
      if (p.kind === 'BOOKING') {
        const b = bookingById.get(p.transactionId);
        const r = b ? renterById.get(b.renterId) : undefined;
        return { ...p, crop: b ? `Rental: ${gearName.get(b.equipmentId) ?? 'equipment'}` : null, buyerName: r?.name ?? null, buyerPhone: r?.phone ?? null };
      }
      return {
        ...p,
        crop: byId.get(p.transactionId)?.product.crop ?? null,
        buyerName: byId.get(p.transactionId)?.buyer.name ?? null,
        buyerPhone: byId.get(p.transactionId)?.buyer.phone ?? null,
      };
    });
  }

  async adminSettlements(adminId: string) {
    await this.assertAdmin(adminId);
    const deals = await this.prisma.transaction.findMany({
      where: { settlementStatus: { in: ['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED', 'REFUND_PENDING', 'REFUND_PROCESSING', 'PAID_OUT', 'REFUNDED'] } },
      include: {
        product: { select: { crop: true } },
        farmer: { select: { name: true, phone: true, bankName: true, bankAccountName: true, bankAccountNumber: true } },
        buyer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const rentalRows = this.rentals ? await this.rentals.adminSettlements() : [];
    return [...deals.map((d) => ({
      id: d.id,
      crop: d.product.crop,
      kind: d.settlementStatus.startsWith('REFUND') || d.settlementStatus === 'REFUNDED' ? 'REFUND' : 'PAYOUT',
      settlementStatus: d.settlementStatus,
      settlementReference: d.settlementReference,
      settlementNote: d.settlementNote,
      canAuto: d.settlementStatus.startsWith('REFUND') || d.settlementStatus === 'REFUNDED' ? true : payoutProvider() !== null,
      amount: d.settlementStatus.startsWith('REFUND') || d.settlementStatus === 'REFUNDED' ? Number(d.totalAmount) : Number(d.totalAmount) - Number(d.serviceFee),
      serviceFee: d.serviceFee,
      farmer: d.farmer,
      buyer: d.buyer,
      settledAt: d.settledAt,
    })), ...rentalRows];
  }

  async adminDisputes(adminId: string) {
    await this.assertAdmin(adminId);
    const deals = await this.prisma.transaction.findMany({
      where: { disputeStatus: { not: 'NONE' } },
      include: {
        product: { select: { crop: true } },
        farmer: { select: { name: true, phone: true } },
        buyer: { select: { name: true, phone: true } },
      },
      orderBy: { disputeOpenedAt: 'desc' },
      take: 100,
    });
    const rentalRows = this.rentals ? await this.rentals.adminDisputes() : [];
    return [...deals.map((d) => ({
      id: d.id,
      crop: d.product.crop,
      amount: d.totalAmount,
      disputeStatus: d.disputeStatus,
      disputeReason: d.disputeReason,
      disputeNote: d.disputeNote,
      disputeImages: d.disputeImages,
      disputeOpenedAt: d.disputeOpenedAt,
      farmer: d.farmer,
      buyer: d.buyer,
    })), ...rentalRows];
  }
}

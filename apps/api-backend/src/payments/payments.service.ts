import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';
import { SmsService } from '../notifications/sms.service';
import { signedImageTicket, verifiedImageUrl } from './cloudinary';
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
} from './providers';

const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const newReference = () => `AGF-${randomBytes(6).toString('hex').toUpperCase()}`;

@Injectable()
export class PaymentsService {
  private readonly log = new Logger('Payments');

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationService,
    private readonly sms: SmsService,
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
      amountNaira: deal.totalAmount,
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
    const deal = await this.prisma.transaction.findUnique({ where: { id: payment.transactionId } });
    if (!deal || deal.buyerId !== userId) throw new ForbiddenException('This payment belongs to another account.');
    return this.reconcile(payment.reference);
  }

  /** Re-check a card payment with the provider and apply it exactly once. */
  async reconcile(reference: string) {
    const payment = await this.prisma.payment.findUnique({ where: { reference } });
    if (!payment) return { status: 'UNKNOWN' };
    if (payment.status !== 'INITIATED') return { status: payment.status, transactionId: payment.transactionId };
    let v: VerifiedPayment;
    try {
      v = payment.method === 'PAYSTACK' ? await paystackVerify(reference) : await flutterwaveVerify(reference);
    } catch (e: any) {
      this.log.warn(`Verify ${reference} failed: ${e?.message}`);
      return { status: 'PENDING', transactionId: payment.transactionId };
    }
    if (!v.paid) return { status: 'PENDING', transactionId: payment.transactionId };
    if (v.currency !== 'NGN' || Math.abs(v.amountNaira - payment.amount) > 0.5) {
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
    const status = await this.applyPaid(payment.id, ['INITIATED'], { providerRef: v.providerRef });
    return { status, transactionId: payment.transactionId };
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
      this.notifications.create(deal.farmerId, `Payment of ${naira(deal.totalAmount)} for ${crop} is secured by AgriFlow. Deliver the goods to the buyer.`, 'PAYMENT_SECURED'),
      this.notifications.create(deal.buyerId, `Your payment for ${crop} is confirmed and held safely. Confirm delivery when you receive it.`, 'PAYMENT_CONFIRMED'),
      this.sms.sendSms(deal.farmer.phone, `AgriFlow: payment for ${crop} is secured. Please deliver to the buyer.`),
      this.sms.sendSms(deal.buyer.phone, `AgriFlow: your payment for ${crop} is confirmed and held until you confirm delivery.`),
    ]);
    return 'SUCCESS';
  }

  // ---------- webhooks ----------

  async handlePaystackEvent(body: any) {
    if (body?.event !== 'charge.success') return;
    const reference = body?.data?.reference;
    if (reference) await this.reconcile(String(reference));
  }

  async handleFlutterwaveEvent(body: any) {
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
    await this.notifyAdmins(`Bank transfer ${reference} of ${naira(deal.totalAmount)} for ${deal.product.crop} is waiting for confirmation.`, 'BANK_TRANSFER_PENDING');
    return { reference, amount: deal.totalAmount, bank };
  }

  async adminConfirmTransfer(adminId: string, paymentId: string) {
    await this.assertAdmin(adminId);
    const payment = await this.prisma.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.method !== 'BANK_TRANSFER') throw new NotFoundException('Transfer not found.');
    const result = await this.applyPaid(paymentId, ['PENDING_REVIEW'], { confirmedBy: adminId });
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

  async openDispute(transactionId: string, buyerId: string, reason: unknown) {
    const text = String(reason ?? '').trim();
    if (text.length < 10 || text.length > 500) throw new BadRequestException('Describe the problem in 10 to 500 characters.');
    const deal = await this.prisma.transaction.findUnique({
      where: { id: transactionId },
      include: { product: { select: { crop: true } } },
    });
    if (!deal) throw new NotFoundException('Deal not found.');
    if (deal.buyerId !== buyerId) throw new ForbiddenException('Only the buyer can report a problem.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, status: 'LOCKED', paymentStatus: 'PAID', disputeStatus: 'NONE' },
      data: { disputeStatus: 'OPEN', disputeReason: text, disputeOpenedAt: new Date() },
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
    if (!deal) throw new NotFoundException('Deal not found.');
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
    if (!deal) throw new NotFoundException('Deal not found.');
    const payout = deal.settlementStatus === 'PAYOUT_PENDING';
    if (!payout && deal.settlementStatus !== 'REFUND_PENDING') throw new BadRequestException('Nothing is waiting to be sent for this deal.');
    const claimed = await this.prisma.transaction.updateMany({
      where: { id: transactionId, settlementStatus: deal.settlementStatus },
      data: { settlementStatus: payout ? 'PAID_OUT' : 'REFUNDED', settlementReference: ref, settledAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This was already marked as sent.');
    await this.audit(adminId, payout ? 'PAYOUT_SENT' : 'REFUND_SENT', 'Transaction', transactionId, { reference: ref });
    const amount = payout ? deal.totalAmount - deal.serviceFee : deal.totalAmount;
    await this.notifications.create(
      payout ? deal.farmerId : deal.buyerId,
      payout ? `${naira(amount)} for ${deal.product.crop} has been sent to your bank account.` : `Your refund of ${naira(amount)} for ${deal.product.crop} has been sent.`,
      payout ? 'PAYOUT_SENT' : 'REFUND_SENT',
    );
    return { status: payout ? 'PAID_OUT' : 'REFUNDED' };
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
    return payments.map((p) => ({
      ...p,
      crop: byId.get(p.transactionId)?.product.crop ?? null,
      buyerName: byId.get(p.transactionId)?.buyer.name ?? null,
      buyerPhone: byId.get(p.transactionId)?.buyer.phone ?? null,
    }));
  }

  async adminSettlements(adminId: string) {
    await this.assertAdmin(adminId);
    const deals = await this.prisma.transaction.findMany({
      where: { settlementStatus: { in: ['PAYOUT_PENDING', 'REFUND_PENDING', 'PAID_OUT', 'REFUNDED'] } },
      include: {
        product: { select: { crop: true } },
        farmer: { select: { name: true, phone: true, bankName: true, bankAccountName: true, bankAccountNumber: true } },
        buyer: { select: { name: true, phone: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    return deals.map((d) => ({
      id: d.id,
      crop: d.product.crop,
      kind: d.settlementStatus.startsWith('REFUND') || d.settlementStatus === 'REFUNDED' ? 'REFUND' : 'PAYOUT',
      settlementStatus: d.settlementStatus,
      settlementReference: d.settlementReference,
      amount: d.settlementStatus.startsWith('REFUND') || d.settlementStatus === 'REFUNDED' ? d.totalAmount : d.totalAmount - d.serviceFee,
      serviceFee: d.serviceFee,
      farmer: d.farmer,
      buyer: d.buyer,
      settledAt: d.settledAt,
    }));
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
    return deals.map((d) => ({
      id: d.id,
      crop: d.product.crop,
      amount: d.totalAmount,
      disputeStatus: d.disputeStatus,
      disputeReason: d.disputeReason,
      disputeNote: d.disputeNote,
      disputeOpenedAt: d.disputeOpenedAt,
      farmer: d.farmer,
      buyer: d.buyer,
    }));
  }
}

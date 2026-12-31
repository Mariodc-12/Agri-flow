import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomBytes } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { NotificationService } from '../notifications/notification.service';
import {
  bankTransferDetails,
  CardProvider,
  flutterwaveEnabled,
  flutterwaveInitialize,
  paystackEnabled,
  paystackInitialize,
} from './providers';
import { verifiedImageUrl } from './cloudinary';
import { autoPayoutEnabled, autoPayoutLimit, executeTransfer, payoutProvider, refundCard, TransferState, verifyTransfer } from './payouts';

import { round2 } from '../common/money';
const naira = (n: number) => `₦${Math.round(n).toLocaleString('en-NG')}`;
const newReference = () => `AGF-${randomBytes(6).toString('hex').toUpperCase()}`;
const DAY = 24 * 3600 * 1000;
export const RENTAL_FEE_RATE = 0.03;

export function rentalPaymentsOn(): boolean {
  return paystackEnabled() || flutterwaveEnabled() || bankTransferDetails() !== null;
}
/** Days after a rental ends before the owner is paid without the renter's confirmation. */
export function rentalReleaseDays(): number {
  const n = Number(process.env.RENTAL_AUTO_RELEASE_DAYS);
  return Number.isFinite(n) && n >= 1 && n <= 30 ? Math.floor(n) : 3;
}

const OPEN_SETTLEMENT = ['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED', 'REFUND_PENDING', 'REFUND_PROCESSING', 'PAID_OUT', 'REFUNDED'];

/** Money for machinery rentals: renter pays, AgriFlow holds, the owner is paid after the rental. */
@Injectable()
export class RentalPaymentsService {
  private readonly log = new Logger('RentalPayments');
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationService) {}

  // ---------- helpers ----------

  private async assertAdmin(adminId: string) {
    const admin = await this.prisma.farmer.findUnique({ where: { id: adminId }, select: { isAdmin: true } });
    if (!admin?.isAdmin) throw new ForbiddenException('Administrator access required.');
  }
  private async notifyAdmins(message: string, type: string) {
    const admins = await this.prisma.farmer.findMany({ where: { isAdmin: true }, select: { id: true } });
    await Promise.allSettled(admins.map((a) => this.notifications.create(a.id, message, type)));
  }
  private audit(adminId: string, action: string, id: string, metadata?: any) {
    return this.prisma.adminAuditLog.create({ data: { adminId, action, entity: 'EquipmentBooking', entityId: id, metadata } });
  }
  private async nameOf(equipmentId: string) {
    const e = await this.prisma.equipment.findUnique({ where: { id: equipmentId }, select: { name: true } });
    return e?.name ?? 'equipment';
  }
  private payoutAmount(b: { totalAmount: unknown; serviceFee: unknown }) {
    return Math.round((Number(b.totalAmount) - Number(b.serviceFee)) * 100) / 100;
  }
  private returnUrl(): string {
    const base = process.env.PAYMENT_RETURN_URL || (process.env.CORS_ORIGINS ?? '').split(',')[0]?.trim();
    if (!base) throw new ServiceUnavailableException('Online payment is not configured yet.');
    return base;
  }

  private async payable(id: string, renterId: string) {
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.renterId !== renterId) throw new ForbiddenException('Only the renter can pay for this booking.');
    if (b.status !== 'APPROVED' || b.paymentStatus !== 'UNPAID') throw new BadRequestException('This booking is not waiting for payment.');
    if (b.paymentDueAt && b.paymentDueAt.getTime() < Date.now()) throw new BadRequestException('The payment time for this booking has passed.');
    return b;
  }

  // ---------- paying ----------

  async startCheckout(bookingId: string, renterId: string, provider: unknown) {
    const p = String(provider ?? '').toUpperCase() as CardProvider;
    if (p !== 'PAYSTACK' && p !== 'FLUTTERWAVE') throw new BadRequestException('Choose a payment method.');
    if ((p === 'PAYSTACK' && !paystackEnabled()) || (p === 'FLUTTERWAVE' && !flutterwaveEnabled())) {
      throw new ServiceUnavailableException('This payment method is not available yet.');
    }
    const b = await this.payable(bookingId, renterId);
    const renter = await this.prisma.farmer.findUnique({ where: { id: renterId }, select: { id: true, name: true, email: true, phone: true } });
    if (!renter) throw new NotFoundException('Account not found.');
    const reference = newReference();
    await this.prisma.payment.create({ data: { transactionId: bookingId, kind: 'BOOKING', method: p, reference, amount: b.totalAmount, status: 'INITIATED' } });
    const input = { reference, amountNaira: Number(b.totalAmount), email: renter.email || `${renter.id}@customers.agriflow.app`, name: renter.name, phone: renter.phone, returnUrl: this.returnUrl() };
    try {
      const url = p === 'PAYSTACK' ? await paystackInitialize(input) : await flutterwaveInitialize(input);
      return { url, reference };
    } catch (e: any) {
      await this.prisma.payment.updateMany({ where: { reference, status: 'INITIATED' }, data: { status: 'FAILED', note: String(e?.message ?? 'Could not start checkout').slice(0, 300) } });
      this.log.warn(`${p} rental checkout failed: ${e?.message}`);
      throw new ServiceUnavailableException('Could not start the payment. Please try again.');
    }
  }

  async bankTransferInfo(bookingId: string, renterId: string) {
    const bank = bankTransferDetails();
    if (!bank) throw new ServiceUnavailableException('Bank transfer is not available yet.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.renterId !== renterId) throw new ForbiddenException('Only the renter can see this.');
    const pending = await this.prisma.payment.findFirst({ where: { transactionId: bookingId, kind: 'BOOKING', method: 'BANK_TRANSFER', status: 'PENDING_REVIEW' } });
    return { bank, amount: b.totalAmount, pendingReference: pending?.reference ?? null };
  }

  async submitBankTransfer(bookingId: string, renterId: string, senderName: unknown, receiptPublicId?: unknown) {
    const bank = bankTransferDetails();
    if (!bank) throw new ServiceUnavailableException('Bank transfer is not available yet.');
    const name = String(senderName ?? '').trim();
    if (name.length < 2 || name.length > 120) throw new BadRequestException('Enter the name on the account you paid from.');
    const existing = await this.prisma.payment.findFirst({ where: { transactionId: bookingId, kind: 'BOOKING', method: 'BANK_TRANSFER', status: 'PENDING_REVIEW' } });
    const mine = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId }, select: { renterId: true } });
    if (existing && mine?.renterId === renterId) return { reference: existing.reference, amount: existing.amount, bank };
    const b = await this.payable(bookingId, renterId);
    const receiptUrl = receiptPublicId ? await verifiedImageUrl('receipts', renterId, receiptPublicId) : null;
    const reference = newReference();
    await this.prisma.$transaction(async (tx: any) => {
      const moved = await tx.equipmentBooking.updateMany({ where: { id: bookingId, status: 'APPROVED', paymentStatus: 'UNPAID' }, data: { paymentStatus: 'PENDING_CONFIRMATION', paymentMethod: 'BANK_TRANSFER' } });
      if (moved.count !== 1) throw new BadRequestException('This booking is not waiting for payment.');
      await tx.payment.create({ data: { transactionId: bookingId, kind: 'BOOKING', method: 'BANK_TRANSFER', reference, amount: b.totalAmount, status: 'PENDING_REVIEW', senderName: name, receiptUrl } });
    });
    await this.notifyAdmins(`Bank transfer ${reference} of ${naira(Number(b.totalAmount))} for a machinery rental is waiting for confirmation.`, 'BANK_TRANSFER_PENDING');
    return { reference, amount: b.totalAmount, bank };
  }

  /** Called by PaymentsService once a payment is verified. Moves it to SUCCESS and marks the booking paid, once. */
  async applyPaid(paymentId: string, fromStatuses: string[], extra: { providerRef?: string; confirmedBy?: string } = {}): Promise<'SUCCESS' | 'NEEDS_REFUND' | 'ALREADY_PROCESSED'> {
    const outcome = await this.prisma.$transaction(async (tx: any) => {
      const claimed = await tx.payment.updateMany({ where: { id: paymentId, status: { in: fromStatuses } }, data: { status: 'SUCCESS', confirmedAt: new Date(), ...extra } });
      if (claimed.count !== 1) return { kind: 'ALREADY_PROCESSED' as const };
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      const booking = await tx.equipmentBooking.findUnique({ where: { id: payment.transactionId } });
      const locked = await tx.equipmentBooking.updateMany({
        where: { id: payment.transactionId, status: 'APPROVED', paymentStatus: { in: ['UNPAID', 'PENDING_CONFIRMATION'] } },
        data: { paymentStatus: 'PAID', paymentPaidAt: new Date(), paymentMethod: payment.method, paymentReference: payment.reference, serviceFee: round2((booking?.totalAmount ?? 0) * RENTAL_FEE_RATE) },
      });
      if (locked.count !== 1) {
        await tx.payment.update({ where: { id: paymentId }, data: { status: 'NEEDS_REFUND', note: 'Paid after the booking was no longer open. Refund the renter.' } });
        return { kind: 'NEEDS_REFUND' as const, payment };
      }
      return { kind: 'SUCCESS' as const, payment };
    });
    if (outcome.kind === 'ALREADY_PROCESSED') return 'ALREADY_PROCESSED';
    const payment = (outcome as any).payment;
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: payment.transactionId } });
    if (!b) return outcome.kind;
    const name = await this.nameOf(b.equipmentId);
    if (outcome.kind === 'NEEDS_REFUND') {
      await this.notifyAdmins(`Payment ${payment.reference} (${naira(payment.amount)}) arrived for a rental that is no longer open. Refund it.`, 'PAYMENT_ATTENTION');
      await this.notifications.create(b.renterId, `Your payment of ${naira(payment.amount)} came in after the booking closed. It will be refunded.`, 'PAYMENT_REFUND');
      return 'NEEDS_REFUND';
    }
    await Promise.allSettled([
      this.notifications.create(b.ownerId, `The renter has paid ${naira(Number(b.totalAmount))} for ${name}. AgriFlow holds it and pays you after the rental.`, 'PAYMENT_SECURED'),
      this.notifications.create(b.renterId, `Your payment for ${name} is confirmed and held safely. It is released to the owner after the rental.`, 'PAYMENT_CONFIRMED'),
    ]);
    return 'SUCCESS';
  }

  async rejectTransfer(adminId: string, payment: { id: string; transactionId: string; reference: string }, text: string) {
    await this.prisma.$transaction(async (tx: any) => {
      const claimed = await tx.payment.updateMany({ where: { id: payment.id, status: 'PENDING_REVIEW' }, data: { status: 'REJECTED', note: text, confirmedBy: adminId, confirmedAt: new Date() } });
      if (claimed.count !== 1) throw new BadRequestException('This transfer was already handled.');
      await tx.equipmentBooking.updateMany({ where: { id: payment.transactionId, paymentStatus: 'PENDING_CONFIRMATION' }, data: { paymentStatus: 'UNPAID', paymentMethod: null } });
    });
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: payment.transactionId } });
    if (b) await this.notifications.create(b.renterId, `We could not confirm your bank transfer (${payment.reference}): ${text}`, 'BANK_TRANSFER_REJECTED');
    return { status: 'REJECTED' };
  }

  // ---------- after the rental ----------

  /** The renter says the rental went fine, so the owner can be paid now. */
  async confirmRental(bookingId: string, renterId: string) {
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.renterId !== renterId) throw new ForbiddenException('Only the renter can confirm this.');
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id: bookingId, paymentStatus: 'PAID', settlementStatus: 'NONE', disputeStatus: 'NONE', status: { in: ['APPROVED', 'COMPLETED'] }, startDate: { lte: new Date() } },
      data: { renterConfirmedAt: new Date(), status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING' },
    });
    if (claimed.count !== 1) throw new BadRequestException('You can confirm once the rental has started and while the payment is still held.');
    const name = await this.nameOf(b.equipmentId);
    await this.notifications.create(b.ownerId, `The renter confirmed the ${name} rental. Your payout is being prepared.`, 'PAYOUT_QUEUED');
    return { status: 'PAYOUT_PENDING' };
  }

  async reportProblem(bookingId: string, renterId: string, reason: unknown) {
    const text = String(reason ?? '').trim();
    if (text.length < 10 || text.length > 500) throw new BadRequestException('Describe the problem in 10 to 500 characters.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.renterId !== renterId) throw new ForbiddenException('Only the renter can report a problem.');
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id: bookingId, paymentStatus: 'PAID', settlementStatus: 'NONE', disputeStatus: 'NONE' },
      data: { disputeStatus: 'OPEN', disputeReason: text, disputeOpenedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('You can only report a problem while the payment is still held.');
    const name = await this.nameOf(b.equipmentId);
    await Promise.allSettled([
      this.notifications.create(b.ownerId, `The renter reported a problem with the ${name} rental. AgriFlow will review it.`, 'DISPUTE_OPENED'),
      this.notifyAdmins(`Dispute opened on a ${name} rental.`, 'DISPUTE_OPENED'),
    ]);
    return { status: 'OPEN' };
  }

  async resolveDispute(adminId: string, bookingId: string, decision: unknown, note: unknown) {
    await this.assertAdmin(adminId);
    const d = String(decision ?? '').toUpperCase();
    if (d !== 'RELEASE' && d !== 'REFUND') throw new BadRequestException('Decision must be RELEASE or REFUND.');
    const text = String(note ?? '').trim().slice(0, 500);
    if (text.length < 5) throw new BadRequestException('Write a short note explaining the decision.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    const release = d === 'RELEASE';
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id: bookingId, disputeStatus: 'OPEN', paymentStatus: 'PAID' },
      data: {
        status: release ? 'COMPLETED' : 'CANCELLED',
        settlementStatus: release ? 'PAYOUT_PENDING' : 'REFUND_PENDING',
        disputeStatus: release ? 'RESOLVED_RELEASE' : 'RESOLVED_REFUND',
        disputeNote: text,
      },
    });
    if (claimed.count !== 1) throw new BadRequestException('This dispute is not open.');
    await this.audit(adminId, release ? 'DISPUTE_RELEASED' : 'DISPUTE_REFUNDED', bookingId, { note: text });
    const name = await this.nameOf(b.equipmentId);
    await Promise.allSettled([
      this.notifications.create(b.ownerId, release ? `The dispute on ${name} was resolved in your favour. Your payout is being prepared.` : `The dispute on ${name} was resolved: the renter will be refunded.`, 'DISPUTE_RESOLVED'),
      this.notifications.create(b.renterId, release ? `The dispute on ${name} was resolved: the payment goes to the owner.` : `The dispute on ${name} was resolved in your favour. Your refund is being prepared.`, 'DISPUTE_RESOLVED'),
    ]);
    return { status: release ? 'RESOLVED_RELEASE' : 'RESOLVED_REFUND' };
  }

  // ---------- admin lists ----------

  async adminSettlements() {
    const rows = await this.prisma.equipmentBooking.findMany({ where: { settlementStatus: { in: OPEN_SETTLEMENT } }, orderBy: { createdAt: 'desc' }, take: 100 });
    return this.decorate(rows, (b, refund) => ({
      id: b.id,
      crop: `Rental: ${b.name}`,
      kind: refund ? 'REFUND' : 'PAYOUT',
      settlementStatus: b.settlementStatus,
      settlementReference: b.settlementReference,
      settlementNote: b.settlementNote,
      canAuto: refund ? true : payoutProvider() !== null,
      amount: refund ? b.totalAmount : this.payoutAmount(b),
      serviceFee: b.serviceFee,
      farmer: b.owner,
      buyer: b.renter,
      settledAt: b.settledAt,
    }));
  }

  async adminDisputes() {
    const rows = await this.prisma.equipmentBooking.findMany({ where: { disputeStatus: { not: 'NONE' } }, orderBy: { disputeOpenedAt: 'desc' }, take: 100 });
    return this.decorate(rows, (b) => ({
      id: b.id,
      crop: `Rental: ${b.name}`,
      amount: b.totalAmount,
      disputeStatus: b.disputeStatus,
      disputeReason: b.disputeReason,
      disputeNote: b.disputeNote,
      disputeImages: [],
      disputeOpenedAt: b.disputeOpenedAt,
      farmer: b.owner,
      buyer: b.renter,
    }));
  }

  private async decorate(rows: any[], shape: (b: any, refund: boolean) => any) {
    const eq = await this.prisma.equipment.findMany({ where: { id: { in: rows.map((r) => r.equipmentId) } }, select: { id: true, name: true } });
    const people = await this.prisma.farmer.findMany({
      where: { id: { in: [...new Set(rows.flatMap((r) => [r.renterId, r.ownerId]))] } },
      select: { id: true, name: true, phone: true, bankName: true, bankAccountName: true, bankAccountNumber: true },
    });
    const en = new Map(eq.map((e) => [e.id, e.name]));
    const pp = new Map(people.map((p) => [p.id, p]));
    return rows.map((r) => shape({ ...r, name: en.get(r.equipmentId) ?? 'equipment', owner: pp.get(r.ownerId) ?? null, renter: pp.get(r.renterId) ?? null }, r.settlementStatus.startsWith('REFUND') || r.settlementStatus === 'REFUNDED'));
  }

  // ---------- payouts and refunds ----------

  async markSettled(adminId: string, bookingId: string, reference: unknown) {
    const ref = String(reference ?? '').trim().slice(0, 100);
    if (ref.length < 3) throw new BadRequestException('Enter the bank transfer reference or a short note.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    const payout = ['PAYOUT_PENDING', 'PAYOUT_PROCESSING', 'PAYOUT_FAILED'].includes(b.settlementStatus);
    if (!payout && !['REFUND_PENDING', 'REFUND_PROCESSING'].includes(b.settlementStatus)) throw new BadRequestException('Nothing is waiting to be sent for this booking.');
    const claimed = await this.prisma.equipmentBooking.updateMany({ where: { id: bookingId, settlementStatus: b.settlementStatus }, data: { settlementStatus: payout ? 'PAID_OUT' : 'REFUNDED', settlementReference: ref, settledAt: new Date() } });
    if (claimed.count !== 1) throw new BadRequestException('This was already marked as sent.');
    await this.audit(adminId, payout ? 'PAYOUT_SENT' : 'REFUND_SENT', bookingId, { reference: ref });
    const name = await this.nameOf(b.equipmentId);
    await this.notifications.create(
      payout ? b.ownerId : b.renterId,
      payout ? `${naira(this.payoutAmount(b))} for the ${name} rental has been sent to your bank account.` : `Your refund of ${naira(Number(b.totalAmount))} for ${name} has been sent.`,
      payout ? 'PAYOUT_SENT' : 'REFUND_SENT',
    );
    return { status: payout ? 'PAID_OUT' : 'REFUNDED' };
  }

  async sendPayout(actor: string | null, bookingId: string) {
    if (actor) await this.assertAdmin(actor);
    const provider = payoutProvider();
    if (!provider) throw new BadRequestException('Automatic payouts are not set up. Add PAYOUT_PROVIDER and the provider key on Render.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (!['PAYOUT_PENDING', 'PAYOUT_FAILED'].includes(b.settlementStatus) || b.disputeStatus === 'OPEN' || b.paymentStatus !== 'PAID') throw new BadRequestException('This booking is not waiting for a payout.');
    const amount = this.payoutAmount(b);
    if (amount <= 0) throw new BadRequestException('Nothing to pay out for this booking.');
    if (!actor && amount > autoPayoutLimit()) throw new BadRequestException('Above the automatic limit; an admin must send it.');
    const owner = await this.prisma.farmer.findUnique({ where: { id: b.ownerId }, select: { bankName: true, bankAccountNumber: true, bankAccountName: true } });
    if (!owner?.bankName || !owner.bankAccountNumber || !owner.bankAccountName) {
      await this.failPayout(b, 'The owner has not saved bank details.', actor);
      throw new BadRequestException('The owner has not saved bank details yet.');
    }
    const reference = `agfpb-${b.id.toLowerCase()}-${b.payoutAttempts + 1}`;
    const claimed = await this.prisma.equipmentBooking.updateMany({
      where: { id: b.id, settlementStatus: b.settlementStatus },
      data: { settlementStatus: 'PAYOUT_PROCESSING', settlementReference: reference, settlementNote: null, payoutAttempts: { increment: 1 }, payoutStartedAt: new Date() },
    });
    if (claimed.count !== 1) throw new BadRequestException('This payout is already being sent.');
    await this.audit(actor ?? 'system', 'PAYOUT_STARTED', b.id, { reference, amount, provider });
    const name = await this.nameOf(b.equipmentId);
    const out = await executeTransfer(provider, { reference, amountNaira: amount, bankName: owner.bankName, accountNumber: owner.bankAccountNumber, accountName: owner.bankAccountName, narration: `AgriFlow rental ${name}` });
    if (out.kind === 'REFUSED') {
      await this.finishPayout(reference, 'FAILED', out.message);
      return { status: 'PAYOUT_FAILED', message: out.message };
    }
    if (out.kind === 'UNKNOWN') {
      const note = 'Could not confirm with the provider. Use "Check status" before sending again.';
      await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, settlementStatus: 'PAYOUT_PROCESSING' }, data: { settlementNote: note } });
      return { status: 'PAYOUT_PROCESSING', message: note };
    }
    if (out.result.state === 'PENDING') return { status: 'PAYOUT_PROCESSING' };
    await this.finishPayout(reference, out.result.state, out.result.message);
    return { status: out.result.state === 'SUCCESS' ? 'PAID_OUT' : 'PAYOUT_FAILED', message: out.result.message };
  }

  private async failPayout(b: any, note: string, actor: string | null) {
    await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, settlementStatus: { in: ['PAYOUT_PENDING', 'PAYOUT_FAILED'] } }, data: { settlementStatus: 'PAYOUT_FAILED', settlementNote: note.slice(0, 300) } });
    if (!actor) {
      await Promise.allSettled([
        this.notifications.create(b.ownerId, 'We could not send your rental payout. Please check your bank details in Edit Profile.', 'PAYOUT_FAILED'),
        this.notifyAdmins(`Automatic rental payout failed: ${note}`, 'PAYOUT_FAILED'),
      ]);
    }
  }

  /** Apply a transfer result (our own call, a signed webhook or a status check). Safe to repeat. */
  async finishPayout(reference: string, state: TransferState, message?: string) {
    if (!reference.startsWith('agfpb-')) return;
    const b = await this.prisma.equipmentBooking.findFirst({ where: { settlementReference: reference } });
    if (!b) return;
    const amount = this.payoutAmount(b);
    const name = await this.nameOf(b.equipmentId);
    if (state === 'SUCCESS') {
      const done = await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, settlementReference: reference, settlementStatus: { in: ['PAYOUT_PROCESSING', 'PAYOUT_FAILED'] } }, data: { settlementStatus: 'PAID_OUT', settledAt: new Date(), settlementNote: null } });
      if (done.count === 1) {
        await this.audit('system', 'PAYOUT_SENT', b.id, { reference, automatic: true });
        await this.notifications.create(b.ownerId, `${naira(amount)} for the ${name} rental has been sent to your bank account.`, 'PAYOUT_SENT');
      }
      return;
    }
    const note = (state === 'REVERSED' ? 'The transfer was reversed by the bank. ' : '') + (message ?? 'The transfer failed.');
    const done = await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, settlementReference: reference, settlementStatus: { in: ['PAYOUT_PROCESSING', 'PAID_OUT'] } }, data: { settlementStatus: 'PAYOUT_FAILED', settlementNote: note.slice(0, 300), settledAt: null } });
    if (done.count === 1) {
      await this.audit('system', 'PAYOUT_FAILED', b.id, { reference, note });
      await Promise.allSettled([
        this.notifications.create(b.ownerId, 'We could not send your rental payout yet. AgriFlow is looking into it.', 'PAYOUT_FAILED'),
        this.notifyAdmins(`Rental payout failed (${name}): ${note}`, 'PAYOUT_FAILED'),
      ]);
    }
  }

  async checkPayout(actor: string | null, bookingId: string) {
    if (actor) await this.assertAdmin(actor);
    const provider = payoutProvider();
    if (!provider) throw new BadRequestException('Automatic payouts are not set up.');
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b || b.settlementStatus !== 'PAYOUT_PROCESSING' || !b.settlementReference) throw new BadRequestException('This payout is not being processed.');
    const r = await verifyTransfer(provider, b.settlementReference);
    if (r.state === 'PENDING') return { status: 'PAYOUT_PROCESSING' };
    await this.finishPayout(b.settlementReference, r.state, r.message);
    return { status: r.state === 'SUCCESS' ? 'PAID_OUT' : 'PAYOUT_FAILED' };
  }

  /** Card refund through the provider the renter paid with. Bank-transfer refunds stay manual. */
  async autoRefund(adminId: string, bookingId: string) {
    await this.assertAdmin(adminId);
    const b = await this.prisma.equipmentBooking.findUnique({ where: { id: bookingId } });
    if (!b) throw new NotFoundException('Booking not found.');
    if (b.settlementStatus !== 'REFUND_PENDING') throw new BadRequestException('No refund is waiting for this booking.');
    const payment = await this.prisma.payment.findFirst({ where: { transactionId: bookingId, kind: 'BOOKING', status: 'SUCCESS' } });
    if (!payment) throw new BadRequestException('No successful payment found for this booking.');
    if (payment.method !== 'PAYSTACK' && payment.method !== 'FLUTTERWAVE') throw new BadRequestException('This was a bank transfer. Send the money back by hand, then mark it as sent.');
    if (payment.method === 'PAYSTACK' ? !paystackEnabled() : !flutterwaveEnabled()) throw new BadRequestException('The provider key for this payment is not set.');
    const claimed = await this.prisma.equipmentBooking.updateMany({ where: { id: bookingId, settlementStatus: 'REFUND_PENDING' }, data: { settlementStatus: 'REFUND_PROCESSING' } });
    if (claimed.count !== 1) throw new BadRequestException('This refund is already being sent.');
    try {
      await refundCard(payment.method, { reference: payment.reference, providerRef: payment.providerRef, amountNaira: Number(payment.amount) });
    } catch (e: any) {
      await this.prisma.equipmentBooking.updateMany({ where: { id: bookingId, settlementStatus: 'REFUND_PROCESSING' }, data: { settlementStatus: 'REFUND_PENDING' } });
      throw new BadRequestException(e?.message || 'The provider did not accept the refund.');
    }
    await this.prisma.equipmentBooking.updateMany({ where: { id: bookingId, settlementStatus: 'REFUND_PROCESSING' }, data: { settlementStatus: 'REFUNDED', settlementReference: `${payment.method} refund of ${payment.reference}`, settledAt: new Date() } });
    await this.audit(adminId, 'REFUND_SENT', bookingId, { automatic: true });
    const name = await this.nameOf(b.equipmentId);
    await this.notifications.create(b.renterId, `Your refund of ${naira(Number(payment.amount))} for ${name} was sent to your card. It can take a few days to show.`, 'REFUND_SENT');
    return { status: 'REFUNDED' };
  }

  // ---------- timer ----------

  /** Cancels unpaid bookings past their deadline, releases rentals nobody disputed, and runs automatic payouts. */
  async sweep() {
    const now = new Date();
    const unpaid = await this.prisma.equipmentBooking.findMany({ where: { status: 'APPROVED', paymentStatus: 'UNPAID', paymentDueAt: { lt: now } }, take: 50 });
    for (const b of unpaid) {
      const done = await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, status: 'APPROVED', paymentStatus: 'UNPAID' }, data: { status: 'CANCELLED', ownerNote: 'Not paid in time.' } });
      if (done.count === 1) {
        const name = await this.nameOf(b.equipmentId);
        await Promise.allSettled([
          this.notifications.create(b.renterId, `Your ${name} booking was cancelled because it was not paid in time.`, 'BOOKING_CANCELLED'),
          this.notifications.create(b.ownerId, `The ${name} booking was cancelled because the renter did not pay in time. Those dates are free again.`, 'BOOKING_CANCELLED'),
        ]);
      }
    }
    const cutoff = new Date(now.getTime() - rentalReleaseDays() * DAY);
    const release = await this.prisma.equipmentBooking.findMany({ where: { paymentStatus: 'PAID', settlementStatus: 'NONE', disputeStatus: 'NONE', status: { in: ['APPROVED', 'COMPLETED'] }, endDate: { lt: cutoff } }, take: 50 });
    for (const b of release) {
      const done = await this.prisma.equipmentBooking.updateMany({ where: { id: b.id, paymentStatus: 'PAID', settlementStatus: 'NONE', disputeStatus: 'NONE' }, data: { status: 'COMPLETED', settlementStatus: 'PAYOUT_PENDING' } });
      if (done.count === 1) {
        const name = await this.nameOf(b.equipmentId);
        await this.notifications.create(b.ownerId, `The ${name} rental ended with no problem reported. Your payout is being prepared.`, 'PAYOUT_QUEUED');
      }
    }
    if (!payoutProvider()) return;
    const stuck = await this.prisma.equipmentBooking.findMany({ where: { settlementStatus: 'PAYOUT_PROCESSING', payoutStartedAt: { lt: new Date(now.getTime() - 10 * 60 * 1000) } }, take: 20 });
    for (const b of stuck) {
      try { await this.checkPayout(null, b.id); } catch (e: any) { this.log.warn(`Rental payout check ${b.id}: ${e?.message}`); }
    }
    if (!autoPayoutEnabled()) return;
    const due = await this.prisma.equipmentBooking.findMany({ where: { settlementStatus: 'PAYOUT_PENDING', paymentStatus: 'PAID', disputeStatus: { not: 'OPEN' } }, orderBy: { createdAt: 'asc' }, take: 20 });
    for (const b of due) {
      try { await this.sendPayout(null, b.id); } catch (e: any) { this.log.warn(`Auto rental payout ${b.id}: ${e?.message}`); }
    }
  }
}

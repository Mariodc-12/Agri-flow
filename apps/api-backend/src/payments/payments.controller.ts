import { Body, Controller, Get, Headers, HttpCode, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { Public } from '../auth/public.decorator';
import { CurrentUser } from '../auth/current-user.decorator';
import { PaymentsService } from './payments.service';
import { RentalPaymentsService } from './rental-payments.service';
import { flutterwaveHashValid, paystackSignatureValid } from './providers';

@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService, private readonly rentals: RentalPaymentsService) {}

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bookings/:id/checkout')
  rentalCheckout(@CurrentUser() userId: string, @Param('id') id: string, @Body('provider') provider: string) {
    return this.rentals.startCheckout(id, userId, provider);
  }

  @Get('bookings/:id/bank-transfer')
  rentalBankInfo(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.rentals.bankTransferInfo(id, userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bookings/:id/bank-transfer')
  rentalBankTransfer(@CurrentUser() userId: string, @Param('id') id: string, @Body('senderName') senderName: string, @Body('receiptPublicId') receiptPublicId?: string) {
    return this.rentals.submitBankTransfer(id, userId, senderName, receiptPublicId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('bookings/:id/confirm')
  rentalConfirm(@CurrentUser() userId: string, @Param('id') id: string) {
    return this.rentals.confirmRental(id, userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('bookings/:id/dispute')
  rentalDispute(@CurrentUser() userId: string, @Param('id') id: string, @Body('reason') reason: string) {
    return this.rentals.reportProblem(id, userId, reason);
  }

  @Get('methods')
  methods() {
    return this.payments.methods();
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('verify/:reference')
  verify(@CurrentUser() userId: string, @Param('reference') reference: string) {
    return this.payments.verifyReference(reference, userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':transactionId/checkout')
  checkout(@CurrentUser() userId: string, @Param('transactionId') id: string, @Body('provider') provider: string) {
    return this.payments.startCheckout(id, userId, provider);
  }

  @Get(':transactionId/bank-transfer')
  bankInfo(@CurrentUser() userId: string, @Param('transactionId') id: string) {
    return this.payments.bankTransferInfo(id, userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post(':transactionId/bank-transfer')
  bankTransfer(@CurrentUser() userId: string, @Param('transactionId') id: string, @Body('senderName') senderName: string, @Body('receiptPublicId') receiptPublicId?: string) {
    return this.payments.submitBankTransfer(id, userId, senderName, receiptPublicId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('receipt-ticket')
  receiptTicket(@CurrentUser() userId: string) {
    return this.payments.receiptTicket(userId);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('dispute-ticket')
  disputeTicket(@CurrentUser() userId: string) {
    return this.payments.disputeTicket(userId);
  }

  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post(':transactionId/dispute')
  dispute(@CurrentUser() userId: string, @Param('transactionId') id: string, @Body('reason') reason: string, @Body('photoPublicIds') photos: string[]) {
    return this.payments.openDispute(id, userId, reason, photos);
  }

  // Webhooks are public but authenticated by the provider's signature. The handler then
  // re-checks the payment with the provider's API, so a forged body can never mark a deal paid.
  @Public()
  @HttpCode(200)
  @Post('webhooks/paystack')
  async paystackWebhook(@Req() req: any, @Headers('x-paystack-signature') signature: string, @Body() body: any) {
    if (!paystackSignatureValid(req.rawBody, signature)) throw new UnauthorizedException();
    await this.payments.handlePaystackEvent(body);
    return { received: true };
  }

  @Public()
  @HttpCode(200)
  @Post('webhooks/flutterwave')
  async flutterwaveWebhook(@Headers('verif-hash') hash: string, @Body() body: any) {
    if (!flutterwaveHashValid(hash)) throw new UnauthorizedException();
    await this.payments.handleFlutterwaveEvent(body);
    return { received: true };
  }
}

@Controller('admin')
export class PaymentsAdminController {
  constructor(private readonly payments: PaymentsService) {}

  @Get('payments')
  list(@CurrentUser() adminId: string) {
    return this.payments.adminPayments(adminId);
  }

  @Post('payments/:id/confirm')
  confirm(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.payments.adminConfirmTransfer(adminId, id);
  }

  @Post('payments/:id/reject')
  reject(@CurrentUser() adminId: string, @Param('id') id: string, @Body('note') note: string) {
    return this.payments.adminRejectTransfer(adminId, id, note);
  }

  @Post('payments/:id/refunded')
  refunded(@CurrentUser() adminId: string, @Param('id') id: string, @Body('reference') reference: string) {
    return this.payments.adminMarkPaymentRefunded(adminId, id, reference);
  }

  @Get('settlements')
  settlements(@CurrentUser() adminId: string) {
    return this.payments.adminSettlements(adminId);
  }

  @Post('settlements/:id/complete')
  complete(@CurrentUser() adminId: string, @Param('id') id: string, @Body('reference') reference: string) {
    return this.payments.adminMarkSettled(adminId, id, reference);
  }

  @Get('payout-info')
  payoutInfo(@CurrentUser() adminId: string) {
    return this.payments.payoutInfo(adminId);
  }

  @Post('settlements/:id/auto')
  autoSettle(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.payments.autoSettle(adminId, id);
  }

  @Post('settlements/:id/check')
  checkSettle(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.payments.checkPayout(adminId, id);
  }

  @Post('payments/:id/auto-refund')
  autoRefundPayment(@CurrentUser() adminId: string, @Param('id') id: string) {
    return this.payments.autoRefundPayment(adminId, id);
  }

  @Get('disputes')
  disputes(@CurrentUser() adminId: string) {
    return this.payments.adminDisputes(adminId);
  }

  @Post('disputes/:id/resolve')
  resolve(@CurrentUser() adminId: string, @Param('id') id: string, @Body('decision') decision: string, @Body('note') note: string) {
    return this.payments.adminResolveDispute(adminId, id, decision, note);
  }
}

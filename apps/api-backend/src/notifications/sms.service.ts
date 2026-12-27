import { Injectable } from '@nestjs/common';

@Injectable()
export class SmsService {
  private readonly apiKey = 'TLnlnydkzlLLvHinwvfmaENVzdpqcshdHdtldnoaMWwMTFPkysMeaInODDvaeN';
  private readonly senderId = 'AgriFlow';

  async sendSms(to: string, message: string) {
    try {
      const response = await fetch('https://api.ng.termii.com/api/sms/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: this.formatPhone(to),
          from: this.senderId,
          sms: message,
          type: 'plain',
          api_key: this.apiKey,
          channel: 'generic',
        }),
      });
      return await response.json();
    } catch (error) {
      console.error('Termii SMS Error:', error);
    }
  }

  private formatPhone(phone: string) {
    if (phone.startsWith('0')) return `234${phone.slice(1)}`;
    if (phone.startsWith('+')) return phone.replace('+', '');
    return phone;
  }
}
export interface OtpDispatchResult {
  dispatched: boolean;
  providerName: string;
  reason?: string;
}

export interface IOtpProvider {
  isConfigured(): boolean;
  sendOtp(recipient: string, channel: 'sms' | 'email', code: string): Promise<OtpDispatchResult>;
}

/**
 * Real external OTP provider adapter.
 * Never fakes OTP verification in production: returns NOT_CONFIGURED unless
 * an approved SMS/Email provider webhook is configured via environment variables.
 */
export class ConfiguredOtpProvider implements IOtpProvider {
  private readonly webhookUrl = process.env.OTP_PROVIDER_WEBHOOK_URL?.trim() || '';
  private readonly apiKey = process.env.OTP_PROVIDER_API_KEY?.trim() || '';

  isConfigured(): boolean {
    return this.webhookUrl.length > 0 && this.apiKey.length > 0;
  }

  async sendOtp(recipient: string, channel: 'sms' | 'email', code: string): Promise<OtpDispatchResult> {
    if (!this.isConfigured()) {
      return {
        dispatched: false,
        providerName: 'UNCONFIGURED',
        reason: 'No approved SMS/Email OTP provider is configured in server secrets.',
      };
    }

    const response = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({ recipient, channel, code }),
    });

    if (!response.ok) {
      return {
        dispatched: false,
        providerName: 'EXTERNAL_OTP_WEBHOOK',
        reason: `Provider returned HTTP ${response.status}`,
      };
    }

    return {
      dispatched: true,
      providerName: 'EXTERNAL_OTP_WEBHOOK',
    };
  }
}

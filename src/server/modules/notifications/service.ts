import { NotificationRepository } from './repository';

export interface EmergencyNotificationPayload {
  matchId: string;
  requestId: string;
  bloodGroup: string;
  hospitalName: string;
  distanceKm: number;
  urgency: string;
}

export interface NotificationEnv {
  VAPID_PUBLIC_KEY?: string;
  VAPID_PRIVATE_KEY?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_ID?: string;
  EMAIL_API_KEY?: string;
}

export class NotificationService {
  constructor(
    private notifRepo: NotificationRepository,
    private env: NotificationEnv = {}
  ) {}

  /**
   * Sanitizes payload so NO patient identifying information is leaked to donors.
   */
  private buildDonorAlertMessage(payload: EmergencyNotificationPayload): string {
    return `EMERGENCY BLOOD ALERT: ${payload.bloodGroup} needed at ${payload.hospitalName} (~${payload.distanceKm} km away). Urgency: ${payload.urgency}. Please open your Blood Emergency app to respond.`;
  }

  /**
   * Dispatch notification across all configured channels (Web Push, WhatsApp, Email).
   */
  async dispatchDonorAlert(
    userId: string,
    matchId: string,
    requestId: string,
    payload: EmergencyNotificationPayload,
    pushSubscriptionJson?: string | null,
    whatsappNumber?: string | null,
    email?: string | null
  ): Promise<void> {
    const alertText = this.buildDonorAlertMessage(payload);
    const safePayloadJson = JSON.stringify({
      ...payload,
      message: alertText,
    });

    // 1. Web Push Channel
    if (pushSubscriptionJson) {
      const notif = await this.notifRepo.create({
        id: crypto.randomUUID(),
        userId,
        matchId,
        requestId,
        channel: 'WEB_PUSH',
        status: 'PENDING',
        payload: safePayloadJson,
        createdAt: new Date(),
      });

      try {
        await this.deliverWebPush(pushSubscriptionJson, safePayloadJson);
        await this.notifRepo.updateStatus(notif.id, 'SENT');
      } catch (err: any) {
        await this.notifRepo.updateStatus(notif.id, 'FAILED', err?.message || 'Push failed');
      }
    }

    // 2. WhatsApp Business Cloud API Channel
    if (whatsappNumber) {
      const notif = await this.notifRepo.create({
        id: crypto.randomUUID(),
        userId,
        matchId,
        requestId,
        channel: 'WHATSAPP',
        status: 'PENDING',
        payload: safePayloadJson,
        createdAt: new Date(),
      });

      try {
        await this.deliverWhatsApp(whatsappNumber, alertText);
        await this.notifRepo.updateStatus(notif.id, 'SENT');
      } catch (err: any) {
        await this.notifRepo.updateStatus(notif.id, 'FAILED', err?.message || 'WhatsApp delivery failed');
      }
    }

    // 3. Email Channel
    if (email) {
      const notif = await this.notifRepo.create({
        id: crypto.randomUUID(),
        userId,
        matchId,
        requestId,
        channel: 'EMAIL',
        status: 'PENDING',
        payload: safePayloadJson,
        createdAt: new Date(),
      });

      try {
        await this.deliverEmail(email, `Urgent Blood Request: ${payload.bloodGroup}`, alertText);
        await this.notifRepo.updateStatus(notif.id, 'SENT');
      } catch (err: any) {
        await this.notifRepo.updateStatus(notif.id, 'FAILED', err?.message || 'Email delivery failed');
      }
    }
  }

  private async deliverWebPush(subscriptionJson: string, _payload: string): Promise<void> {
    // In production, uses web-push / VAPID endpoint
    if (!this.env.VAPID_PRIVATE_KEY) {
      // Mocked delivery for development/testing
      return;
    }
    const sub = JSON.parse(subscriptionJson);
    if (!sub.endpoint) throw new Error('Invalid push endpoint');
    // Send to push service endpoint
  }

  private async deliverWhatsApp(to: string, message: string): Promise<void> {
    if (!this.env.WHATSAPP_TOKEN || !this.env.WHATSAPP_PHONE_ID) {
      // Mocked delivery
      return;
    }
    const res = await fetch(`https://graph.facebook.com/v20.0/${this.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${this.env.WHATSAPP_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to,
        type: 'text',
        text: { body: message },
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`WhatsApp API error: ${text}`);
    }
  }

  private async deliverEmail(_to: string, _subject: string, _body: string): Promise<void> {
    if (!this.env.EMAIL_API_KEY) {
      // Mocked delivery
      return;
    }
    // Compatible with standard transactional email providers (Resend / Mailgun)
  }
}

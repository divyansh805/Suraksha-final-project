import type { NotificationChannelStatus } from '../src/types/suraksha';
import { insertNotificationLog, listNotificationLogs } from './db';

function maskPhone(phone: string): string {
  const clean = phone.replace(/\s+/g, '');
  if (clean.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, clean.length - 4))}${clean.slice(-4)}`;
}

export function getNotificationChannelStatus(): NotificationChannelStatus {
  const smsProvider = (process.env.SMS_PROVIDER || 'none').toLowerCase();
  const smsConfigured =
    smsProvider === 'twilio' &&
    Boolean(process.env.TWILIO_ACCOUNT_SID) &&
    Boolean(process.env.TWILIO_AUTH_TOKEN) &&
    Boolean(process.env.TWILIO_FROM_NUMBER);

  const whatsappConfigured =
    Boolean(process.env.WHATSAPP_API_TOKEN) && Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID);

  let statusText = 'Notification service not connected';
  if (smsConfigured && whatsappConfigured) {
    statusText = 'Twilio SMS & WhatsApp Cloud API configured';
  } else if (smsConfigured) {
    statusText = 'Twilio SMS configured · WhatsApp not connected';
  } else if (whatsappConfigured) {
    statusText = 'WhatsApp Cloud API configured · SMS not connected';
  }

  return {
    smsConfigured,
    whatsappConfigured,
    providerLabel: smsConfigured ? 'Twilio REST API' : whatsappConfigured ? 'Meta WhatsApp Cloud API' : 'Not connected',
    statusText,
    recentLogs: listNotificationLogs(15),
  };
}

export async function dispatchChannelNotification(params: {
  channel: 'sms' | 'whatsapp';
  recipientPhone: string;
  templateType: string;
  messageText: string;
}): Promise<{ delivered: boolean; status: 'sent' | 'not_connected' | 'failed'; detail: string }> {
  const masked = maskPhone(params.recipientPhone);
  const status = getNotificationChannelStatus();

  if (params.channel === 'sms') {
    if (!status.smsConfigured) {
      insertNotificationLog({
        channel: 'sms',
        recipientMasked: masked,
        templateType: params.templateType,
        status: 'not_connected',
        messagePreview: params.messageText.slice(0, 120),
      });
      return {
        delivered: false,
        status: 'not_connected',
        detail: 'Notification service not connected (TWILIO_* / SMS_PROVIDER env vars unset).',
      };
    }

    try {
      const sid = process.env.TWILIO_ACCOUNT_SID!;
      const token = process.env.TWILIO_AUTH_TOKEN!;
      const from = process.env.TWILIO_FROM_NUMBER!;
      const auth = Buffer.from(`${sid}:${token}`).toString('base64');
      const body = new URLSearchParams({
        To: params.recipientPhone,
        From: from,
        Body: params.messageText,
      });
      const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${auth}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: body.toString(),
        signal: AbortSignal.timeout(5000),
      });
      const delivered = res.ok;
      insertNotificationLog({
        channel: 'sms',
        recipientMasked: masked,
        templateType: params.templateType,
        status: delivered ? 'sent' : 'failed',
        messagePreview: params.messageText.slice(0, 120),
      });
      return {
        delivered,
        status: delivered ? 'sent' : 'failed',
        detail: delivered ? 'SMS dispatched via Twilio.' : `Twilio returned HTTP ${res.status}`,
      };
    } catch (err) {
      insertNotificationLog({
        channel: 'sms',
        recipientMasked: masked,
        templateType: params.templateType,
        status: 'failed',
        messagePreview: params.messageText.slice(0, 120),
      });
      return {
        delivered: false,
        status: 'failed',
        detail: err instanceof Error ? err.message : 'SMS request error',
      };
    }
  }

  // WhatsApp channel
  if (!status.whatsappConfigured) {
    insertNotificationLog({
      channel: 'whatsapp',
      recipientMasked: masked,
      templateType: params.templateType,
      status: 'not_connected',
      messagePreview: params.messageText.slice(0, 120),
    });
    return {
      delivered: false,
      status: 'not_connected',
      detail: 'Notification service not connected (WHATSAPP_API_TOKEN / WHATSAPP_PHONE_NUMBER_ID env vars unset).',
    };
  }

  try {
    const phoneId = process.env.WHATSAPP_PHONE_NUMBER_ID!;
    const waToken = process.env.WHATSAPP_API_TOKEN!;
    const res = await fetch(`https://graph.facebook.com/v20.0/${phoneId}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${waToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: params.recipientPhone.replace(/\D/g, ''),
        type: 'text',
        text: { body: params.messageText },
      }),
      signal: AbortSignal.timeout(5000),
    });
    const delivered = res.ok;
    insertNotificationLog({
      channel: 'whatsapp',
      recipientMasked: masked,
      templateType: params.templateType,
      status: delivered ? 'sent' : 'failed',
      messagePreview: params.messageText.slice(0, 120),
    });
    return {
      delivered,
      status: delivered ? 'sent' : 'failed',
      detail: delivered ? 'WhatsApp notification sent.' : `WhatsApp API returned HTTP ${res.status}`,
    };
  } catch (err) {
    insertNotificationLog({
      channel: 'whatsapp',
      recipientMasked: masked,
      templateType: params.templateType,
      status: 'failed',
      messagePreview: params.messageText.slice(0, 120),
    });
    return {
      delivered: false,
      status: 'failed',
      detail: err instanceof Error ? err.message : 'WhatsApp dispatch error',
    };
  }
}

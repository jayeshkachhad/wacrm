import { setVapidDetails, sendNotification } from 'web-push';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export interface PushPayload {
  title: string;
  body: string;
  conversationId?: string;
  url?: string;
  icon?: string;
  badge?: string;
}

export function getVapidConfig() {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:admin@example.com';

  if (!publicKey || !privateKey) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

let vapidConfigured = false;
export function ensureVapidConfig(): boolean {
  if (vapidConfigured) return true;
  const config = getVapidConfig();
  if (!config) return false;
  try {
    setVapidDetails(config.subject, config.publicKey, config.privateKey);
    vapidConfigured = true;
    return true;
  } catch (err) {
    console.error('[web-push] Failed to set VAPID details:', err);
    return false;
  }
}

/**
 * Sends a single Web Push notification with high urgency and 24h TTL
 * to wake mobile devices/desktops even from battery-saving sleep/doze mode.
 */
export async function sendWebPushNotification(
  subscription: { endpoint: string; p256dh: string; auth: string },
  payload: PushPayload
): Promise<{ success: boolean; expired?: boolean; error?: unknown }> {
  if (!ensureVapidConfig()) {
    return { success: false, error: 'VAPID keys not configured' };
  }

  try {
    await sendNotification(
      {
        endpoint: subscription.endpoint,
        keys: {
          p256dh: subscription.p256dh,
          auth: subscription.auth,
        },
      },
      JSON.stringify(payload),
      {
        urgency: 'high', // W3C / RFC 8030 Urgency: high (Wakes Doze / lock screen)
        TTL: 86400,      // 24 hours
      }
    );
    return { success: true };
  } catch (err: unknown) {
    const statusCode = (err as { statusCode?: number; status?: number })?.statusCode ||
                       (err as { statusCode?: number; status?: number })?.status;
    const isExpired = statusCode === 404 || statusCode === 410;
    return { success: false, expired: isExpired, error: err };
  }
}

/**
 * Dispatches a Web Push alert to users within an account.
 * If userIds is provided, only targets those specific users.
 * Automatically cleans up expired (410/404) subscriptions.
 */
export async function dispatchPushToAccount({
  accountId,
  userIds,
  payload,
}: {
  accountId: string;
  userIds?: string[];
  payload: PushPayload;
}): Promise<{ sent: number; failed: number }> {
  if (!ensureVapidConfig()) {
    return { sent: 0, failed: 0 };
  }

  const admin = supabaseAdmin();
  let query = admin
    .from('push_subscriptions')
    .select('id, endpoint, p256dh, auth, user_id')
    .eq('account_id', accountId);

  if (userIds && userIds.length > 0) {
    query = query.in('user_id', userIds);
  }

  const { data: subs, error } = await query;
  if (error || !subs || subs.length === 0) {
    return { sent: 0, failed: 0 };
  }

  let sent = 0;
  let failed = 0;
  const expiredIds: string[] = [];

  await Promise.allSettled(
    subs.map(async (sub) => {
      const res = await sendWebPushNotification(
        { endpoint: sub.endpoint, p256dh: sub.p256dh, auth: sub.auth },
        payload
      );
      if (res.success) {
        sent++;
      } else {
        failed++;
        if (res.expired) {
          expiredIds.push(sub.id);
        }
      }
    })
  );

  // Prune any stale endpoints
  if (expiredIds.length > 0) {
    void admin.from('push_subscriptions').delete().in('id', expiredIds);
  }

  return { sent, failed };
}

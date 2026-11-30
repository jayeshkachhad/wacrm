import { describe, it, expect, vi, beforeEach } from 'vitest';
import { urlBase64ToUint8Array } from '@/lib/notifications/push-client';
import {
  getVapidConfig,
  sendWebPushNotification,
  dispatchPushToAccount,
} from '@/lib/notifications/web-push-server';
import { setVapidDetails, sendNotification } from 'web-push';

vi.mock('web-push', () => ({
  setVapidDetails: vi.fn(),
  sendNotification: vi.fn(),
}));

const mockDelete = vi.fn().mockReturnValue({ in: vi.fn().mockResolvedValue({}) });
const mockSelect = vi.fn();
const mockFrom = vi.fn((table: string) => {
  if (table === 'push_subscriptions') {
    return {
      select: mockSelect,
      delete: mockDelete,
    };
  }
  return {};
});

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => ({
    from: mockFrom,
  }),
}));

describe('Web Push client utilities', () => {
  it('converts urlBase64 to Uint8Array accurately', () => {
    const raw = 'BHkVYC65Mg-qPYvDGNR62rg0FcRxM8eOEyEwEQlTimu-G0g8tbrs2AITfcraVR0b-ZFJjrFnbB-91-_m47uNgOk';
    const arr = urlBase64ToUint8Array(raw);
    expect(arr).toBeInstanceOf(Uint8Array);
    expect(arr.length).toBeGreaterThan(0);
  });
});

describe('Web Push server service', () => {
  const originalEnv = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env = { ...originalEnv };
  });

  it('reads VAPID config when environment variables are set', () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public';
    process.env.VAPID_PRIVATE_KEY = 'test-private';
    process.env.VAPID_SUBJECT = 'mailto:test@example.com';

    const config = getVapidConfig();
    expect(config).toEqual({
      publicKey: 'test-public',
      privateKey: 'test-private',
      subject: 'mailto:test@example.com',
    });
  });

  it('sends notification with urgency: high and TTL: 86400', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public';
    process.env.VAPID_PRIVATE_KEY = 'test-private';
    (sendNotification as any).mockResolvedValueOnce({});

    const result = await sendWebPushNotification(
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test',
        p256dh: 'p256dh-key',
        auth: 'auth-key',
      },
      {
        title: 'New WhatsApp Message',
        body: 'Hello there!',
        conversationId: 'conv-123',
      }
    );

    expect(result.success).toBe(true);
    expect(sendNotification).toHaveBeenCalledWith(
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/test',
        keys: { p256dh: 'p256dh-key', auth: 'auth-key' },
      },
      JSON.stringify({
        title: 'New WhatsApp Message',
        body: 'Hello there!',
        conversationId: 'conv-123',
      }),
      {
        urgency: 'high',
        TTL: 86400,
      }
    );
  });

  it('marks expired subscriptions when 410 Gone is returned and prunes them', async () => {
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = 'test-public';
    process.env.VAPID_PRIVATE_KEY = 'test-private';

    mockSelect.mockReturnValueOnce({
      eq: vi.fn().mockReturnValueOnce({
        data: [
          {
            id: 'sub-1',
            endpoint: 'https://fcm.googleapis.com/test-expired',
            p256dh: 'p1',
            auth: 'a1',
            user_id: 'user-1',
          },
        ],
        error: null,
      }),
    });

    const error410 = new Error('Gone') as any;
    error410.statusCode = 410;
    (sendNotification as any).mockRejectedValueOnce(error410);

    const res = await dispatchPushToAccount({
      accountId: 'account-123',
      payload: { title: 'Test', body: 'Test message' },
    });

    expect(res.sent).toBe(0);
    expect(res.failed).toBe(1);
    expect(mockDelete).toHaveBeenCalled();
  });
});

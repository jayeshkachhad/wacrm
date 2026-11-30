import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { dispatchPushToAccount } from '@/lib/notifications/web-push-server';

export async function POST() {
  try {
    const ctx = await getCurrentAccount();

    const result = await dispatchPushToAccount({
      accountId: ctx.accountId,
      userIds: [ctx.userId],
      payload: {
        title: '🔔 Test Notification',
        body: 'Background Web Push is working! Incoming WhatsApp messages will wake your device like this.',
        url: '/inbox',
      },
    });

    return NextResponse.json({
      success: true,
      sent: result.sent,
      failed: result.failed,
    });
  } catch (err) {
    return toErrorResponse(err);
  }
}

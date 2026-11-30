import { NextResponse } from 'next/server';
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account';
import { supabaseAdmin } from '@/lib/flows/admin-client';

export async function POST(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const body = await request.json();

    const subscription = body.subscription;
    if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
      return NextResponse.json(
        { error: 'Invalid push subscription payload' },
        { status: 400 }
      );
    }

    const { endpoint, keys } = subscription;
    const userAgent = typeof body.userAgent === 'string' ? body.userAgent.slice(0, 500) : null;

    const admin = supabaseAdmin();
    const { error } = await admin
      .from('push_subscriptions')
      .upsert(
        {
          account_id: ctx.accountId,
          user_id: ctx.userId,
          endpoint,
          p256dh: keys.p256dh,
          auth: keys.auth,
          user_agent: userAgent,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'endpoint' }
      );

    if (error) {
      console.error('[push/subscribe] Failed to save subscription:', error);
      return NextResponse.json({ error: 'Database save failed' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await getCurrentAccount();
    const body = await request.json();

    const endpoint = body.endpoint;
    if (!endpoint || typeof endpoint !== 'string') {
      return NextResponse.json({ error: 'Endpoint required' }, { status: 400 });
    }

    const admin = supabaseAdmin();
    const { error } = await admin
      .from('push_subscriptions')
      .delete()
      .eq('user_id', ctx.userId)
      .eq('endpoint', endpoint);

    if (error) {
      console.error('[push/subscribe] Failed to delete subscription:', error);
      return NextResponse.json({ error: 'Database delete failed' }, { status: 500 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    return toErrorResponse(err);
  }
}

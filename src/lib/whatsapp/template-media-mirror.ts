import type { SupabaseClient } from '@supabase/supabase-js';
import { MIRROR_BUCKET } from './mirror-inbound-media';
import { extensionForMime } from '@/lib/media/filename';

/**
 * Checks if a URL points to an internal Meta/WhatsApp CDN host.
 * Meta's Cloud API refuses to download media from these URLs with 403 Forbidden
 * (e.g., scontent.whatsapp.net, lookaside.fbsbx.com, *.fbcdn.net).
 */
export function isMetaCdnUrl(url?: string | null): boolean {
  if (!url) return false;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    return (
      hostname.endsWith('.whatsapp.net') ||
      hostname.endsWith('.fbcdn.net') ||
      hostname.endsWith('.facebook.com') ||
      hostname === 'lookaside.fbsbx.com'
    );
  } catch {
    return false;
  }
}

/**
 * Downloads media from a public URL (like Meta's preview CDN URL) and
 * mirrors it into Supabase Storage under `chat-media/account-<accountId>/templates/...`.
 * Returns the durable public URL that Meta Cloud API can fetch without 403 Forbidden.
 */
export async function mirrorTemplateMedia(
  supabase: SupabaseClient,
  accountId: string,
  templateName: string,
  mediaUrl: string,
): Promise<string | null> {
  if (!mediaUrl || !accountId) return null;

  try {
    const res = await fetch(mediaUrl, {
      signal: AbortSignal.timeout(15_000),
    });

    if (!res.ok) {
      console.warn(
        `[mirrorTemplateMedia] Failed to fetch media from ${mediaUrl}: status ${res.status}`,
      );
      return null;
    }

    const contentType = (res.headers.get('content-type') || 'image/png')
      .split(';')[0]
      .trim()
      .toLowerCase();
    const ext = extensionForMime(contentType) || 'png';
    const bytes = new Uint8Array(await res.arrayBuffer());

    if (bytes.byteLength === 0) return null;

    const sanitizedName = templateName.replace(/[^a-zA-Z0-9_-]/g, '_');
    const objectPath = `account-${accountId}/templates/${sanitizedName}-${Date.now()}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from(MIRROR_BUCKET)
      .upload(objectPath, bytes, {
        contentType,
        cacheControl: '31536000',
        upsert: true,
      });

    if (uploadError) {
      console.warn(`[mirrorTemplateMedia] Storage upload failed:`, uploadError.message);
      return null;
    }

    const {
      data: { publicUrl },
    } = supabase.storage.from(MIRROR_BUCKET).getPublicUrl(objectPath);

    return publicUrl || null;
  } catch (err) {
    console.warn(`[mirrorTemplateMedia] Error mirroring media:`, err);
    return null;
  }
}

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { isMetaCdnUrl, mirrorTemplateMedia } from './template-media-mirror';

describe('isMetaCdnUrl', () => {
  it('returns true for scontent.whatsapp.net', () => {
    expect(
      isMetaCdnUrl(
        'https://scontent.whatsapp.net/v/t61.29466-34/917655052_n.png?oh=123&oe=456',
      ),
    ).toBe(true);
  });

  it('returns true for lookaside.fbsbx.com', () => {
    expect(isMetaCdnUrl('https://lookaside.fbsbx.com/sample.png')).toBe(true);
  });

  it('returns true for fbcdn.net subdomains', () => {
    expect(isMetaCdnUrl('https://scontent-bom1-1.xx.fbcdn.net/v/img.jpg')).toBe(true);
  });

  it('returns true for facebook.com subdomains', () => {
    expect(isMetaCdnUrl('https://graph.facebook.com/v21.0/media')).toBe(true);
  });

  it('returns false for supabase storage urls', () => {
    expect(
      isMetaCdnUrl(
        'https://tsogegpbsjvmimuiclhd.supabase.co/storage/v1/object/public/chat-media/header.png',
      ),
    ).toBe(false);
  });

  it('returns false for arbitrary urls or null/empty', () => {
    expect(isMetaCdnUrl('https://example.com/image.png')).toBe(false);
    expect(isMetaCdnUrl('')).toBe(false);
    expect(isMetaCdnUrl(null)).toBe(false);
    expect(isMetaCdnUrl(undefined)).toBe(false);
  });
});

describe('mirrorTemplateMedia', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('downloads bytes and uploads to storage', async () => {
    const fakeBuffer = new Uint8Array([1, 2, 3, 4]);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        headers: new Headers({ 'content-type': 'image/png' }),
        arrayBuffer: async () => fakeBuffer.buffer,
      })),
    );

    const uploadMock = vi.fn(async () => ({ error: null }));
    const getPublicUrlMock = vi.fn((path: string) => ({
      data: { publicUrl: `https://mock.supabase.co/storage/v1/object/public/${path}` },
    }));

    const mockSupabase = {
      storage: {
        from: vi.fn(() => ({
          upload: uploadMock,
          getPublicUrl: getPublicUrlMock,
        })),
      },
    } as any;

    const res = await mirrorTemplateMedia(
      mockSupabase,
      'acc-123',
      'surat5',
      'https://scontent.whatsapp.net/sample.png',
    );

    expect(res).toContain('https://mock.supabase.co/storage/v1/object/public/account-acc-123/templates/surat5-');
    expect(uploadMock).toHaveBeenCalledOnce();
  });

  it('returns null if fetch fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: false,
        status: 404,
      })),
    );

    const mockSupabase = { storage: { from: vi.fn() } } as any;
    const res = await mirrorTemplateMedia(
      mockSupabase,
      'acc-123',
      'surat5',
      'https://broken.url/sample.png',
    );

    expect(res).toBeNull();
  });
});

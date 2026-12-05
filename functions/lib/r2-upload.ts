import { Env } from './types.ts';

const MAX_WEBP_BYTES = 71680; // 70 KB

export async function uploadShopImageToR2(
  request: Request,
  env: Env
): Promise<
  | { ok: true; url: string; key: string; bytes: number }
  | { ok: false; status: number; error: string }
> {
  if (!env.IMAGES_BUCKET) {
    return {
      ok: false,
      status: 503,
      error:
        'Cloudflare R2 binding (IMAGES_BUCKET) is unavailable in this preview environment. Paste an image URL manually below, or deploy to Cloudflare Pages with [[r2_buckets]] configured.',
    };
  }

  const rawPublicUrl = env.R2_PUBLIC_URL?.trim();
  if (!rawPublicUrl) {
    return {
      ok: false,
      status: 503,
      error: 'R2_PUBLIC_URL environment variable is not configured.',
    };
  }

  const basePublicUrl = rawPublicUrl.replace(/\/$/, '');
  if (!/^https?:\/\//i.test(basePublicUrl)) {
    return {
      ok: false,
      status: 500,
      error: 'R2_PUBLIC_URL must be a valid https:// or http:// URL.',
    };
  }

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return {
      ok: false,
      status: 400,
      error: 'Multipart form data with a compressed WebP image file is required.',
    };
  }

  const file = formData.get('file');
  if (!file || typeof file === 'string') {
    return { ok: false, status: 400, error: 'Missing image file field.' };
  }

  if (file.size === 0 || file.size > MAX_WEBP_BYTES) {
    return {
      ok: false,
      status: 400,
      error: `Uploaded image must be strictly under 70 KB (71,680 bytes). Received ${file.size} bytes.`,
    };
  }

  const randomBytes = new Uint8Array(6);
  crypto.getRandomValues(randomBytes);
  const randomHex = Array.from(randomBytes, (b) => b.toString(16).padStart(2, '0')).join('');
  const key = `shops/${Date.now()}-${randomHex}.webp`;

  try {
    const arrayBuffer = await file.arrayBuffer();
    await env.IMAGES_BUCKET.put(key, arrayBuffer, {
      httpMetadata: {
        contentType: 'image/webp',
        cacheControl: 'public, max-age=31536000, immutable',
      },
    });

    return {
      ok: true,
      url: `${basePublicUrl}/${key}`,
      key,
      bytes: file.size,
    };
  } catch (err) {
    return {
      ok: false,
      status: 502,
      error: err instanceof Error ? err.message : 'Unable to write image to Cloudflare R2.',
    };
  }
}

import { randomUUID, createHash } from 'crypto';
import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';

function creds() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) throw new ServiceUnavailableException('Photo upload is not configured yet.');
  return { cloudName, apiKey, apiSecret };
}

/** Short-lived signed upload ticket scoped to one folder and one new file. The API secret never leaves the server. */
export function signedImageTicket(folder: string, ownerId: string) {
  const { cloudName, apiKey, apiSecret } = creds();
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = `${folder}/${ownerId}/${randomUUID()}`;
  const signature = createHash('sha1')
    .update(`overwrite=false&public_id=${publicId}&timestamp=${timestamp}` + apiSecret)
    .digest('hex');
  return { cloudName, apiKey, timestamp, publicId, overwrite: false, signature };
}

/** Confirms with Cloudinary that an image exists under this owner's folder and returns its delivery URL. */
export async function verifiedImageUrl(folder: string, ownerId: string, publicId: unknown): Promise<string> {
  const { cloudName, apiKey, apiSecret } = creds();
  const id = String(publicId ?? '');
  if (!id.startsWith(`${folder}/${ownerId}/`) || id.length > 200) {
    throw new BadRequestException('That photo does not belong to this account.');
  }
  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${cloudName}/resources/image/upload/${encodeURIComponent(id)}`,
    { headers: { Authorization: 'Basic ' + Buffer.from(`${apiKey}:${apiSecret}`).toString('base64') } },
  );
  if (!response.ok) throw new BadRequestException('Upload not found. Please try again.');
  const asset: any = await response.json();
  if (asset.resource_type !== 'image' || asset.type !== 'upload' || !/^(jpe?g|png|webp)$/i.test(String(asset.format)) || Number(asset.bytes) > 8 * 1024 * 1024) {
    throw new BadRequestException('Use a JPG, PNG or WebP photo under 8 MB.');
  }
  return `https://res.cloudinary.com/${cloudName}/image/upload/q_auto,f_auto/${id}`;
}

/** Public id from one of our delivery URLs, or null for anything that is not ours. */
export function publicIdFromUrl(url: unknown): string | null {
  const m = /^https:\/\/res\.cloudinary\.com\/([^/]+)\/image\/upload\/(?:[^/]*,[^/]*\/|v\d+\/)?(.+)$/.exec(String(url ?? ''));
  if (!m || m[1] !== process.env.CLOUDINARY_CLOUD_NAME) return null;
  return m[2].replace(/\.[a-z0-9]+$/i, '');
}

/** Best effort: removes photos from Cloudinary. Never throws, so deleting an account is never blocked by it. */
export async function deleteImages(urls: unknown[]): Promise<number> {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  if (!cloudName || !apiKey || !apiSecret) return 0;
  let removed = 0;
  for (const id of new Set(urls.map(publicIdFromUrl).filter((x): x is string => !!x))) {
    try {
      const timestamp = Math.floor(Date.now() / 1000);
      const signature = createHash('sha1').update(`public_id=${id}&timestamp=${timestamp}` + apiSecret).digest('hex');
      const body = new URLSearchParams({ public_id: id, timestamp: String(timestamp), api_key: apiKey, signature }).toString();
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/image/destroy`, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } });
      if (res.ok) removed++;
    } catch {
      /* ignore */
    }
  }
  return removed;
}

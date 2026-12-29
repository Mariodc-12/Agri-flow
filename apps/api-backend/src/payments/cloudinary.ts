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

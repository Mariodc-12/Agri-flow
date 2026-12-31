import { BadRequestException } from '@nestjs/common';
import { round2 } from '../common/money';

/** Units the app offers, plus the singular forms used by buy requests. */
export const PRODUCT_UNITS = ['bags', 'kg', 'tons', 'crates', 'baskets', 'bag', 'tonne', 'basket', 'crate', 'piece', 'litre'];
export const MAX_IMAGES = 5;

export function cleanText(raw: unknown, label: string, min: number, max: number): string {
  const text = typeof raw === 'string' ? raw.trim() : '';
  if (text.length < min) throw new BadRequestException(`Enter the ${label}.`);
  if (text.length > max) throw new BadRequestException(`The ${label} is too long (${max} characters at most).`);
  return text;
}

export function positiveNumber(raw: unknown, label: string, max: number): number {
  const n = typeof raw === 'number' || (typeof raw === 'string' && raw.trim() !== '') ? round2(Number(raw)) : NaN;
  if (!Number.isFinite(n) || n <= 0 || n > max) throw new BadRequestException(`Enter a valid ${label}.`);
  return n;
}

/** Only photos from AgriFlow's own image storage, so a listing cannot point at an arbitrary website. */
export function ownImages(raw: unknown): string[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > MAX_IMAGES) throw new BadRequestException(`Add up to ${MAX_IMAGES} photos.`);
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const prefix = cloud ? `https://res.cloudinary.com/${cloud}/image/upload/` : 'https://res.cloudinary.com/';
  if (!raw.every((u) => typeof u === 'string' && u.length <= 500 && u.startsWith(prefix))) {
    throw new BadRequestException('Upload photos through the AgriFlow app.');
  }
  return raw as string[];
}

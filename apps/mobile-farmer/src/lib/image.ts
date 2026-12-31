/**
 * Cloudinary can resize and re-encode on the fly. Photos are shown at phone size, so asking for a
 * width-limited, auto-format, auto-quality copy makes them download several times smaller.
 * Non-Cloudinary or already-transformed URLs are returned unchanged.
 */
export function optimizeImage(url: string | null | undefined, width = 800): string {
  if (!url) return '';
  const marker = '/image/upload/';
  const at = url.indexOf(marker);
  if (!url.includes('res.cloudinary.com') || at === -1) return url;
  const rest = url.slice(at + marker.length);
  // already has a transformation (first segment isn't a version like v123 or a folder path)
  if (/^[a-z]_[^/]*\//.test(rest) || rest.startsWith('f_') || rest.startsWith('q_')) return url;
  return url.slice(0, at + marker.length) + `f_auto,q_auto,c_limit,w_${Math.round(width)}/` + rest;
}

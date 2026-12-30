import { publicIdFromUrl, deleteImages } from './cloudinary';

describe('Cloudinary cleanup', () => {
  beforeEach(() => { process.env.CLOUDINARY_CLOUD_NAME = 'demo'; process.env.CLOUDINARY_API_KEY = 'k'; process.env.CLOUDINARY_API_SECRET = 's'; });
  afterEach(() => { delete process.env.CLOUDINARY_CLOUD_NAME; delete process.env.CLOUDINARY_API_KEY; delete process.env.CLOUDINARY_API_SECRET; jest.restoreAllMocks(); });

  it('extracts the public id from our own URLs only', () => {
    expect(publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/avatars/u1/abc')).toBe('avatars/u1/abc');
    expect(publicIdFromUrl('https://res.cloudinary.com/demo/image/upload/v123/products/u1/abc.jpg')).toBe('products/u1/abc');
    expect(publicIdFromUrl('https://res.cloudinary.com/other/image/upload/x/y')).toBeNull();
    expect(publicIdFromUrl('https://evil.example/image/upload/x/y')).toBeNull();
    expect(publicIdFromUrl(null)).toBeNull();
  });

  it('deletes each photo once and survives failures', async () => {
    global.fetch = jest.fn().mockRejectedValueOnce(new Error('net')).mockResolvedValue({ ok: true }) as any;
    const n = await deleteImages([
      'https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/a/1/x',
      'https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/a/1/x',
      'https://res.cloudinary.com/demo/image/upload/q_auto,f_auto/a/1/y',
      'not a url',
    ]);
    expect(global.fetch).toHaveBeenCalledTimes(2);
    expect(n).toBe(1);
  });
});

import { Platform } from 'react-native';

const CLOUD = process.env.EXPO_PUBLIC_CLOUDINARY_CLOUD_NAME;
const PRESET = process.env.EXPO_PUBLIC_CLOUDINARY_UPLOAD_PRESET;

/** Uploads one local image to Cloudinary and returns its https URL. */
export async function uploadImage(uri: string, name = `kyc_${Date.now()}.jpg`): Promise<string> {
  if (!CLOUD || !PRESET) throw new Error('Image upload is not configured.');
  const endpoint = `https://api.cloudinary.com/v1_1/${CLOUD}/image/upload`;

  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    return new Promise((resolve, reject) => {
      const form = new FormData();
      form.append('file', blob, name);
      form.append('upload_preset', PRESET as string);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', endpoint);
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText);
          if (xhr.status >= 200 && xhr.status < 300 && data.secure_url) resolve(data.secure_url);
          else reject(new Error(data.error?.message || 'Upload failed.'));
        } catch {
          reject(new Error('Invalid response from the upload service.'));
        }
      };
      xhr.onerror = () => reject(new Error('Network error during upload.'));
      xhr.send(form);
    });
  }

  const form = new FormData();
  form.append('file', { uri, type: 'image/jpeg', name } as any);
  form.append('upload_preset', PRESET as string);
  const res = await fetch(endpoint, { method: 'POST', body: form });
  const data = await res.json();
  if (!res.ok || !data.secure_url) throw new Error(data.error?.message || 'Upload failed.');
  return data.secure_url;
}

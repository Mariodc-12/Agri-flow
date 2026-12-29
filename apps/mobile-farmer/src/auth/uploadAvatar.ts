import { Platform } from 'react-native';

type AvatarTicket = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  publicId: string;
  overwrite: false;
  signature: string;
};

/** Uploads a profile picture using a server-signed ticket; returns the Cloudinary public id. */
export async function uploadAvatar(uri: string, ticket: AvatarTicket): Promise<string> {
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob, 'avatar.jpg');
  } else {
    form.append('file', { uri, type: 'image/jpeg', name: 'avatar.jpg' } as any);
  }
  form.append('api_key', ticket.apiKey);
  form.append('timestamp', String(ticket.timestamp));
  form.append('public_id', ticket.publicId);
  form.append('overwrite', 'false');
  form.append('signature', ticket.signature);
  const response = await fetch(`https://api.cloudinary.com/v1_1/${ticket.cloudName}/image/upload`, {
    method: 'POST',
    body: form,
  });
  const result = await response.json();
  if (!response.ok || result.public_id !== ticket.publicId) {
    throw new Error(result.error?.message || 'Picture upload failed.');
  }
  return result.public_id as string;
}

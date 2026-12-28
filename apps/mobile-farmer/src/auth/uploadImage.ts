import { Platform } from 'react-native';

type KycUploadTicket = {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  publicId: string;
  type: 'authenticated';
  overwrite: false;
  signature: string;
};

/** Uploads a KYC image using a server signature and authenticated delivery type. */
export async function uploadImage(uri: string, ticket: KycUploadTicket): Promise<string> {
  if (!ticket?.cloudName || !ticket.apiKey || !ticket.signature || ticket.type !== 'authenticated') {
    throw new Error('Secure ID upload could not be authorized.');
  }
  const endpoint = `https://api.cloudinary.com/v1_1/${ticket.cloudName}/image/upload`;
  const form = new FormData();
  if (Platform.OS === 'web') {
    const blob = await (await fetch(uri)).blob();
    form.append('file', blob, 'identity-document.jpg');
  } else {
    form.append('file', { uri, type: 'image/jpeg', name: 'identity-document.jpg' } as any);
  }
  form.append('api_key', ticket.apiKey);
  form.append('timestamp', String(ticket.timestamp));
  form.append('public_id', ticket.publicId);
  form.append('type', ticket.type);
  form.append('overwrite', 'false');
  form.append('signature', ticket.signature);

  const response = await fetch(endpoint, { method: 'POST', body: form });
  const result = await response.json();
  if (!response.ok || result.public_id !== ticket.publicId || result.type !== 'authenticated') {
    throw new Error(result.error?.message || 'Private ID upload failed.');
  }
  return result.public_id as string;
}

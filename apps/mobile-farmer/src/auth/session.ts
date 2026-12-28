import AsyncStorage from '@react-native-async-storage/async-storage';

const TOKEN_KEY = '@agriflow_token';
const API_URL: string = (process.env.EXPO_PUBLIC_API_URL as string) ?? '';

let token: string | null = null;
let onUnauthorized: (() => void) | null = null;
let installed = false;

export async function loadToken() {
  try {
    token = await AsyncStorage.getItem(TOKEN_KEY);
  } catch {
    token = null;
  }
  return token;
}

export async function saveToken(t: string) {
  token = t;
  await AsyncStorage.setItem(TOKEN_KEY, t);
}

export async function clearToken() {
  token = null;
  try {
    await AsyncStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export function setUnauthorizedHandler(fn: (() => void) | null) {
  onUnauthorized = fn;
}

/**
 * Wraps the global fetch once so every call to the AgriFlow API carries the
 * login token. Requests to other hosts (e.g. Cloudinary) are left untouched.
 * A 401 from the API (expired or invalid token) signs the user out.
 */
export function installAuthFetch() {
  if (installed) return;
  installed = true;
  const original = globalThis.fetch.bind(globalThis);
  (globalThis as any).fetch = async (input: any, init?: any) => {
    const url: string = typeof input === 'string' ? input : input?.url ?? String(input);
    const isApi = !!API_URL && url.startsWith(API_URL);
    let nextInit = init;
    if (isApi && token) {
      const headers = new Headers(init?.headers);
      if (!headers.has('Authorization')) headers.set('Authorization', `Bearer ${token}`);
      nextInit = { ...init, headers };
    }
    const res = await original(input, nextInit);
    if (isApi && res.status === 401 && token && !url.includes('/farmer/login')) {
      onUnauthorized?.();
    }
    return res;
  };
}

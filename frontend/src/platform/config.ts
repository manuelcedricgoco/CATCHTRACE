import { Platform } from 'react-native';

/** Set EXPO_PUBLIC_API_URL when building. It is an address, not a secret. */
const configured = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');

export const DEFAULT_API_URL = configured || (Platform.OS === 'web' ? `${window.location.protocol}//${window.location.hostname}:8000/api/v1` : 'http://10.0.2.2:8000/api/v1');

/** Accepts "192.168.1.10:8000" as typed by hand and returns the full API address. */
export function normalizeServerUrl(input: string): string | null {
  const text = input.trim().replace(/\/+$/, '');
  try {
    const url = new URL(/^https?:\/\//i.test(text) ? text : `http://${text}`);
    if (!url.hostname) return null;
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '') || '/api/v1'}`;
  } catch {
    return null;
  }
}

import { scanFromURLAsync } from 'expo-camera';

/** Text of the first QR code in a picture, or null. */
export const readQrImage = async (uri: string): Promise<string | null> => (await scanFromURLAsync(uri, ['qr']))[0]?.data ?? null;

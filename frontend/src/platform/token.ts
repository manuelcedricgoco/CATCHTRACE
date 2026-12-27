import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

const KEY = 'catchtrace.token';

/** Devices keep the token in the Android Keystore or iOS Keychain. Browsers never see one, they use an HttpOnly cookie. */
export const readToken = (): Promise<string | null> => (Platform.OS === 'web' ? Promise.resolve(null) : SecureStore.getItemAsync(KEY));

export async function saveToken(token: string | null): Promise<void> {
  if (Platform.OS === 'web') return;
  if (token) await SecureStore.setItemAsync(KEY, token);
  else await SecureStore.deleteItemAsync(KEY);
}

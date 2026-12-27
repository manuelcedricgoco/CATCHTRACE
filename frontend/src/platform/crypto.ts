import * as Crypto from 'expo-crypto';

// Android and iOS have no built-in crypto object. Browsers do.
if (typeof globalThis.crypto?.getRandomValues !== 'function') {
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: { ...globalThis.crypto, getRandomValues: Crypto.getRandomValues } });
}

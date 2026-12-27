import { Platform } from 'react-native';

/** Installed apps are offline by nature. A website has to store itself first. Development always loads fresh files. */
export function keepAppOffline(): void {
  if (Platform.OS !== 'web' || __DEV__ || !('serviceWorker' in navigator)) return;
  // Without it the site still works, but needs a connection to open.
  navigator.serviceWorker.register('/sw.js').catch((error) => console.warn('This browser cannot keep the app for offline use.', error));
}

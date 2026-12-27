import * as Location from 'expo-location';

export interface Fix { latitude: number; longitude: number; accuracy_m: number | null }

/** One position, asked for only when the user taps the button. Works without internet on devices with GPS. */
export async function currentPosition(): Promise<Fix> {
  const { granted, canAskAgain } = await Location.requestForegroundPermissionsAsync();
  if (!granted) throw new Error(canAskAgain ? 'Location access was not allowed.' : 'Location access is turned off for CATCHTRACE. Allow it in your settings.');
  const position = await Promise.race([
    Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }),
    new Promise<null>((resolve) => setTimeout(() => resolve(null), 20000)),
  ]).catch(() => null);
  const found = position ?? (await Location.getLastKnownPositionAsync({ maxAge: 5 * 60_000 }).catch(() => null));
  if (!found) throw new Error('Your position could not be found. Try outdoors, or enter the coordinates.');
  return { latitude: Number(found.coords.latitude.toFixed(7)), longitude: Number(found.coords.longitude.toFixed(7)), accuracy_m: found.coords.accuracy === null ? null : Math.round(found.coords.accuracy) };
}

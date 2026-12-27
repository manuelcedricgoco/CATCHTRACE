import { Redirect, useLocalSearchParams } from 'expo-router';

/** Where a scanned label leads when the phone's own camera app opens it. */
export default function Trace() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  return <Redirect href={{ pathname: '/batches/[uuid]', params: { uuid } }} />;
}

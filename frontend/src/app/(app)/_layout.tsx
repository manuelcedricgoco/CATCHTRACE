import { Slot } from 'expo-router';
import { Shell } from '@/features/shell/Shell';

export default function AppLayout() {
  return <Shell><Slot /></Shell>;
}

import { View } from 'react-native';
import { TONES, type Tone } from './Badge';

/** A thin bar for a share of a whole. The number always stands next to it as text. */
export function Meter({ share, tone = 'teal', height = 6 }: { share: number; tone?: Tone; height?: number }) {
  return (
    <View aria-hidden style={{ height, borderRadius: height / 2, backgroundColor: '#E3EAF0', overflow: 'hidden' }}>
      {share > 0 ? <View style={{ width: `${Math.min(100, Math.max(2, share * 100))}%`, height: '100%', borderTopRightRadius: 4, borderBottomRightRadius: 4, backgroundColor: TONES[tone].mark }} /> : null}
    </View>
  );
}

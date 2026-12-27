import type { LucideIcon } from 'lucide-react-native';
import { ActivityIndicator, Pressable, type PressableStateCallbackType, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';
import { Text } from './Text';
import { color, radius, TOUCH, useLayout } from './theme';

/** react-native-web also reports hovering. */
export type PressState = PressableStateCallbackType & { hovered?: boolean };

type Kind = 'primary' | 'secondary' | 'ghost' | 'danger';

const KINDS: Record<Kind, { base: string; hover: string; border: string; text: string }> = {
  primary: { base: color.teal, hover: color.tealDark, border: color.teal, text: '#FFFFFF' },
  secondary: { base: color.surface, hover: color.hover, border: color.lineStrong, text: color.text },
  ghost: { base: 'transparent', hover: color.hover, border: 'transparent', text: color.teal },
  danger: { base: color.red, hover: color.redDark, border: color.red, text: '#FFFFFF' },
};

interface ButtonProps {
  label: string;
  onPress: () => void;
  icon?: LucideIcon;
  kind?: Kind;
  busy?: boolean;
  disabled?: boolean;
  small?: boolean;
  grow?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function Button({ label, onPress, icon: Icon, kind = 'primary', busy = false, disabled = false, small = false, grow = false, style }: ButtonProps) {
  const { wide } = useLayout();
  const look = KINDS[kind];
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={(state) => {
        const { pressed, hovered } = state as PressState;
        return [styles.button, { minHeight: small ? 36 : wide ? 42 : TOUCH, paddingHorizontal: small ? 12 : 16, backgroundColor: pressed || hovered ? look.hover : look.base, borderColor: look.border }, grow && { flex: 1 }, disabled && styles.off, style];
      }}
    >
      {busy ? <ActivityIndicator size="small" color={look.text} /> : Icon ? <Icon size={18} color={look.text} strokeWidth={2} /> : null}
      <Text variant={small ? 'smallStrong' : 'strong'} numberOfLines={1} style={{ color: look.text, flexShrink: 1 }}>{label}</Text>
    </Pressable>
  );
}

interface IconButtonProps { icon: LucideIcon; label: string; onPress: () => void; tint?: string; disabled?: boolean; size?: number; hover?: string; style?: StyleProp<ViewStyle> }

/** Icon only, so the label is required for screen readers. */
export function IconButton({ icon: Icon, label, onPress, tint = color.muted, disabled = false, size = 20, hover = color.hover, style }: IconButtonProps) {
  const { wide } = useLayout();
  const box = wide ? 36 : 44;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress} style={(state) => [styles.icon, { width: box, height: box, backgroundColor: (state as PressState).hovered || state.pressed ? hover : 'transparent' }, disabled && styles.off, style]}>
      <Icon size={size} color={tint} strokeWidth={2} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: radius.md, borderWidth: 1 },
  icon: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  off: { opacity: 0.5 },
});

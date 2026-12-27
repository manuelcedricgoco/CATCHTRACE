import { Text as Base, type TextProps, type TextStyle } from 'react-native';
import { color, font } from './theme';

const VARIANTS = {
  display: { fontFamily: font.bold, fontSize: 26, lineHeight: 32, letterSpacing: -0.3 },
  title: { fontFamily: font.bold, fontSize: 21, lineHeight: 28, letterSpacing: -0.2 },
  heading: { fontFamily: font.semibold, fontSize: 16, lineHeight: 22 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 22 },
  strong: { fontFamily: font.semibold, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: font.medium, fontSize: 14, lineHeight: 20 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  smallStrong: { fontFamily: font.semibold, fontSize: 13, lineHeight: 18 },
  code: { fontFamily: font.mono, fontSize: 14, lineHeight: 20 },
  figure: { fontFamily: font.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
} satisfies Record<string, TextStyle>;

export type TextVariant = keyof typeof VARIANTS;

interface Props extends TextProps {
  variant?: TextVariant;
  tone?: 'text' | 'muted' | 'onNavy' | 'onNavyMuted' | 'teal' | 'green' | 'amber' | 'red' | 'ocean';
  center?: boolean;
}

export function Text({ variant = 'body', tone = 'text', center, style, ...rest }: Props) {
  const heading = variant === 'display' || variant === 'title' || variant === 'heading';
  return <Base accessibilityRole={heading ? 'header' : undefined} {...rest} style={[VARIANTS[variant], { color: color[tone] }, center && { textAlign: 'center' }, style]} />;
}

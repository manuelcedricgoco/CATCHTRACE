import type { ComponentRef } from 'react';
import { Platform, type TextInput, useWindowDimensions, type View } from 'react-native';

export const color = {
  navy: '#0B2A4A', navyDeep: '#071F38', navyLine: '#1E4167', onNavy: '#FFFFFF', onNavyMuted: '#A9BED3',
  teal: '#0E7C86', tealDark: '#0A626A', tealSoft: '#E2F1F2', tealBright: '#2BB3A8',
  ocean: '#1D5F9E', oceanSoft: '#E5EEF8',
  background: '#F3F6F9', surface: '#FFFFFF', sunken: '#F7F9FB', hover: '#EEF3F7',
  line: '#DCE4EB', lineStrong: '#AEBCCA',
  text: '#12263A', muted: '#526679', placeholder: '#6B7D8E',
  green: '#1A7A48', greenSoft: '#E3F3EA', greenMark: '#2E9E63',
  amber: '#865300', amberSoft: '#FCF0D4', amberMark: '#D48A06',
  red: '#B3261E', redDark: '#8F1D17', redSoft: '#FBE8E6', redMark: '#CF3A31',
  overlay: 'rgba(7, 31, 56, 0.48)',
} as const;

/** Four-point spacing. */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 4, md: 6, lg: 8 } as const;

export const font = {
  regular: 'PublicSans_400Regular',
  medium: 'PublicSans_500Medium',
  semibold: 'PublicSans_600SemiBold',
  bold: 'PublicSans_700Bold',
  mono: 'IBMPlexMono_500Medium',
} as const;

/** Only things that float above the page cast a shadow. */
export const floating = { boxShadow: '0 8px 28px rgba(7, 31, 56, 0.18), 0 1px 3px rgba(7, 31, 56, 0.12)' } as const;

export const WIDE = 1024;
export const MEDIUM = 700;

/** Phones and small tablets get tabs, sheets and cards. Wide screens get the sidebar, popovers and tables. */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  return { width, height, wide: width >= WIDE, medium: width >= MEDIUM };
}

export const isWeb = Platform.OS === 'web';
/** Comfortable to hit with a wet thumb. */
export const TOUCH = 48;

export type ViewRef = ComponentRef<typeof View>;
export type InputRef = ComponentRef<typeof TextInput>;

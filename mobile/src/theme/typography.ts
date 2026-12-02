import { TextStyle } from 'react-native';

const baseTypography: Record<string, { fontSize: number; lineHeight: number; fontWeight: TextStyle['fontWeight']; letterSpacing?: number }> = {
  display: {
    fontSize: 32,
    lineHeight: 40,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  h1: {
    fontSize: 24,
    lineHeight: 32,
    fontWeight: '700',
  },
  h2: {
    fontSize: 20,
    lineHeight: 28,
    fontWeight: '600',
  },
  h3: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '600',
  },
  bodyLarge: {
    fontSize: 16,
    lineHeight: 24,
    fontWeight: '400',
  },
  bodyRegular: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400',
  },
  bodyBold: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600',
  },
  caption: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
  },
  button: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '600',
  },
};

export const typography: Record<string, TextStyle> = {
  ...baseTypography,
};

export const applySeniorTypography = (isSeniorMode: boolean) => {
  const scale = isSeniorMode ? 1.25 : 1.0;
  Object.keys(baseTypography).forEach((key) => {
    const base = baseTypography[key];
    typography[key] = {
      ...base,
      fontSize: Math.round(base.fontSize * scale),
      lineHeight: Math.round(base.lineHeight * scale),
    };
  });
};

/**
 * Shared design tokens. Private-banking aesthetic per spec section 24:
 * clarity, trust, minimal hierarchy, large numbers, no gamification.
 */
export const colors = {
  background: '#F7F7F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F0F1EE',
  border: '#E4E4E0',
  textPrimary: '#14161A',
  textSecondary: '#5B6068',
  textTertiary: '#69746F',
  accent: '#1B3B36', // deep green — trust, not trading-app neon
  accentSoft: '#E7EEEC',
  positive: '#1F7A4D',
  negative: '#B3392C',
  managerBadge: '#8A6D1D',
  managerBadgeBg: '#FBF3DE',
  divider: '#ECECE9',
};

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
};

export const typography = {
  display: { fontSize: 32, fontWeight: '600' as const, letterSpacing: -0.5 },
  h1: { fontSize: 22, fontWeight: '600' as const },
  h2: { fontSize: 18, fontWeight: '600' as const },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const },
  bodyMedium: { fontSize: 15, fontWeight: '500' as const },
  caption: { fontSize: 13, lineHeight: 19, fontWeight: '400' as const },
  label: { fontSize: 12, fontWeight: '500' as const, letterSpacing: 0.4 },
};

export const radii = {
  sm: 8,
  md: 12,
  lg: 16,
};

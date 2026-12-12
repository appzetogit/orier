export const lightColors = {
  primary: '#2365F6', // Orier Electric Royal Blue
  primaryLight: '#EEF4FF', // Soft ice blue tint
  primaryDark: '#1547C2', // Deep royal blue
  primaryGradientStart: '#2A72FF',
  primaryGradientEnd: '#1354E2',

  secondary: '#0C101E', // Dark navy accent
  secondaryLight: '#F1F5F9',

  background: '#F8FAFC', // Sleek clean background
  surface: '#FFFFFF',
  card: '#FFFFFF',

  text: '#0D111A', // Deep obsidian black
  textSecondary: '#64748B', // Slate gray
  textMuted: '#94A3B8', // Light slate

  border: '#E2E8F0', // Crisp modern border
  borderLight: '#EDF2F7',
  divider: '#F1F5F9',

  success: '#10B981', // Online green / verified
  error: '#EF4444', // Red-500
  liveRed: '#EF4444', // Pulsating Live room tag
  warning: '#F59E0B',
  info: '#2365F6',

  chipBg: '#F1F5F9',
  chipActiveBg: '#EEF4FF',
  chipActiveText: '#2365F6',

  keypadBg: '#F1F5F9',
  keypadKeyBg: '#FFFFFF',

  white: '#FFFFFF',
  black: '#000000',
  transparent: 'transparent',
  offerText: '#2365F6',
};

export const darkColors: typeof lightColors = {
  primary: '#3B82F6',
  primaryLight: '#1E293B',
  primaryDark: '#1D4ED8',
  primaryGradientStart: '#3B82F6',
  primaryGradientEnd: '#1D4ED8',

  secondary: '#E2E8F0',
  secondaryLight: '#1E293B',

  background: '#0B0F19',
  surface: '#111827',
  card: '#151D2F',

  text: '#F8FAFC',
  textSecondary: '#94A3B8',
  textMuted: '#64748B',

  border: '#1F2937',
  borderLight: '#1A2234',
  divider: '#1F2937',

  success: '#34D399',
  error: '#F87171',
  liveRed: '#EF4444',
  warning: '#FBBF24',
  info: '#60A5FA',

  chipBg: '#1E293B',
  chipActiveBg: '#1E3A8A',
  chipActiveText: '#60A5FA',

  keypadBg: '#111827',
  keypadKeyBg: '#1F2937',

  white: '#111827',
  black: '#FFFFFF',
  transparent: 'transparent',
  offerText: '#60A5FA',
};

export const colors = lightColors;

export type ColorsType = typeof lightColors;

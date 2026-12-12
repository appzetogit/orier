import { useMemo } from 'react';
import { useThemeStore } from './themeStore';
import { lightColors, darkColors } from './colors';

export const useStyles = <T>(
  getStyles: (colors: typeof lightColors) => T,
): T => {
  const theme = useThemeStore(state => state.theme);
  const colors = theme === 'dark' ? darkColors : lightColors;
  return useMemo(() => getStyles(colors), [colors, getStyles]);
};

export const useThemeColors = () => {
  const theme = useThemeStore(state => state.theme);
  return theme === 'dark' ? darkColors : lightColors;
};

import { createTheme, type MantineColorsTuple } from '@mantine/core';

// Orier brand (Orier/src/theme/colors.ts): Electric Royal Blue #2365F6, navy #0C101E
const orier: MantineColorsTuple = ['#EEF4FF', '#DCE6FF', '#B6CBFF', '#8CAEFF', '#6894FD', '#4F83FB', '#2365F6', '#1A54D6', '#1547C2', '#0F3A9E'];
// Dark mode follows the app's navy surfaces instead of Mantine's neutral greys
const dark: MantineColorsTuple = ['#E2E8F0', '#CBD5E1', '#94A3B8', '#64748B', '#253045', '#1A2234', '#111827', '#0B0F19', '#080B13', '#05070D'];

export const theme = createTheme({
  primaryColor: 'orier',
  primaryShade: { light: 6, dark: 5 },
  colors: { orier, dark },
  fontFamily: '"Plus Jakarta Sans", system-ui, -apple-system, "Segoe UI", sans-serif',
  headings: { fontFamily: '"Plus Jakarta Sans", system-ui, sans-serif', fontWeight: '700' },
  defaultRadius: 'md',
  cursorType: 'pointer',
  components: {
    Card: { defaultProps: { radius: 'lg', withBorder: true, padding: 'lg' } },
    Paper: { defaultProps: { radius: 'lg' } },
    Badge: { defaultProps: { radius: 'sm' }, styles: { root: { textTransform: 'none', fontWeight: 600 } } },
    Tooltip: { defaultProps: { withArrow: true } },
  },
});

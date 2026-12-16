import { useEffect, useRef, type ReactNode } from 'react';
import { Navigate, NavLink, Outlet, useLocation } from 'react-router';
import {
  ActionIcon, AppShell, Badge, Box, Burger, Center, Group, Loader, NavLink as MNavLink, ScrollArea, Stack,
  Text, Tooltip, useComputedColorScheme, useMantineColorScheme,
} from '@mantine/core';
import { useDisclosure } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconAdjustmentsHorizontal, IconAlertTriangle, IconBroadcast, IconCalendarEvent, IconFileText, IconLayoutDashboard, IconLogout,
  IconHelpCircle, IconHash, IconLayoutBottombar, IconListNumbers, IconMicrophone, IconMicrophone2, IconMoon, IconSettings, IconShieldCheck,
  IconSparkles, IconStethoscope, IconSun, IconTags, IconUsers,
} from '@tabler/icons-react';
import { Logo } from '../shared/Logo';
import { LANDING_SECTIONS } from '../shared/landingContent';
import { checkSession, logout, useApi, useSession } from './data/api.ts';
import type { ReportStatus } from './data/model.ts';
import { confirmAction } from './ui';

const NAV = [
  { group: 'Overview', items: [{ to: '/admin', label: 'Dashboard', icon: IconLayoutDashboard }] },
  {
    group: 'Community',
    items: [
      { to: '/admin/users', label: 'Users', icon: IconUsers },
      { to: '/admin/rooms', label: 'Rooms', icon: IconMicrophone2, badge: 'live' as const },
      { to: '/admin/reports', label: 'Reports', icon: IconAlertTriangle, badge: 'reports' as const },
    ],
  },
  {
    group: 'Engagement',
    items: [
      { to: '/admin/events', label: 'Networking events', icon: IconCalendarEvent },
      { to: '/admin/broadcasts', label: 'Push notifications', icon: IconBroadcast },
    ],
  },
  {
    group: 'Content',
    items: [
      { to: '/admin/taxonomy', label: 'Interests & locations', icon: IconTags },
      { to: '/admin/legal', label: 'Terms & privacy', icon: IconFileText },
    ],
  },
  {
    group: 'System',
    items: [
      { to: '/admin/diagnostics', label: 'App diagnosis', icon: IconStethoscope },
      { to: '/admin/operations', label: 'Operations', icon: IconAdjustmentsHorizontal },
      { to: '/admin/settings', label: 'Settings', icon: IconSettings },
    ],
  },
];

const LANDING_ICONS = { hero: IconSparkles, topics: IconHash, how: IconListNumbers, host: IconMicrophone, safety: IconShieldCheck, faq: IconHelpCircle, footer: IconLayoutBottombar };
const LANDING_NAV = LANDING_SECTIONS.map(s => ({ to: `/admin/landing/${s.key}`, label: s.label, icon: LANDING_ICONS[s.key] }));

export default function AdminLayout() {
  const me = useSession(s => s.me);
  const counts = useApi<Record<ReportStatus, number>>(me ? '/admin/reports/counts' : null, 15_000).data;
  const openReports = counts?.open ?? 0;
  const seen = useRef<number | null>(null);
  const [opened, { toggle, close }] = useDisclosure();
  const { setColorScheme } = useMantineColorScheme();
  const scheme = useComputedColorScheme('light');
  const { pathname } = useLocation();

  useEffect(() => {
    if (me === undefined) checkSession();
  }, [me]);
  useEffect(close, [pathname, close]);
  useEffect(() => {
    if (!counts) return;
    if (seen.current !== null && openReports > seen.current)
      notifications.show({ color: 'red', title: 'New report', message: 'A room was reported. Open Reports to review it.', autoClose: 6000 });
    seen.current = openReports;
  }, [counts, openReports]);

  if (me === undefined) return <Center h="100vh"><Loader /></Center>;
  if (!me) return <Navigate to="/admin/login" replace state={{ from: pathname }} />;

  const badge = (kind?: 'live' | 'reports'): ReactNode =>
    kind === 'live' ? (
      <span className="live-dot" style={{ width: 7, height: 7 }} />
    ) : kind === 'reports' && openReports ? (
      <Badge size="sm" color="red" variant="filled">{openReports}</Badge>
    ) : null;

  return (
    <AppShell header={{ height: 60 }} navbar={{ width: 260, breakpoint: 'sm', collapsed: { mobile: !opened } }} padding="lg">
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between" wrap="nowrap">
          <Group gap="sm" wrap="nowrap">
            <Burger opened={opened} onClick={toggle} hiddenFrom="sm" size="sm" />
            <Logo size={26} to="/admin" />
            <Badge variant="light" size="sm" visibleFrom="xs">Admin</Badge>
          </Group>
          <Group gap="xs" wrap="nowrap">
            <ActionIcon variant="default" size="lg" onClick={() => setColorScheme(scheme === 'dark' ? 'light' : 'dark')} aria-label="Toggle color scheme">
              {scheme === 'dark' ? <IconSun size={18} /> : <IconMoon size={18} />}
            </ActionIcon>
            <Tooltip label={`Sign out (${me.email} · ${me.role})`}>
              <ActionIcon variant="light" color="red" size="lg" aria-label="Sign out"
                onClick={() => confirmAction({ title: 'Sign out?', body: 'You’ll need to log in again to use the admin panel.', label: 'Sign out', danger: true, onConfirm: logout })}>
                <IconLogout size={18} />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Group>
      </AppShell.Header>

      <AppShell.Navbar p="sm">
        <AppShell.Section grow component={ScrollArea}>
          <Stack gap={4}>
              {NAV.flatMap(g => g.items).map(i => (
                <MNavLink
                  key={i.to}
                  component={NavLink}
                  to={i.to}
                  end={i.to === '/admin'}
                  label={i.label}
                  leftSection={<i.icon size={18} stroke={1.7} />}
                  rightSection={badge('badge' in i ? i.badge : undefined)}
                  active={i.to === '/admin' ? pathname === '/admin' : pathname.startsWith(i.to)}
                  style={{ borderRadius: 8 }}
                  fw={500}
                />
              ))}
              <Text size="xs" fw={700} c="dimmed" tt="uppercase" mt="md" mb={4} px="sm" style={{ letterSpacing: '.06em' }}>Manage Landing page</Text>
              {LANDING_NAV.map(i => (
                <MNavLink key={i.to} component={NavLink} to={i.to} label={i.label} leftSection={<i.icon size={18} stroke={1.7} />}
                  active={pathname === i.to} style={{ borderRadius: 8 }} fw={500} />
              ))}
          </Stack>
        </AppShell.Section>
      </AppShell.Navbar>

      <AppShell.Main bg={scheme === 'dark' ? 'dark.7' : 'gray.0'}>
        <Box maw={1480} mx="auto">
          <Outlet />
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}

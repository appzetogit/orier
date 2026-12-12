import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';
import {
  Anchor, Avatar, Badge, Button, Card, Center, Group, Indicator, Loader, NumberInput, Progress, Select, Stack, Text, Textarea, ThemeIcon, Title, Tooltip,
} from '@mantine/core';
import { Sparkline } from '@mantine/charts';
import { modals } from '@mantine/modals';
import { IconAlertTriangle, IconBan, IconCircleCheck, IconClock, IconRosetteDiscountCheckFilled, IconTrash, IconUserPause } from '@tabler/icons-react';
import { STEP_LABEL, type Card as UserCard, type OnboardingStep, type ReportStatus, type Time, type UserStatus } from './data/model.ts';

dayjs.extend(relativeTime);

/** Re-render every `ms` so durations/"x ago" stay live. */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(id);
  }, [ms]);
  return now;
}

/** Server timestamps are ISO strings; charts use epoch ms. */
export const ms = (t: Time | number) => new Date(t).getTime();
export const ago = (t: Time | number) => dayjs(t).fromNow();
export const stamp = (t: Time | number) => dayjs(t).format('D MMM YYYY, HH:mm');
export const compact = (n: number) =>
  n >= 1_000_000 ? `${+(n / 1_000_000).toFixed(1)}M` : n >= 10_000 ? `${+(n / 1000).toFixed(1)}K` : n.toLocaleString('en-IN');
export const dur = (ms: number) => {
  const m = Math.max(0, Math.floor(ms / 60_000));
  const s = Math.max(0, Math.floor(ms / 1000) % 60);
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m ${String(s).padStart(2, '0')}s`;
};
export const maskPhone = (phone: string) => `${phone.slice(0, 5)}••••${phone.slice(-3)}`;
export const displayName = (u?: { name: string } | null) => (u ? u.name || 'Unnamed member' : 'Deleted user');

const initials = (u?: UserCard) => (u?.name ? u.name.split(' ').map(p => p[0]).slice(0, 2).join('') : '#');

export function UserAvatar({ user, size = 36, presence = true }: { user?: UserCard; size?: number; presence?: boolean }) {
  const avatar = (
    <Avatar src={user?.avatar} size={size} radius="xl" color="initials" name={user?.name || undefined} alt={user?.name}>
      {initials(user)}
    </Avatar>
  );
  if (!presence) return avatar;
  return (
    <Indicator color="teal" size={Math.max(8, size / 4)} offset={size / 7} position="bottom-end" withBorder disabled={!user?.online}>
      {avatar}
    </Indicator>
  );
}

export function UserCell({ user, sub, link = true }: { user?: UserCard; sub?: ReactNode; link?: boolean }) {
  const name = (
    <Group gap={4} wrap="nowrap">
      <Text size="sm" fw={600} truncate c={user?.name ? undefined : 'dimmed'}>
        {displayName(user)}
      </Text>
      {user?.verified && <IconRosetteDiscountCheckFilled size={15} color="var(--mantine-color-orier-6)" aria-label="Verified" />}
    </Group>
  );
  return (
    <Group gap="sm" wrap="nowrap" miw={0}>
      <UserAvatar user={user} />
      <div style={{ minWidth: 0 }}>
        {link && user ? (
          <Anchor component={Link} to={`/admin/users/${user.id}`} underline="never" c="inherit" onClick={e => e.stopPropagation()}>
            {name}
          </Anchor>
        ) : (
          name
        )}
        <Text size="xs" c="dimmed" truncate>
          {sub ?? (user?.role || '—')}
        </Text>
      </div>
    </Group>
  );
}

const USER_STATUS: Record<UserStatus, { color: string; icon: ReactNode; label: string }> = {
  active: { color: 'teal', icon: <IconCircleCheck size={12} />, label: 'Active' },
  suspended: { color: 'orange', icon: <IconUserPause size={12} />, label: 'Suspended' },
  banned: { color: 'red', icon: <IconBan size={12} />, label: 'Banned' },
  deleted: { color: 'gray', icon: <IconTrash size={12} />, label: 'Deleted' },
};
export function StatusBadge({ status }: { status: UserStatus }) {
  const s = USER_STATUS[status];
  return (
    <Badge color={s.color} variant="light" leftSection={s.icon}>
      {s.label}
    </Badge>
  );
}

const REPORT_STATUS: Record<ReportStatus, { color: string; label: string }> = {
  open: { color: 'red', label: 'Open' },
  reviewing: { color: 'yellow', label: 'Reviewing' },
  resolved: { color: 'teal', label: 'Resolved' },
  dismissed: { color: 'gray', label: 'Dismissed' },
};
export function ReportBadge({ status }: { status: ReportStatus }) {
  return (
    <Badge color={REPORT_STATUS[status].color} variant={status === 'open' ? 'filled' : 'light'}>
      {REPORT_STATUS[status].label}
    </Badge>
  );
}

export function StepBadge({ step }: { step: OnboardingStep }) {
  return step === 'done' ? (
    <Badge variant="light" color="teal" leftSection={<IconCircleCheck size={12} />}>Onboarded</Badge>
  ) : (
    <Tooltip label="Stuck at this onboarding screen">
      <Badge variant="light" color="yellow" leftSection={<IconClock size={12} />}>
        {STEP_LABEL[step]}
      </Badge>
    </Tooltip>
  );
}

/** "5m ago" / "3h ago" / "12d ago": fits table cells without wrapping. */
export const since = (t: Time | number) => {
  const m = Math.max(0, Math.round((Date.now() - ms(t)) / 60_000));
  return m < 1 ? 'just now' : m < 60 ? `${m}m ago` : m < 1440 ? `${Math.round(m / 60)}h ago` : `${Math.round(m / 1440)}d ago`;
};

/** Ranked horizontal bars: label + value as text above a thin bar (text never sits inside the colour). */
export function RankBars({ data, color = 'orier.6', format = v => v.toLocaleString('en-IN') }: {
  data: { name: string; value: number; color?: string }[];
  color?: string;
  format?: (v: number) => string;
}) {
  const max = Math.max(1, ...data.map(d => d.value));
  return (
    <Stack gap={12}>
      {data.map(d => (
        <div key={d.name}>
          <Group justify="space-between" gap="xs" wrap="nowrap" mb={5}>
            <Text size="sm" truncate>{d.name}</Text>
            <Text size="sm" fw={600} className="tnum" style={{ whiteSpace: 'nowrap' }}>{format(d.value)}</Text>
          </Group>
          <Progress value={(d.value / max) * 100} color={d.color ?? color} size={8} radius="xl" aria-label={`${d.name}: ${format(d.value)}`} />
        </div>
      ))}
    </Stack>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <Group justify="space-between" align="flex-end" mb="lg" wrap="wrap" gap="sm">
      <div>
        <Title order={2} fz={26}>{title}</Title>
        {subtitle && <Text c="dimmed" size="sm" mt={4}>{subtitle}</Text>}
      </div>
      {actions && <Group gap="xs">{actions}</Group>}
    </Group>
  );
}

export function StatCard({
  label, value, icon, hint, spark, color = 'orier', to,
}: { label: string; value: ReactNode; icon: ReactNode; hint?: ReactNode; spark?: number[]; color?: string; to?: string }) {
  const card = (
    <Card h="100%" style={{ transition: 'border-color .15s' }}>
      <Group justify="space-between" align="flex-start" wrap="nowrap">
        <div>
          <Text size="xs" tt="uppercase" fw={700} c="dimmed" lts={0.4}>{label}</Text>
          <Text fz={28} fw={800} mt={6} lh={1}>{value}</Text>
        </div>
        <ThemeIcon variant="light" color={color} size={38} radius="md">{icon}</ThemeIcon>
      </Group>
      {spark && spark.length > 1 && (
        <Sparkline mt="sm" h={34} data={spark} curveType="monotone" color={color === 'red' ? 'red.6' : 'orier.6'} fillOpacity={0.18} strokeWidth={2} />
      )}
      {hint && <Text size="xs" c="dimmed" mt={spark ? 4 : 'sm'}>{hint}</Text>}
    </Card>
  );
  return to ? <Anchor component={Link} to={to} underline="never" c="inherit">{card}</Anchor> : card;
}

export function confirmAction(opts: { title: string; body: ReactNode; label: string; danger?: boolean; onConfirm: () => void }) {
  modals.openConfirmModal({
    title: <Text component="span" fw={700}>{opts.title}</Text>,
    children: <Text size="sm">{opts.body}</Text>,
    labels: { confirm: opts.label, cancel: 'Cancel' },
    confirmProps: { color: opts.danger ? 'red' : undefined },
    onConfirm: opts.onConfirm,
  });
}

const REASONS = ['Spam or misleading', 'Harassment or bullying', 'Hate speech', 'Scam or fraud', 'Fake identity', 'Repeated room violations'];

function SanctionForm({ kind, onSubmit }: { kind: 'suspend' | 'ban'; onSubmit: (days: number, reason: string) => void }) {
  const [days, setDays] = useState<number | string>(7);
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const full = [reason, note.trim()].filter(Boolean).join(' · ');
  return (
    <Stack>
      {kind === 'ban' && (
        <Group gap="xs" c="red" wrap="nowrap">
          <IconAlertTriangle size={18} />
          <Text size="sm">Banned members are signed out everywhere and can’t sign up again with this number.</Text>
        </Group>
      )}
      <Select label="Reason" placeholder="Pick a reason" data={REASONS} value={reason} onChange={setReason} required />
      {kind === 'suspend' && <NumberInput label="Duration (days)" min={1} max={365} value={days} onChange={setDays} />}
      <Textarea label="Internal note" placeholder="Optional context for other admins" autosize minRows={2} value={note} onChange={e => setNote(e.currentTarget.value)} />
      <Group justify="flex-end">
        <Button variant="default" onClick={() => modals.closeAll()}>Cancel</Button>
        <Button color={kind === 'ban' ? 'red' : 'orange'} disabled={!reason} onClick={() => { onSubmit(Number(days) || 1, full); modals.closeAll(); }}>
          {kind === 'ban' ? 'Ban' : 'Suspend'}
        </Button>
      </Group>
    </Stack>
  );
}

export function openSanction(kind: 'suspend' | 'ban', who: string, onSubmit: (days: number, reason: string) => void) {
  modals.open({ title: <Text component="span" fw={700}>{kind === 'ban' ? 'Ban' : 'Suspend'} {who}</Text>, children: <SanctionForm kind={kind} onSubmit={onSubmit} /> });
}

export function Empty({ children }: { children: ReactNode }) {
  return <Text c="dimmed" ta="center" py="xl" size="sm">{children}</Text>;
}

/** Loader until the first response, then the error if it failed. */
export function Loading({ error }: { error?: Error }) {
  return error ? (
    <Text c="red" ta="center" py="xl" size="sm">{error.message}</Text>
  ) : (
    <Center py="xl"><Loader /></Center>
  );
}

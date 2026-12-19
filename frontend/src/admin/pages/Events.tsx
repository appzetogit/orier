import { useState } from 'react';
import { Link } from 'react-router';
import dayjs from 'dayjs';
import { ActionIcon, Alert, Anchor, Badge, Group, Image, SegmentedControl, SimpleGrid, Stack, Switch, Text, TextInput, Tooltip } from '@mantine/core';
import { DataTable } from 'mantine-datatable';
import { IconAlertTriangle, IconBell, IconCalendarEvent, IconMicrophone2, IconSearch, IconTrash } from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import type { NetworkEvent } from '../data/model.ts';
import { compact, confirmAction, displayName, Loading, PageHeader, since, StatCard, UserCell } from '../ui';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const time12 = (t: string) => dayjs(`2000-01-01T${t}`).format('hh:mm A');
/** Same label format as the app's event card ("Daily 04:00 PM"). */
const scheduleLabel = (e: NetworkEvent) =>
  e.cadence === 'daily' ? `Daily ${time12(e.time)}` : e.cadence === 'weekly' ? `Every ${DAYS[e.weekday ?? 0]} ${time12(e.time)}` : `${dayjs(e.date).format('D MMM')}, ${time12(e.time)}`;
const TYPE = { daily: ['Daily', 'blue'], weekly: ['Weekly', 'grape'], once: ['One time', 'gray'] } as const;

type Seg = 'all' | NetworkEvent['cadence'];

const setVisible = (e: NetworkEvent, active: boolean) =>
  act(api(`/admin/events/${e.id}`, { method: 'PATCH', body: { active } }), active ? 'Event shown in the app' : 'Event hidden from the app');
const remove = (e: NetworkEvent) =>
  confirmAction({
    title: 'Delete event?',
    body: `“${e.title}” stops for good and disappears from the app. Its ${e.rsvps} reminders are removed and the host can’t bring it back.`,
    label: 'Delete',
    danger: true,
    onConfirm: () => act(api(`/admin/events/${e.id}`, { method: 'DELETE' }), 'Event deleted'),
  });

/** Read-only overview: super users create events in the app; admins watch them and step in (hide or delete). */
export default function Events() {
  const { data: events, error } = useApi<NetworkEvent[]>('/admin/events', 30_000);
  const [seg, setSeg] = useState<Seg>('all');
  const [query, setQuery] = useState('');

  if (!events) return <Loading error={error} />;
  const q = query.trim().toLowerCase();
  const rows = events.filter(
    e => (seg === 'all' || e.cadence === seg) && (!q || e.title.toLowerCase().includes(q) || displayName(e.host).toLowerCase().includes(q)),
  );
  const count = (c: Seg) => (c === 'all' ? events.length : events.filter(e => e.cadence === c).length);
  const sum = (k: 'rsvps' | 'sessions' | 'totalJoins') => events.reduce((n, e) => n + e[k], 0);
  const live = events.filter(e => e.roomId).length;

  return (
    <>
      <PageHeader
        title="Networking events"
        subtitle="Super users schedule these in the app (Users → a member → Make super user). A daily event goes live as soon as it’s created. At each start time the host’s room opens by itself and everyone who tapped Remind me gets a push."
      />

      <SimpleGrid cols={{ base: 2, md: 4 }} mb="md">
        <StatCard label="Events" value={compact(events.length)} icon={<IconCalendarEvent size={20} />} hint={`${count('daily')} daily · ${count('weekly')} weekly`} />
        <StatCard label="Live now" value={live} icon={<IconMicrophone2 size={20} />} color={live ? 'red' : 'orier'} hint="Event rooms open right now" />
        <StatCard label="Reminders" value={compact(sum('rsvps'))} icon={<IconBell size={20} />} hint="Members who tapped Remind me" />
        <StatCard label="Sessions held" value={compact(sum('sessions'))} icon={<IconMicrophone2 size={20} />} hint={`${compact(sum('totalJoins'))} joins in total`} />
      </SimpleGrid>

      <Group mb="md" gap="xs" wrap="wrap">
        <SegmentedControl
          value={seg}
          onChange={v => setSeg(v as Seg)}
          data={(['all', 'daily', 'weekly', ...(count('once') ? ['once' as const] : [])] as Seg[]).map(v => ({
            value: v,
            label: `${v === 'all' ? 'All' : TYPE[v][0]} ${count(v)}`,
          }))}
        />
        <TextInput
          placeholder="Event title or host"
          leftSection={<IconSearch size={16} />}
          value={query}
          onChange={e => setQuery(e.currentTarget.value)}
          style={{ flex: 1, minWidth: 220 }}
        />
      </Group>

      <DataTable<NetworkEvent>
        withTableBorder
        borderRadius="lg"
        verticalSpacing="sm"
        minHeight={240}
        records={rows}
        noRecordsText={events.length ? 'No events match' : 'No events yet. They appear here when super users create them in the app.'}
        columns={[
          {
            accessor: 'title', title: 'Event', width: 320,
            render: e => (
              <Group gap="sm" wrap="nowrap" align="flex-start">
                <Image src={e.imageUrl || null} w={42} h={56} radius="sm" fit="cover" fallbackSrc="https://placehold.co/84x112/EEF4FF/2365F6?text=+" />
                <Stack gap={2} miw={0}>
                  <Group gap={6} wrap="nowrap">
                    <Text size="sm" fw={600} truncate>{e.title}</Text>
                    {e.roomId && (
                      <Anchor component={Link} to={`/admin/rooms/${e.roomId}`}><Badge color="red" size="sm">Live</Badge></Anchor>
                    )}
                  </Group>
                  <Text size="xs" c="dimmed" lineClamp={2}>{e.description}</Text>
                </Stack>
              </Group>
            ),
          },
          { accessor: 'cadence', title: 'Type', render: e => <Badge variant="light" color={TYPE[e.cadence][1]}>{TYPE[e.cadence][0]}</Badge> },
          {
            accessor: 'time', title: 'Schedule (IST)',
            render: e => (
              <Stack gap={0}>
                <Text size="sm" style={{ whiteSpace: 'nowrap' }}>{scheduleLabel(e)}</Text>
                <Text size="xs" c="dimmed">{e.deletedAt ? `Ended for good ${since(e.deletedAt)}` : e.nextAt ? `Next ${dayjs(e.nextAt).fromNow()}` : 'No upcoming date'}</Text>
              </Stack>
            ),
          },
          {
            accessor: 'host', title: 'Host', width: 230,
            render: e => (
              <Stack gap={4}>
                <UserCell user={e.host ?? undefined} />
                {!e.hostCanRun && !e.deletedAt && (
                  <Alert p={4} color="orange" icon={<IconAlertTriangle size={14} />}>
                    <Text size="xs">Not running: the host isn’t an active super user</Text>
                  </Alert>
                )}
              </Stack>
            ),
          },
          { accessor: 'rsvps', title: 'Reminders', textAlign: 'center', render: e => <span className="tnum">{compact(e.rsvps)}</span> },
          { accessor: 'sessions', title: 'Sessions', textAlign: 'center', render: e => <span className="tnum">{e.sessions}</span> },
          { accessor: 'totalJoins', title: 'Joins', textAlign: 'center', render: e => <span className="tnum">{compact(e.totalJoins)}</span> },
          { accessor: 'peakListeners', title: 'Peak', textAlign: 'center', render: e => <span className="tnum">{compact(e.peakListeners)}</span> },
          {
            accessor: 'lastSessionAt', title: 'Last session',
            render: e => <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{e.lastSessionAt ? since(e.lastSessionAt) : 'Not yet'}</Text>,
          },
          { accessor: 'createdAt', title: 'Created', render: e => <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{since(e.createdAt)}</Text> },
          {
            accessor: 'actions', title: 'In app', textAlign: 'center',
            render: e => (
              <Group gap={6} justify="center" wrap="nowrap">
                {e.deletedAt ? <Badge variant="light" color="gray" tt="none">Deleted by host</Badge> : <Tooltip label={e.active ? 'Shown in the app · click to hide' : 'Hidden · click to show'}>
                  <Switch size="sm" checked={e.active} onChange={x => setVisible(e, x.currentTarget.checked)} aria-label="Shown in the app" />
                </Tooltip>}
                <Tooltip label="Delete event">
                  <ActionIcon variant="subtle" color="red" onClick={() => remove(e)} aria-label="Delete event"><IconTrash size={16} /></ActionIcon>
                </Tooltip>
              </Group>
            ),
          },
        ]}
      />
    </>
  );
}

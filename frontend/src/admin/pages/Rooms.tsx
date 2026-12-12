import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import {
  ActionIcon, Avatar, Badge, Button, Card, Group, SegmentedControl, SimpleGrid, Stack, Tabs, Text, TextInput, Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { DataTable, type DataTableSortStatus } from 'mantine-datatable';
import { IconBrandWhatsapp, IconHeadphones, IconPlayerStop, IconSearch, IconStar, IconStarFilled } from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import type { AppConfig, Page, Room } from '../data/model.ts';
import { confirmAction, displayName, dur, Empty, Loading, ms, PageHeader, stamp, UserCell, useNow } from '../ui';

export function endRoomDialog(room: { id: string; title: string; listeners: number }, reason = 'Ended by moderator', then?: () => void) {
  confirmAction({
    title: 'End this room for everyone?',
    body: `“${room.title}” will close immediately and all ${room.listeners} people in it will be disconnected. The host is notified.`,
    label: 'End room',
    danger: true,
    onConfirm: () => act(api(`/admin/rooms/${room.id}/end`, { body: { reason } }), 'Room ended').then(ok => ok && then?.()),
  });
}

export const setFeatured = (id: string, featured: boolean) =>
  act(api(`/admin/rooms/${id}`, { method: 'PATCH', body: { featured } }), featured ? 'Featured on Home' : 'Removed from Home');

export const useInterests = () => useApi<AppConfig>('/config').data?.interests ?? [];

export function InterestBadge({ id, size = 'md' }: { id: string | null; size?: 'md' | 'lg' }) {
  const it = useInterests().find(i => i.id === id);
  if (!it) return null;
  return (
    <Badge variant="light" color="gray" size={size} tt="none" fw={500}
      leftSection={it.iconUrl ? <img src={it.iconUrl} alt="" width={14} height={14} /> : it.emoji}>
      {it.label}
    </Badge>
  );
}

function LiveCard({ room, now }: { room: Room; now: number }) {
  const stage = room.stage ?? [];
  return (
    <Card style={{ display: 'flex', flexDirection: 'column' }}>
      <Group justify="space-between" wrap="nowrap" mb="xs">
        <Group gap={6}>
          <Badge color="red" leftSection={<span className="live-dot" style={{ width: 6, height: 6, background: '#fff' }} />}>Live</Badge>
          <Text size="xs" c="dimmed" className="tnum">{dur(now - ms(room.startedAt))}</Text>
          {room.openReports > 0 && <Badge color="red" variant="light">{room.openReports} report{room.openReports > 1 ? 's' : ''}</Badge>}
        </Group>
        <Tooltip label={room.featured ? 'Featured on Home · click to unfeature' : 'Feature on Home'}>
          <ActionIcon variant="subtle" color="yellow" onClick={() => setFeatured(room.id, !room.featured)} aria-label="Toggle featured">
            {room.featured ? <IconStarFilled size={18} /> : <IconStar size={18} />}
          </ActionIcon>
        </Tooltip>
      </Group>
      <Text fw={700} lineClamp={2} mih={44}>{room.title}</Text>
      <Group gap={6} mt={6}>
        <InterestBadge id={room.interest} />
        {room.eventId && <Badge variant="light" tt="none">Event</Badge>}
        {room.whatsappLink && <Badge variant="light" color="green" leftSection={<IconBrandWhatsapp size={12} />} tt="none">Group</Badge>}
      </Group>
      <Group justify="space-between" align="flex-end" mt="md" wrap="nowrap">
        <div>
          <Group gap={6} c="dimmed"><IconHeadphones size={15} /><Text size="xs">In the room</Text></Group>
          <Text fz={26} fw={800} className="tnum" lh={1.1}>{room.listeners}</Text>
          <Text size="xs" c="dimmed">peak {room.peakListeners}</Text>
        </div>
        <Avatar.Group spacing="sm">
          {stage.slice(0, 6).map(sp => (
            <Tooltip key={sp.id} label={`${displayName(sp)}${sp.role === 'host' ? ' · host' : ''}`}>
              <Avatar src={sp.avatar} name={sp.name} color="initials" radius="xl" size="md" />
            </Tooltip>
          ))}
          {stage.length > 6 && <Avatar radius="xl">+{stage.length - 6}</Avatar>}
        </Avatar.Group>
      </Group>
      <Text size="xs" c="dimmed" mt="xs" truncate>Host · {displayName(room.host)} · {stage.length} on stage</Text>
      <Group grow style={{ marginTop: 'auto', paddingTop: 16 }}>
        <Button component={Link} to={`/admin/rooms/${room.id}`} variant="light">Monitor</Button>
        <Button variant="light" color="red" leftSection={<IconPlayerStop size={16} />} onClick={() => endRoomDialog(room)}>End</Button>
      </Group>
    </Card>
  );
}

const SORT: Record<string, string> = { startedAt: 'startedAt', endedAt: 'duration', peakListeners: 'peak' };

export default function Rooms() {
  const interests = useInterests();
  const navigate = useNavigate();
  const now = useNow(1000);
  const [tab, setTab] = useState<string | null>('live');
  const [query, setQuery] = useState('');
  const [q] = useDebouncedValue(query.trim(), 300);
  const [order, setOrder] = useState('listeners');
  const [sort, setSort] = useState<DataTableSortStatus<Room>>({ columnAccessor: 'startedAt', direction: 'desc' });
  const [page, setPage] = useState(1);
  useEffect(() => setPage(1), [q, sort]);

  const search = q ? `&q=${encodeURIComponent(q)}` : '';
  const live = useApi<Page<Room>>(`/admin/rooms?status=live${search}`, 5000);
  const ended = useApi<Page<Room>>(
    tab === 'history' ? `/admin/rooms?status=ended${search}&sort=${SORT[sort.columnAccessor as string]}&dir=${sort.direction}&page=${page}&perPage=25` : null,
  );
  const rooms = [...(live.data?.items ?? [])];
  if (order === 'new') rooms.sort((a, b) => ms(b.startedAt) - ms(a.startedAt));
  const listening = rooms.reduce((n, r) => n + r.listeners, 0);

  return (
    <>
      <PageHeader
        title="Rooms"
        subtitle={`${rooms.length} live · ${listening.toLocaleString('en-IN')} people in rooms right now`}
        actions={<TextInput placeholder="Search rooms" leftSection={<IconSearch size={16} />} value={query} onChange={e => setQuery(e.currentTarget.value)} w={260} />}
      />
      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="live" leftSection={<span className="live-dot" style={{ width: 7, height: 7 }} />}>Live now ({rooms.length})</Tabs.Tab>
          <Tabs.Tab value="history">History{ended.data ? ` (${ended.data.total})` : ''}</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="live">
          <Group justify="flex-end" mb="sm">
            <SegmentedControl size="xs" value={order} onChange={setOrder} data={[{ value: 'listeners', label: 'Most listeners' }, { value: 'new', label: 'Newest' }]} />
          </Group>
          {!live.data ? <Loading error={live.error} /> : rooms.length ? (
            <SimpleGrid cols={{ base: 1, sm: 2, lg: 3, xl: 4 }}>
              {rooms.map(r => <LiveCard key={r.id} room={r} now={now} />)}
            </SimpleGrid>
          ) : <Card><Empty>{q ? 'No live rooms match' : 'No rooms are live right now'}</Empty></Card>}
        </Tabs.Panel>
        <Tabs.Panel value="history">
          <DataTable<Room>
            withTableBorder
            borderRadius="lg"
            highlightOnHover
            verticalSpacing="sm"
            minHeight={240}
            fetching={!ended.data && !ended.error}
            records={ended.data?.items ?? []}
            totalRecords={ended.data?.total ?? 0}
            recordsPerPage={25}
            page={page}
            onPageChange={setPage}
            sortStatus={sort}
            onSortStatusChange={setSort}
            onRowClick={({ record }) => navigate(`/admin/rooms/${record.id}`)}
            noRecordsText={ended.error?.message ?? 'No ended rooms'}
            columns={[
              { accessor: 'title', render: r => <Stack gap={0}><Text size="sm" fw={600} lineClamp={1}>{r.title}</Text><Text size="xs" c="dimmed">{interests.find(i => i.id === r.interest)?.label ?? (r.eventId ? 'Networking event' : '')}</Text></Stack> },
              { accessor: 'host', title: 'Host', render: r => <UserCell user={r.host} /> },
              { accessor: 'startedAt', title: 'Started', sortable: true, render: r => stamp(r.startedAt) },
              { accessor: 'endedAt', title: 'Duration', sortable: true, render: r => <span className="tnum">{dur(ms(r.endedAt ?? r.startedAt) - ms(r.startedAt))}</span> },
              { accessor: 'peakListeners', title: 'Peak', sortable: true, textAlign: 'right', render: r => <span className="tnum">{r.peakListeners}</span> },
              {
                accessor: 'endedBy', title: 'Ended by',
                render: r => <Badge variant="light" color={r.endedBy === 'admin' ? 'red' : 'gray'}>{r.endedBy === 'admin' ? 'Admin' : r.endedBy === 'system' ? 'Auto (empty)' : 'Host'}</Badge>,
              },
            ]}
          />
        </Tabs.Panel>
      </Tabs>
    </>
  );
}

import { useState } from 'react';
import dayjs from 'dayjs';
import {
  ActionIcon, Alert, Badge, Button, Card, FileButton, Group, Image, Menu, Modal, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, TextInput, Textarea,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { TimePicker } from '@mantine/dates';
import { IconAlertTriangle, IconCalendarPlus, IconDots, IconPencil, IconTrash, IconUpload, IconUsers } from '@tabler/icons-react';
import { act, api, upload, useApi } from '../data/api.ts';
import type { Card as UserCard, NetworkEvent, Page, User } from '../data/model.ts';
import { confirmAction, displayName, Empty, Loading, PageHeader } from '../ui';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const time12 = (t: string) => dayjs(`2000-01-01T${t}`).format('hh:mmA');
/** Same label format as the app's event card ("Daily 04:00PM"). */
export const scheduleLabel = (e: NetworkEvent) =>
  e.cadence === 'daily' ? `Daily ${time12(e.time)}` : e.cadence === 'weekly' ? `Every ${DAYS[e.weekday ?? 0]} ${time12(e.time)}` : `${dayjs(e.date).format('D MMM')}, ${time12(e.time)}`;

const blank = (): NetworkEvent => ({
  id: '', title: '', description: '', imageUrl: '', cadence: 'daily', time: '16:00', weekday: 5, date: null, active: true, rsvps: 0, roomId: null, hostId: null, host: null,
});

/** What PUT/POST /admin/events accepts. */
const body = (e: NetworkEvent) => ({
  title: e.title.trim(), description: e.description.trim(), imageUrl: e.imageUrl, cadence: e.cadence, time: e.time,
  weekday: e.cadence === 'weekly' ? e.weekday ?? 5 : null, date: e.cadence === 'once' ? e.date : null, active: e.active, hostId: e.hostId,
});
const save = (e: NetworkEvent) =>
  act(e.id ? api(`/admin/events/${e.id}`, { method: 'PUT', body: body(e) }) : api('/admin/events', { body: body(e) }), e.id ? 'Event saved' : 'Event created');

/** Search onboarded members by name/phone. */
function HostPicker({ value, onChange }: { value: UserCard | null; onChange: (u: UserCard | null) => void }) {
  const [search, setSearch] = useState('');
  const [q] = useDebouncedValue(search.trim(), 300);
  const found = useApi<Page<User>>(q.length >= 2 ? `/admin/users?status=active&perPage=10&q=${encodeURIComponent(q)}` : null).data?.items ?? [];
  const options = [...(value ? [value] : []), ...found.filter(u => u.id !== value?.id)];
  return (
    <Select
      label="Host"
      description="The member whose room opens at the scheduled time"
      placeholder="Search members by name or phone"
      searchable
      clearable
      nothingFoundMessage={q.length >= 2 ? 'No active member found' : 'Type at least 2 letters'}
      filter={({ options: o }) => o}
      data={options.map(u => ({ value: u.id, label: displayName(u) }))}
      value={value?.id ?? null}
      searchValue={search}
      onSearchChange={setSearch}
      onChange={id => onChange(options.find(u => u.id === id) ?? null)}
    />
  );
}

function EventForm({ initial, onDone }: { initial: NetworkEvent; onDone: () => void }) {
  const [e, setE] = useState(initial);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<NetworkEvent>) => setE(x => ({ ...x, ...patch }));
  const valid = e.title.trim().length >= 3 && e.description.trim().length >= 10 && /^\d{2}:\d{2}$/.test(e.time);
  return (
    <Stack>
      <TextInput label="Title" required maxLength={60} value={e.title} onChange={x => set({ title: x.currentTarget.value })} />
      <Textarea label="Description" required autosize minRows={2} maxLength={120} description={`${e.description.length}/120 · at least 10`} value={e.description} onChange={x => set({ description: x.currentTarget.value })} />
      <Stack gap={6}>
        <Group gap="xs" align="baseline">
          <Text size="sm" fw={500}>Cover image</Text>
          <Text size="xs" c="dimmed">Recommended 600 × 800 px (3:4 portrait) · JPG or PNG, up to 5 MB</Text>
        </Group>
        {/* Same shape as the app's Home event card (112 × 152). */}
        {e.imageUrl && <Image src={e.imageUrl} w={112} h={152} radius="md" fit="cover" />}
        <Group gap="xs">
          <FileButton accept="image/png,image/jpeg,image/webp" onChange={async f => { if (!f) return; setBusy(true); const url = await upload(f, 'event'); setBusy(false); if (url) set({ imageUrl: url }); }}>
            {p => <Button size="xs" variant="default" loading={busy} leftSection={<IconUpload size={14} />} {...p}>{e.imageUrl ? 'Change image' : 'Upload image'}</Button>}
          </FileButton>
          {e.imageUrl && <Button size="xs" variant="subtle" color="red" onClick={() => set({ imageUrl: '' })}>Remove</Button>}
        </Group>
      </Stack>
      <HostPicker value={e.host} onChange={u => set({ host: u, hostId: u?.id ?? null })} />
      <SegmentedControl value={e.cadence} onChange={v => set({ cadence: v as NetworkEvent['cadence'] })}
        data={[{ value: 'daily', label: 'Daily' }, { value: 'weekly', label: 'Weekly' }, { value: 'once', label: 'One time' }]} />
      <Group grow>
        <TimePicker label="Time (IST)" withDropdown format="12h" value={e.time} onChange={v => set({ time: v.slice(0, 5) })} />
        {e.cadence === 'weekly' && <Select label="Day" allowDeselect={false} data={DAYS.map((d, i) => ({ value: String(i), label: d }))} value={String(e.weekday ?? 5)} onChange={v => set({ weekday: Number(v) })} />}
        {e.cadence === 'once' && <TextInput type="date" label="Date" required min={dayjs().format('YYYY-MM-DD')} value={e.date ?? ''} onChange={x => set({ date: x.currentTarget.value || null })} />}
      </Group>
      <Switch label="Visible in the app" checked={e.active} onChange={x => set({ active: x.currentTarget.checked })} />
      <Group justify="flex-end">
        <Button disabled={!valid || busy || (e.cadence === 'once' && !e.date)} onClick={async () => { setBusy(true); if (await save(e)) onDone(); setBusy(false); }}>
          {initial.id ? 'Save changes' : 'Create event'}
        </Button>
      </Group>
    </Stack>
  );
}

export default function Events() {
  const { data: events, error } = useApi<NetworkEvent[]>('/admin/events', 30_000);
  const [editing, setEditing] = useState<NetworkEvent | null>(null);

  return (
    <>
      <PageHeader
        title="Networking events"
        subtitle="Shown on the app’s Home under networking events. At the scheduled time the host’s room opens and RSVPs get a push."
        actions={<Button leftSection={<IconCalendarPlus size={16} />} onClick={() => setEditing(blank())}>New event</Button>}
      />
      {!events ? <Loading error={error} /> : events.length ? (
        <SimpleGrid cols={{ base: 1, sm: 2, lg: 3 }}>
          {events.map(e => (
            <Card key={e.id} p={0} style={{ opacity: e.active ? 1 : 0.6 }}>
              <Card.Section>
                <Image src={e.imageUrl || null} h={150} alt="" fallbackSrc="https://placehold.co/600x300/EEF4FF/2365F6?text=Orier+event" />
              </Card.Section>
              <Stack p="lg" gap={6}>
                <Group justify="space-between" wrap="nowrap">
                  <Group gap={6}>
                    <Badge variant="light">{scheduleLabel(e)}</Badge>
                    {e.roomId && <Badge color="red">Live</Badge>}
                  </Group>
                  <Menu position="bottom-end">
                    <Menu.Target><ActionIcon variant="subtle" color="gray" aria-label="Event actions"><IconDots size={18} /></ActionIcon></Menu.Target>
                    <Menu.Dropdown>
                      <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(e)}>Edit</Menu.Item>
                      <Menu.Item color="red" leftSection={<IconTrash size={16} />}
                        onClick={() => confirmAction({
                          title: 'Delete event?', body: `“${e.title}” disappears from the app for everyone.`, label: 'Delete', danger: true,
                          onConfirm: () => act(api(`/admin/events/${e.id}`, { method: 'DELETE' }), 'Event deleted'),
                        })}>
                        Delete
                      </Menu.Item>
                    </Menu.Dropdown>
                  </Menu>
                </Group>
                <Text fw={700} fz="lg">{e.title}</Text>
                <Text size="sm" c="dimmed" lineClamp={2}>{e.description}</Text>
                {e.host ? (
                  <Text size="xs" c="dimmed">Host · {displayName(e.host)}</Text>
                ) : (
                  <Alert p={6} color="orange" icon={<IconAlertTriangle size={14} />}><Text size="xs">No host: this event won’t start. Edit it to pick one.</Text></Alert>
                )}
                <Group justify="space-between" mt="sm">
                  <Group gap={6}><IconUsers size={16} /><Text size="sm" fw={600} className="tnum">{e.rsvps.toLocaleString('en-IN')}</Text><Text size="sm" c="dimmed">RSVPs</Text></Group>
                  <Switch size="sm" label={e.active ? 'Live in app' : 'Hidden'} checked={e.active} onChange={x => save({ ...e, active: x.currentTarget.checked })} />
                </Group>
              </Stack>
            </Card>
          ))}
        </SimpleGrid>
      ) : <Card><Empty>No events yet</Empty></Card>}

      <Modal opened={!!editing} onClose={() => setEditing(null)} title={<Text component="span" fw={700}>{editing?.id ? 'Edit event' : 'New event'}</Text>} size="lg">
        {editing && <EventForm initial={editing} onDone={() => setEditing(null)} />}
      </Modal>
    </>
  );
}

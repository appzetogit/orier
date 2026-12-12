import { useState } from 'react';
import { Alert, Button, Card, NumberInput, PasswordInput, RangeSlider, SimpleGrid, Stack, Switch, Tabs, Text, TextInput, Title } from '@mantine/core';
import { IconAlertTriangle, IconDeviceFloppy } from '@tabler/icons-react';
import { act, api, useApi, useSession } from '../data/api.ts';
import type { Settings as S } from '../data/model.ts';
import { Loading, PageHeader } from '../ui';

function Account() {
  const me = useSession(s => s.me);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const mismatch = !!confirm && next !== confirm;

  const submit = async () => {
    setBusy(true);
    if (await act(api('/admin/auth/password', { body: { current, next } }), 'Password updated')) {
      setCurrent(''); setNext(''); setConfirm('');
    }
    setBusy(false);
  };

  return (
    <Card>
      <Title order={4} mb="md">Admin account</Title>
      <SimpleGrid cols={{ base: 1, sm: 3 }} maw={900} mb="lg">
        <TextInput label="Name" value={me?.name ?? ''} readOnly />
        <TextInput label="Email" value={me?.email ?? ''} readOnly />
        <TextInput label="Role" value={me?.role ?? ''} readOnly />
      </SimpleGrid>
      <Text size="sm" fw={600} mb="xs">Change password</Text>
      <SimpleGrid cols={{ base: 1, sm: 3 }} maw={900}>
        <PasswordInput label="Current password" autoComplete="current-password" value={current} onChange={e => setCurrent(e.currentTarget.value)} />
        <PasswordInput label="New password" placeholder="At least 10 characters" autoComplete="new-password" value={next} onChange={e => setNext(e.currentTarget.value)} />
        <PasswordInput label="Confirm new password" autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.currentTarget.value)} error={mismatch && 'Passwords don’t match'} />
      </SimpleGrid>
      <Button mt="md" w="fit-content" loading={busy} disabled={!current || next.length < 10 || next !== confirm} onClick={submit}>Update password</Button>
    </Card>
  );
}

export default function Settings() {
  const { data, error } = useApi<S>('/admin/settings');
  if (!data) return <><PageHeader title="Settings" /><Account /><Loading error={error} /></>;
  return <AppSettings key={JSON.stringify(data)} saved={data} />;
}

function AppSettings({ saved }: { saved: S }) {
  const owner = useSession(s => s.me?.role === 'Owner');
  const [d, setD] = useState<S>(saved);
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<S>) => setD(x => ({ ...x, ...patch }));
  const changed = (Object.keys(d) as (keyof S)[]).filter(k => d[k] !== saved[k]);
  const saveBtn = (
    <Button leftSection={<IconDeviceFloppy size={16} />} loading={busy} disabled={!changed.length || !owner || !/^\d+\.\d+\.\d+$/.test(d.minAppVersion)}
      onClick={async () => {
        setBusy(true);
        await act(api('/admin/settings', { method: 'PATCH', body: Object.fromEntries(changed.map(k => [k, d[k]])) }), 'Settings saved');
        setBusy(false);
      }}>
      Save {changed.length ? `(${changed.length})` : ''}
    </Button>
  );

  return (
    <>
      <PageHeader title="Settings" subtitle={owner ? 'App-wide config. Saved changes reach the app within seconds.' : 'Only an Owner can change app settings.'} actions={saveBtn} />
      <Tabs defaultValue="general">
        <Tabs.List mb="md">
          <Tabs.Tab value="general">General</Tabs.Tab>
          <Tabs.Tab value="rooms">Rooms</Tabs.Tab>
          <Tabs.Tab value="moderation">Moderation</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="general">
          <Account />
          <Card mt="md">
            <Stack maw={560}>
              {d.maintenance && <Alert color="red" icon={<IconAlertTriangle />} title="Maintenance mode">Members see a maintenance screen and can’t join rooms.</Alert>}
              <Switch size="md" label="Maintenance mode" description="Blocks the app for every member" checked={d.maintenance} onChange={e => set({ maintenance: e.currentTarget.checked })} color="red" />
              <Switch size="md" label="New signups open" description="Off: new phone numbers can’t create an account" checked={d.signupsOpen} onChange={e => set({ signupsOpen: e.currentTarget.checked })} />
              <TextInput label="Minimum app version" description="Older apps are asked to update (format 1.2.3)" value={d.minAppVersion}
                error={!/^\d+\.\d+\.\d+$/.test(d.minAppVersion) && 'Use the format 1.2.3'} onChange={e => set({ minAppVersion: e.currentTarget.value.trim() })} />
            </Stack>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="rooms">
          <Card>
            <SimpleGrid cols={{ base: 1, md: 2 }} spacing="xl">
              <div>
                <Text size="sm" fw={500}>Room title length · {d.roomTitleMin}–{d.roomTitleMax} characters</Text>
                <Text size="xs" c="dimmed" mb="md">Validated in “Create a room”</Text>
                <RangeSlider min={5} max={120} minRange={5} value={[d.roomTitleMin, d.roomTitleMax]} onChange={([a, b]) => set({ roomTitleMin: a, roomTitleMax: b })} marks={[{ value: 15 }, { value: 60 }]} />
              </div>
              <div>
                <Text size="sm" fw={500}>Description length · {d.roomDescMin}–{d.roomDescMax} characters</Text>
                <Text size="xs" c="dimmed" mb="md">Validated in “Create a room”</Text>
                <RangeSlider min={0} max={300} minRange={10} value={[d.roomDescMin, d.roomDescMax]} onChange={([a, b]) => set({ roomDescMin: a, roomDescMax: b })} marks={[{ value: 20 }, { value: 120 }]} />
              </div>
              <NumberInput label="Max speakers on stage" min={2} max={50} value={d.maxSpeakers} onChange={v => set({ maxSpeakers: Number(v) || 2 })} />
              <NumberInput label="Auto-end empty rooms after (minutes)" min={1} max={120} value={d.autoEndEmptyMins} onChange={v => set({ autoEndEmptyMins: Number(v) || 1 })} />
            </SimpleGrid>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="moderation">
          <Card>
            <Stack maw={560}>
              <NumberInput label="Auto-suspend a host after this many open reports" description="0 disables auto-suspend" min={0} max={50} value={d.autoSuspendReports} onChange={v => set({ autoSuspendReports: Number(v) || 0 })} />
              <Switch size="md" label="Profanity filter in room chat" description="Masks flagged words before messages are delivered" checked={d.chatProfanityFilter} onChange={e => set({ chatProfanityFilter: e.currentTarget.checked })} />
            </Stack>
          </Card>
        </Tabs.Panel>

      </Tabs>
    </>
  );
}

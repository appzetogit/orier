import { useState } from 'react';
import { Badge, Button, Card, Group, NumberInput, Progress, Stack, Text, Title } from '@mantine/core';
import { IconDeviceFloppy } from '@tabler/icons-react';
import { Link } from 'react-router';
import { act, api, useApi, useSession } from '../data/api.ts';
import type { Page, Room, Settings } from '../data/model.ts';
import { Empty, Loading, PageHeader } from '../ui';

const MIN = 2, MAX = 100_000;

export default function Operations() {
  const { data, error } = useApi<Settings>('/admin/settings');
  if (!data) return <><PageHeader title="Operations" /><Loading error={error} /></>;
  return <Capacity key={data.maxRoomMembers} saved={data.maxRoomMembers} />;
}

function Capacity({ saved }: { saved: number }) {
  const owner = useSession(s => s.me?.role === 'Owner');
  const [limit, setLimit] = useState<number | string>(saved);
  const [busy, setBusy] = useState(false);
  const valid = Number.isInteger(limit) && (limit as number) >= MIN && (limit as number) <= MAX;
  const live = useApi<Page<Room>>('/admin/rooms?status=live', 5000).data;
  const rooms = [...(live?.items ?? [])].sort((a, b) => b.listeners - a.listeners);

  const save = async () => {
    setBusy(true);
    await act(api('/admin/settings', { method: 'PATCH', body: { maxRoomMembers: limit } }), 'Room limit saved');
    setBusy(false);
  };

  return (
    <>
      <PageHeader title="Operations" subtitle={owner ? 'Live capacity controls. New joins follow a change within about 10 seconds.' : 'Only an Owner can change these.'} />
      <Card maw={640}>
        <Stack>
          <NumberInput
            label="Max people per room"
            description="Everyone in the room counts, host included. When a room is full, new people see “This room is full” and can try again. Lowering it never removes anyone already inside, and the host can always get back in."
            min={MIN} max={MAX} step={10} allowDecimal={false} allowNegative={false} thousandSeparator=","
            value={limit} onChange={setLimit}
            error={!valid && `Enter a whole number from ${MIN} to ${MAX.toLocaleString()}`}
          />
          <Group>
            <Button leftSection={<IconDeviceFloppy size={16} />} loading={busy} disabled={!owner || !valid || limit === saved} onClick={save}>Save</Button>
            <Text size="sm" c="dimmed">Saved: {saved.toLocaleString()} people</Text>
          </Group>
        </Stack>
      </Card>

      <Card mt="md" maw={640}>
        <Title order={5} mb="sm">Live rooms against the limit</Title>
        {!live ? <Loading /> : !rooms.length ? <Empty>No live rooms right now</Empty> : (
          <Stack gap="sm">
            {rooms.map(r => (
              <div key={r.id}>
                <Group justify="space-between" mb={4} wrap="nowrap">
                  <Text size="sm" truncate component={Link} to={`/admin/rooms/${r.id}`}>{r.title}</Text>
                  <Group gap={6} wrap="nowrap">
                    {r.listeners >= saved && <Badge color="red" size="sm">Full</Badge>}
                    <Text size="sm" fw={600}>{r.listeners.toLocaleString()} / {saved.toLocaleString()}</Text>
                  </Group>
                </Group>
                <Progress value={Math.min(100, (r.listeners / saved) * 100)} color={r.listeners >= saved ? 'red' : r.listeners >= saved * 0.8 ? 'orange' : 'blue'} />
              </div>
            ))}
          </Stack>
        )}
      </Card>
    </>
  );
}

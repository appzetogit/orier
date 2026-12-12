import { useEffect, useState } from 'react';
import { Badge, Button, Card, Group, Select, Stack, Text, TextInput, Textarea, Title } from '@mantine/core';
import { DataTable } from 'mantine-datatable';
import { IconSend, IconUsers } from '@tabler/icons-react';
import { act, api, useApi, useSession } from '../data/api.ts';
import type { AppConfig, Audience, Broadcast, Page } from '../data/model.ts';
import { ago, confirmAction, PageHeader } from '../ui';

const audienceLabel = (a: Audience) => (a.kind === 'all' ? 'Everyone' : a.kind === 'user' ? 'One member' : a.value);
const STATUS_COLOR = { queued: 'gray', sending: 'yellow', sent: 'teal' } as const;

export default function Broadcasts() {
  const rev = useSession(s => s.rev);
  const support = useSession(s => s.me?.role === 'Support');
  const locations = useApi<AppConfig>('/config').data?.locations ?? [];
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [location, setLocation] = useState<string | null>(null);
  const [reach, setReach] = useState<number | null>(null);
  const [page, setPage] = useState(1);
  const sent = useApi<Page<Broadcast>>(`/admin/broadcasts?page=${page}&perPage=15`, 10_000);

  const audience: Audience = location ? { kind: 'location', value: location } : { kind: 'all' };
  const key = JSON.stringify(audience);
  useEffect(() => {
    let live = true;
    setReach(null);
    api<{ reach: number }>('/admin/broadcasts/reach', { body: { audience: JSON.parse(key) } }).then(r => live && setReach(r.reach), () => {});
    return () => { live = false; };
  }, [key, rev]);

  const valid = title.trim().length >= 4 && body.trim().length >= 4 && !!reach;
  const who = location ? `members in ${location}` : 'members';

  const send = () =>
    confirmAction({
      title: `Send to ${reach?.toLocaleString('en-IN')} ${who}?`,
      body: 'Push notifications can’t be recalled once delivered. Delivery runs in the background.',
      label: 'Send now',
      onConfirm: async () => {
        const ok = await act(
          api('/admin/broadcasts', { body: { kind: 'announcement', title: title.trim(), body: body.trim(), audience } }),
          `Queued for ${reach?.toLocaleString('en-IN')} ${who}`,
        );
        if (ok) { setTitle(''); setBody(''); }
      },
    });

  return (
    <>
      <PageHeader title="Push notifications" subtitle="Send a push notification (and an in-app announcement) to members’ phones." />
      <Card>
        <Title order={4} mb="md">Compose</Title>
        {support ? (
          <Text size="sm" c="dimmed">Your admin role can only message single members, from their profile page.</Text>
        ) : (
          <Stack>
            <TextInput label="Title" required maxLength={65} description={`${title.length}/65`} value={title} onChange={e => setTitle(e.currentTarget.value)} />
            <Textarea label="Message" required autosize minRows={3} maxLength={240} description={`${body.length}/240`} value={body} onChange={e => setBody(e.currentTarget.value)} />
            <Select label="Audience" placeholder="Everyone" data={locations} value={location} onChange={setLocation} clearable searchable w={260} />
            <Group justify="space-between" mt="xs">
              <Group gap={6}>
                <IconUsers size={18} />
                <Text fw={700} className="tnum">{reach === null ? '…' : reach.toLocaleString('en-IN')}</Text>
                <Text c="dimmed" size="sm">{who} will receive this</Text>
              </Group>
              <Button leftSection={<IconSend size={16} />} disabled={!valid} onClick={send}>Send</Button>
            </Group>
          </Stack>
        )}
      </Card>

      <Title order={4} mt="xl" mb="sm">Sent</Title>
      <DataTable<Broadcast>
        withTableBorder
        borderRadius="lg"
        verticalSpacing="sm"
        minHeight={200}
        fetching={!sent.data && !sent.error}
        records={sent.data?.items ?? []}
        totalRecords={sent.data?.total ?? 0}
        recordsPerPage={15}
        page={page}
        onPageChange={setPage}
        noRecordsText={sent.error?.message ?? 'Nothing sent yet'}
        columns={[
          { accessor: 'title', render: b => <Stack gap={0}><Text size="sm" fw={600} lineClamp={1}>{b.title}</Text><Text size="xs" c="dimmed" lineClamp={1}>{b.body}</Text></Stack> },
          { accessor: 'audience', title: 'Sent to', render: b => <Text size="sm">{audienceLabel(b.audience)}</Text> },
          { accessor: 'reach', textAlign: 'right', render: b => <span className="tnum">{b.reach.toLocaleString('en-IN')}</span> },
          { accessor: 'status', render: b => <Badge variant="light" color={STATUS_COLOR[b.status]}>{b.status}</Badge> },
          { accessor: 'createdAt', title: 'Sent', render: b => <Text size="sm" c="dimmed">{ago(b.createdAt)} · {b.sentBy}</Text> },
        ]}
      />
    </>
  );
}

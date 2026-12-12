import { useState } from 'react';
import { ActionIcon, Avatar, Badge, Button, Card, FileButton, Group, Stack, Table, Text, TextInput, Title } from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconDeviceFloppy, IconPhoto, IconPlus, IconTrash } from '@tabler/icons-react';
import { act, api, upload, useApi } from '../data/api.ts';
import type { TaxItem } from '../data/model.ts';
import { Loading, PageHeader } from '../ui';

type Kind = 'interest' | 'location';
const clean = (list: TaxItem[]) => list.map(({ id, label, emoji, iconUrl }) => ({ id, label: label.trim(), emoji: emoji || null, iconUrl }));

function IconPick({ icon, onChange }: { icon: string | null; onChange: (url: string) => void }) {
  const [busy, setBusy] = useState(false);
  return (
    <FileButton accept="image/png,image/jpeg,image/webp" onChange={async f => { if (!f) return; setBusy(true); const url = await upload(f, 'interest'); setBusy(false); if (url) onChange(url); }}>
      {props => (
        <Group gap="xs" wrap="nowrap">
          <Avatar src={icon} radius="md" size={40} color="gray"><IconPhoto size={18} /></Avatar>
          <Button {...props} size="xs" variant="default" loading={busy}>{icon ? 'Change' : 'Upload'}</Button>
        </Group>
      )}
    </FileButton>
  );
}

function Editor({ kind, saved }: { kind: Kind; saved: TaxItem[] }) {
  const [draft, setDraft] = useState(saved);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(clean(draft)) !== JSON.stringify(clean(saved));
  const valid = draft.every(i => i.label.trim());
  const interest = kind === 'interest';
  const edit = (i: number, patch: Partial<TaxItem>) => setDraft(d => d.map((x, k) => (k === i ? { ...x, ...patch } : x)));
  const move = (i: number, by: number) => setDraft(d => { const n = [...d]; [n[i], n[i + by]] = [n[i + by], n[i]]; return n; });
  const publish = async () => {
    setBusy(true);
    await act(api(`/admin/taxonomy/${kind}`, { method: 'PUT', body: clean(draft) }), `${interest ? 'Interests' : 'Locations'} published`);
    setBusy(false);
  };

  return (
    <Card>
      <Group justify="space-between" mb="md">
        <div>
          <Title order={4}>{interest ? 'Interests' : 'Locations'}</Title>
          <Text size="sm" c="dimmed">
            {interest ? 'Home → “Explore by interests” and room topics. Icon optional; the emoji shows until one is uploaded.' : 'Profile location picker, Explore filter and push targeting.'} Order = order in the app.
          </Text>
        </div>
        <Group gap="xs">
          <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => setDraft(d => [...d, { label: '', emoji: null, iconUrl: null }])}>Add</Button>
          <Button leftSection={<IconDeviceFloppy size={16} />} disabled={!dirty || !valid} loading={busy} onClick={publish}>Publish</Button>
        </Group>
      </Group>
      <Table.ScrollContainer minWidth={interest ? 720 : 420}>
        <Table verticalSpacing="xs">
          <Table.Thead>
            <Table.Tr>
              {interest && <><Table.Th w={150}>Icon</Table.Th><Table.Th w={90}>Emoji</Table.Th></>}
              <Table.Th>Label</Table.Th>
              <Table.Th w={120} />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {draft.map((it, i) => (
              <Table.Tr key={it.id ?? `new-${i}`}>
                {interest && (
                  <>
                    <Table.Td><IconPick icon={it.iconUrl} onChange={iconUrl => edit(i, { iconUrl })} /></Table.Td>
                    <Table.Td><TextInput value={it.emoji ?? ''} onChange={e => edit(i, { emoji: e.currentTarget.value })} maxLength={8} aria-label="Emoji" w={64} /></Table.Td>
                  </>
                )}
                <Table.Td>
                  <Group gap="xs" wrap="nowrap">
                    <TextInput style={{ flex: 1 }} value={it.label} onChange={e => edit(i, { label: e.currentTarget.value })} maxLength={40} aria-label="Label" error={!it.label.trim()} />
                    {!it.id && <Badge variant="light">New</Badge>}
                  </Group>
                </Table.Td>
                <Table.Td>
                  <Group gap={4} wrap="nowrap">
                    <ActionIcon variant="subtle" color="gray" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><IconArrowUp size={16} /></ActionIcon>
                    <ActionIcon variant="subtle" color="gray" disabled={i === draft.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><IconArrowDown size={16} /></ActionIcon>
                    <ActionIcon variant="subtle" color="red" onClick={() => setDraft(d => d.filter((_, k) => k !== i))} aria-label="Remove"><IconTrash size={16} /></ActionIcon>
                  </Group>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
      {dirty && <Text size="xs" c="orange" mt="sm">Unpublished changes</Text>}
    </Card>
  );
}

export default function Taxonomy() {
  const { data, error } = useApi<{ interests: TaxItem[]; locations: TaxItem[] }>('/admin/taxonomy');
  return (
    <>
      <PageHeader title="Interests & locations" subtitle="Catalogs the app loads at start-up. Published changes reach the app within seconds." />
      {!data ? <Loading error={error} /> : (
        <Stack>
          {/* Re-mount after a publish so the draft starts from the saved list (with server ids for new rows). */}
          <Editor key={`i${JSON.stringify(data.interests)}`} kind="interest" saved={data.interests} />
          <Editor key={`l${JSON.stringify(data.locations)}`} kind="location" saved={data.locations} />
        </Stack>
      )}
    </>
  );
}

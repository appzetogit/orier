import { useState } from 'react';
import {
  ActionIcon, Badge, Button, Card, Divider, Grid, Group, Modal, ScrollArea, SegmentedControl, Stack, Text, TextInput, Textarea, Title,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconPlus, IconTrash, IconUpload } from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import type { LegalDoc, LegalSection, LegalState } from '../data/model.ts';
import { Loading, PageHeader, stamp } from '../ui';

type Doc = 'terms' | 'privacy';

/** The published document without the server-added version fields. */
const docOf = ({ version: _v, publishedAt: _p, history: _h, ...d }: LegalState): LegalDoc => d;

function Editor({ doc, saved }: { doc: Doc; saved: LegalState }) {
  const [d, setD] = useState<LegalDoc>(() => docOf(saved));
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(docOf(saved));
  const valid = d.title.trim().length >= 3 && d.sections.length > 0;
  const setSection = (i: number, patch: Partial<LegalSection>) =>
    setD(x => ({ ...x, sections: x.sections.map((s, k) => (k === i ? { ...s, ...patch } : s)) }));
  const move = (i: number, by: number) => setD(x => { const s = [...x.sections]; [s[i], s[i + by]] = [s[i + by], s[i]]; return { ...x, sections: s }; });
  const text = [d.title, d.intro, ...(d.plainLanguage ?? []), ...d.sections.flatMap(s => [s.title, ...s.paragraphs])].join(' ');
  const placeholders = [...new Set(text.match(/\[[^\][]{3,60}\]/g) ?? [])];

  return (
    <Grid gap="md">
      <Grid.Col span={{ base: 12, lg: 7 }}>
        <Card>
          <Group justify="space-between" mb="md">
            <Group gap="xs">
              <Title order={4}>Edit</Title>
              <Badge variant="light">Live v{saved.version}</Badge>
              {dirty && <Badge color="orange" variant="light">Unpublished changes</Badge>}
            </Group>
            <Button leftSection={<IconUpload size={16} />} disabled={!dirty || !valid} onClick={() => setConfirm(true)}>Publish v{saved.version + 1}</Button>
          </Group>
          <Stack>
            <Group grow>
              <TextInput label="Title" value={d.title} onChange={e => setD({ ...d, title: e.currentTarget.value })} />
              <TextInput label="Effective date" description="Set to the publish date automatically" value={d.effectiveDate} readOnly />
            </Group>
            <Textarea label="Intro" autosize minRows={2} value={d.intro} onChange={e => setD({ ...d, intro: e.currentTarget.value })} />
            <Textarea label="In plain language" description="One point per line" autosize minRows={3} maxRows={10}
              value={(d.plainLanguage ?? []).join('\n')} onChange={e => setD({ ...d, plainLanguage: e.currentTarget.value.split('\n') })} />
            {placeholders.length > 0 && (
              <Text size="xs" c="orange">{placeholders.length} bracketed placeholders still need legal sign-off, e.g. {placeholders.slice(0, 3).join(', ')}</Text>
            )}
            <Divider label={`Sections (${d.sections.length})`} labelPosition="left" />
            {d.sections.map((s, i) => (
              <Card key={i} withBorder p="sm" radius="md">
                <Group gap="xs" wrap="nowrap" mb="xs">
                  <Text c="dimmed" size="sm" fw={700} w={22}>{i + 1}</Text>
                  <TextInput style={{ flex: 1 }} value={s.title} onChange={e => setSection(i, { title: e.currentTarget.value })} aria-label="Section title" fw={600} />
                  <ActionIcon variant="subtle" color="gray" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><IconArrowUp size={16} /></ActionIcon>
                  <ActionIcon variant="subtle" color="gray" disabled={i === d.sections.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><IconArrowDown size={16} /></ActionIcon>
                  <ActionIcon variant="subtle" color="red" onClick={() => setD(x => ({ ...x, sections: x.sections.filter((_, k) => k !== i) }))} aria-label="Delete section"><IconTrash size={16} /></ActionIcon>
                </Group>
                <Textarea autosize minRows={3} maxRows={14} description="Blank line = new paragraph"
                  value={s.paragraphs.join('\n\n')} onChange={e => setSection(i, { paragraphs: e.currentTarget.value.split(/\n\s*\n/) })} aria-label="Section text" />
              </Card>
            ))}
            <Button variant="default" leftSection={<IconPlus size={16} />} onClick={() => setD(x => ({ ...x, sections: [...x.sections, { title: 'New section', paragraphs: [''] }] }))}>Add section</Button>
          </Stack>
        </Card>
      </Grid.Col>
      <Grid.Col span={{ base: 12, lg: 5 }}>
        <Stack style={{ position: 'sticky', top: 76 }}>
          <Card p={0}>
            <Text size="xs" c="dimmed" fw={700} tt="uppercase" p="md" pb={0}>Preview · live v{saved.version} published {stamp(saved.publishedAt)}</Text>
            <ScrollArea h={520} p="md">
              <Title order={3}>{d.title}</Title>
              <Text size="sm" c="dimmed" mt={4}>{d.intro}</Text>
              <Text size="xs" c="dimmed" mt="xs">Effective {dirty ? new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : d.effectiveDate}</Text>
              {!!d.plainLanguage?.some(p => p.trim()) && (
                <Card withBorder mt="md" p="sm" radius="md">
                  <Text size="sm" fw={700}>In plain language</Text>
                  {d.plainLanguage.filter(p => p.trim()).map((p, k) => <Text key={k} size="sm" mt={4}>• {p}</Text>)}
                </Card>
              )}
              {d.sections.map((s, i) => (
                <div key={i}>
                  <Title order={5} mt="lg" mb={4}>{i + 1}. {s.title}</Title>
                  {s.paragraphs.filter(p => p.trim()).map((p, k) => <Text key={k} size="sm" mb="xs">{p}</Text>)}
                </div>
              ))}
            </ScrollArea>
          </Card>
        </Stack>
      </Grid.Col>

      <Modal opened={confirm} onClose={() => setConfirm(false)} title={<Text component="span" fw={700}>Publish {d.title} v{saved.version + 1}</Text>}>
        <Stack>
          <Textarea label="What changed?" required autosize minRows={2} value={note} onChange={e => setNote(e.currentTarget.value)} />
          <Text size="xs" c="dimmed">New members accept this version during sign-up. The app and website show it right away.</Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirm(false)}>Cancel</Button>
            <Button disabled={note.trim().length < 3} loading={busy} onClick={async () => {
              setBusy(true);
              const data = {
                ...d,
                plainLanguage: d.plainLanguage?.map(p => p.trim()).filter(Boolean),
                sections: d.sections.map(s => ({ ...s, paragraphs: s.paragraphs.filter(p => p.trim()) })),
              };
              if (await act(api(`/admin/legal/${doc}/publish`, { body: { note: note.trim(), data } }), `${d.title} v${saved.version + 1} published`)) { setConfirm(false); setNote(''); }
              setBusy(false);
            }}>Publish</Button>
          </Group>
        </Stack>
      </Modal>
    </Grid>
  );
}

function DocEditor({ doc }: { doc: Doc }) {
  const { data, error } = useApi<LegalState>(`/admin/legal/${doc}`);
  // Re-mount on a new version so the draft starts from what was just published.
  return data ? <Editor key={data.version} doc={doc} saved={data} /> : <Loading error={error} />;
}

export default function Legal() {
  const [doc, setDoc] = useState<Doc>('terms');
  return (
    <>
      <PageHeader
        title="Terms & privacy"
        subtitle="Served to the app’s Legal screen and the website. Publishing creates a new version members consent to."
        actions={<SegmentedControl value={doc} onChange={v => setDoc(v as Doc)} data={[{ value: 'terms', label: 'Terms & Conditions' }, { value: 'privacy', label: 'Privacy Policy' }]} />}
      />
      <DocEditor key={doc} doc={doc} />
    </>
  );
}

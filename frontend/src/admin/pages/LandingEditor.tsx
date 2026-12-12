import { useState, type ReactNode } from 'react';
import { Navigate, useParams } from 'react-router';
import {
  ActionIcon, Anchor, Avatar, Button, Card, FileButton, Group, NumberInput, SimpleGrid, Stack, Switch, Text, TextInput, Textarea, Tooltip,
} from '@mantine/core';
import { IconArrowDown, IconArrowUp, IconDeviceFloppy, IconExternalLink, IconPlus, IconRestore, IconTrash, IconUpload } from '@tabler/icons-react';
import { act, api, upload, useApi } from '../data/api.ts';
import { LANDING_SECTIONS, LANDING_SHAPE, withDefaults, type LandingContent, type LandingSection } from '../../shared/landingContent.ts';
import { Loading, PageHeader } from '../ui';

type Item = string | Record<string, string | number | boolean>;
type Val = string | number | boolean | Item[];
type Obj = Record<string, Val>;

const LABELS: Record<string, string> = {
  nav: 'Menu label', kicker: 'Small heading', title: 'Heading', text: 'Description', eyebrow: 'Top badge',
  line1: 'Heading line 1', line2: 'Heading line 2 (gradient)', lead: 'Description', fine: 'Small print',
  tagline: 'Tagline', email: 'Support email', appStoreUrl: 'App Store link', playStoreUrl: 'Google Play link',
  phoneImage: 'Phone image', connectImage: 'Connect card · photo', connectName: 'Connect card · name', connectRole: 'Connect card · subtitle',
  topicEmoji: 'Topic card · emoji', topicTitle: 'Topic card · title', topicText: 'Topic card · subtitle', whatsappText: 'WhatsApp card · text',
  roomTitle: 'Room title', roomTopic: 'Room topic', listening: 'Listening count', speakers: 'Speakers on stage',
  images: 'Listener photos', chat: 'Chat messages', chips: 'Topics', steps: 'Steps', points: 'Points', cards: 'Cards',
  reasons: 'Report reasons (shown on the first card)', items: 'Questions', sheetTitle: 'Create-room mockup · title',
  sheetText: 'Create-room mockup · description', image: 'Photo', name: 'Name', label: 'Label', emoji: 'Emoji',
  question: 'Question', answer: 'Answer', host: 'Host (crown)', speaking: 'Speaking', muted: 'Muted', hand: 'Hand raised',
};
const LONG = new Set(['text', 'lead', 'answer', 'sheetText']);
const OPTIONAL = new Set(['phoneImage']);
const BIG = new Set(['phoneImage']);
const label = (k: string) => LABELS[k] ?? k;
const isImage = (k: string) => k === 'image' || k === 'images' || k.endsWith('Image');
const wide = (k: string) => (LONG.has(k) || isImage(k) ? { gridColumn: '1 / -1' } : undefined);

function ImageField({ label: l, value, onChange, big, optional }: { label?: string; value: string; onChange: (v: string) => void; big?: boolean; optional?: boolean }) {
  const [busy, setBusy] = useState(false);
  return (
    <Group align="flex-end" wrap="nowrap" gap="xs">
      <Avatar src={value || null} size={big ? 64 : 42} radius={big ? 'md' : 'xl'} />
      <TextInput style={{ flex: 1 }} label={l} placeholder="https://… or upload" error={!value && !optional && 'Required'}
        value={value}
        onChange={e => onChange(e.currentTarget.value)} />
      <FileButton accept="image/png,image/jpeg,image/webp" onChange={async f => { if (!f) return; setBusy(true); const url = await upload(f, 'landing'); setBusy(false); if (url) onChange(url); }}>
        {props => <Tooltip label="Upload image (up to 5 MB)"><ActionIcon {...props} variant="light" size={36} loading={busy} aria-label="Upload image"><IconUpload size={16} /></ActionIcon></Tooltip>}
      </FileButton>
    </Group>
  );
}

function Field({ k, value, onChange, sample }: { k: string; value: Val; onChange: (v: Val) => void; sample?: Item }) {
  if (typeof value === 'boolean') return <Switch label={label(k)} checked={value} onChange={e => onChange(e.currentTarget.checked)} />;
  if (typeof value === 'number') return <NumberInput label={label(k)} value={value} min={0} onChange={v => onChange(Number(v) || 0)} />;
  if (typeof value === 'string') {
    if (isImage(k)) return <ImageField label={label(k)} value={value} onChange={onChange} big={BIG.has(k)} optional={OPTIONAL.has(k)} />;
    const common = { label: label(k), value, error: !value.trim() && 'Required', onChange: (e: { currentTarget: { value: string } }) => onChange(e.currentTarget.value) };
    return LONG.has(k) ? <Textarea autosize minRows={2} {...common} /> : <TextInput {...common} />;
  }
  return <ListField k={k} list={value} onChange={onChange} sample={sample} />;
}

function ListField({ k, list, onChange, sample }: { k: string; list: Item[]; onChange: (v: Item[]) => void; sample?: Item }) {
  const proto = list[0] ?? sample ?? '';
  const blank: Item = typeof proto === 'string'
    ? ''
    : Object.fromEntries(Object.entries(proto).map(([f, v]) => [f, typeof v === 'boolean' ? false : typeof v === 'number' ? 0 : '']));
  const put = (i: number, v: Item) => onChange(list.map((x, j) => (j === i ? v : x)));
  const move = (i: number, by: number) => { const n = [...list]; [n[i], n[i + by]] = [n[i + by], n[i]]; onChange(n); };
  const controls = (i: number): ReactNode => (
    <Group gap={4} wrap="nowrap">
      <ActionIcon variant="subtle" color="gray" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up"><IconArrowUp size={16} /></ActionIcon>
      <ActionIcon variant="subtle" color="gray" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Move down"><IconArrowDown size={16} /></ActionIcon>
      <ActionIcon variant="subtle" color="red" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Remove"><IconTrash size={16} /></ActionIcon>
    </Group>
  );

  return (
    <Stack gap="xs">
      <Text fw={700}>{label(k)} <Text span c="dimmed" size="sm">({list.length})</Text></Text>
      {list.map((item, i) =>
        typeof item === 'string' ? (
          <Group key={i} wrap="nowrap" gap="xs" align="flex-end">
            <div style={{ flex: 1 }}>
              {isImage(k)
                ? <ImageField value={item} onChange={v => put(i, v)} />
                : <TextInput value={item} error={!item.trim() && 'Required'} onChange={e => put(i, e.currentTarget.value)} />}
            </div>
            {controls(i)}
          </Group>
        ) : (
          <Card key={i} withBorder padding="sm">
            <Group justify="space-between" mb="xs">
              <Text size="xs" fw={700} c="dimmed">#{i + 1}</Text>
              {controls(i)}
            </Group>
            <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
              {Object.entries(item).map(([f, v]) => (
                <div key={f} style={wide(f)}>
                  <Field k={f} value={v} onChange={nv => put(i, { ...item, [f]: nv as string | number | boolean })} />
                </div>
              ))}
            </SimpleGrid>
          </Card>
        ),
      )}
      <Button variant="light" size="xs" w="fit-content" leftSection={<IconPlus size={14} />} onClick={() => onChange([...list, blank])}>Add</Button>
    </Stack>
  );
}

const hasEmpty = (v: unknown, k = ''): boolean =>
  OPTIONAL.has(k) ? false : typeof v === 'string' ? !v.trim() : Array.isArray(v) ? v.some(x => hasEmpty(x)) : typeof v === 'object' && v ? Object.entries(v).some(([kk, x]) => hasEmpty(x, kk)) : false;

function Editor({ section, saved }: { section: LandingSection; saved: Obj }) {
  const shape = LANDING_SHAPE[section] as unknown as Obj;
  const [d, setD] = useState(saved);
  const [busy, setBusy] = useState(false);
  const meta = LANDING_SECTIONS.find(s => s.key === section)!;
  const dirty = JSON.stringify(d) !== JSON.stringify(saved);
  const empty = hasEmpty(d);
  const scalars = Object.entries(d).filter(([, v]) => !Array.isArray(v));
  const lists = Object.entries(d).filter(([, v]) => Array.isArray(v));
  const set = (k: string) => (v: Val) => setD(x => ({ ...x, [k]: v }));

  const submit = async () => {
    setBusy(true);
    await act(api(`/admin/landing/${section}`, { method: 'PUT', body: d }), `${meta.label} updated on the landing page`);
    setBusy(false);
  };
  const saveBtn = <Button leftSection={<IconDeviceFloppy size={16} />} loading={busy} disabled={!dirty || empty} onClick={submit}>Save</Button>;

  return (
    <>
      <PageHeader
        title={`Landing page · ${meta.label}`}
        subtitle={<>Everything here shows on the <Anchor href={`/${meta.anchor}`} target="_blank" size="sm">landing page <IconExternalLink size={12} /></Anchor>. Empty fields can’t be saved.</>}
        actions={<>
          <Button variant="default" leftSection={<IconRestore size={16} />} disabled={!dirty} onClick={() => setD(saved)}>Discard changes</Button>
          {saveBtn}
        </>}
      />
      <Stack maw={900}>
        {scalars.length > 0 && (
          <Card>
            <SimpleGrid cols={{ base: 1, sm: 2 }}>
              {scalars.map(([k, v]) => <div key={k} style={wide(k)}><Field k={k} value={v} onChange={set(k)} /></div>)}
            </SimpleGrid>
          </Card>
        )}
        {lists.map(([k, v]) => (
          <Card key={k}>
            <Field k={k} value={v} onChange={set(k)} sample={(shape[k] as Item[])[0]} />
          </Card>
        ))}
        <Group justify="flex-end">{saveBtn}</Group>
      </Stack>
    </>
  );
}

export default function LandingEditor() {
  const { section } = useParams();
  const { data, error } = useApi<Partial<LandingContent>>('/admin/landing');
  if (!LANDING_SECTIONS.some(s => s.key === section)) return <Navigate to="/admin/landing/hero" replace />;
  if (!data) return <Loading error={error} />;
  const saved = withDefaults(data)[section as LandingSection] as unknown as Obj;
  // Re-mount after a save (or section switch) so the draft starts from what the server has.
  return <Editor key={section + JSON.stringify(saved)} section={section as LandingSection} saved={saved} />;
}

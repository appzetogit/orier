import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import {
  ActionIcon, Avatar, Badge, Button, Card, Group, Modal, SegmentedControl, Select, SimpleGrid, Stack, Switch, Text, Textarea, TextInput, Tooltip,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { DataTable, type DataTableSortStatus } from 'mantine-datatable';
import { IconBan, IconCrown, IconDownload, IconPencil, IconSearch, IconTrash, IconUserCheck, IconX } from '@tabler/icons-react';
import { API } from '../../shared/api.ts';
import { act, api, useApi, useSession } from '../data/api.ts';
import { EXPERIENCE, type AppConfig, type Page, type User, type UserDetail } from '../data/model.ts';
import { compact, confirmAction, displayName, openSanction, PageHeader, since, StatusBadge, UserCell } from '../ui';

type Seg = 'all' | 'active' | 'suspended' | 'banned' | 'online';
const SORT: Record<string, string> = { name: 'name', joinedAt: 'joined', lastActiveAt: 'lastActive' };

export const reinstate = (u: { id: string; name: string }) =>
  confirmAction({
    title: `Reinstate ${displayName(u)}?`,
    body: 'They will be able to sign in and use Orier again.',
    label: 'Reinstate',
    onConfirm: () => act(api('/admin/users/actions', { body: { ids: [u.id], action: 'reinstate' } }), 'Account reinstated'),
  });
export const ban = (u: { id: string; name: string }, then?: () => void) =>
  openSanction('ban', displayName(u), (_, reason) =>
    act(api('/admin/users/actions', { body: { ids: [u.id], action: 'ban', reason } }), 'Account banned').then(ok => ok && then?.()),
  );
export const deleteUser = (u: { id: string; name: string }, then?: () => void) =>
  confirmAction({
    title: `Delete ${displayName(u)}?`,
    body: 'This permanently removes the profile, photos and connections. Rooms they hosted stay in history. This can’t be undone.',
    label: 'Delete account',
    danger: true,
    onConfirm: () => act(api(`/admin/users/${u.id}`, { method: 'DELETE' }), 'Account deleted').then(ok => ok && then?.()),
  });

export default function Users() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const isOwner = useSession(s => s.me?.role === 'Owner');
  const locations = useApi<AppConfig>('/config').data?.locations ?? [];
  const counts = useApi<Record<Seg, number>>('/admin/users/counts', 30_000).data;

  const [query, setQuery] = useState('');
  const [q] = useDebouncedValue(query.trim(), 300);
  const [seg, setSeg] = useState<Seg>((params.get('status') as Seg) ?? 'all');
  const [location, setLocation] = useState<string | null>(null);
  const [experience, setExperience] = useState<string | null>(null);
  const [gender, setGender] = useState<string | null>(null);
  const [sort, setSort] = useState<DataTableSortStatus<User>>({ columnAccessor: 'joinedAt', direction: 'desc' });
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(25);
  const [editing, setEditing] = useState<string | null>(null);

  const filters = new URLSearchParams({ status: seg, sort: SORT[sort.columnAccessor as string] ?? 'joined', dir: sort.direction });
  if (q) filters.set('q', q);
  if (location) filters.set('location', location);
  if (experience) filters.set('experience', experience);
  if (gender) filters.set('gender', gender);
  const list = useApi<Page<User>>(`/admin/users?${filters}&page=${page}&perPage=${perPage}`, 30_000);

  useEffect(() => setPage(1), [q, seg, location, experience, gender, sort, perPage]);
  const filtersOn = !!(location || experience || gender || q);

  return (
    <>
      <PageHeader
        title="Users"
        subtitle={counts ? `${compact(counts.all)} onboarded members · ${counts.online} online now` : 'Onboarded members'}
        actions={
          isOwner && (
            <Button component="a" href={`${API}/admin/users/export?${filters}`} variant="default" leftSection={<IconDownload size={16} />}>
              Export CSV
            </Button>
          )
        }
      />

      <Card p="md" mb="md">
        <Group gap="xs" wrap="wrap">
          <SegmentedControl
            value={seg}
            onChange={v => setSeg(v as Seg)}
            data={(['all', 'active', 'online', 'suspended', 'banned'] as Seg[]).map(v => ({
              value: v,
              label: `${v[0].toUpperCase()}${v.slice(1)}${counts ? ` ${compact(counts[v])}` : ''}`,
            }))}
          />
          <Select placeholder="Location" data={locations} value={location} onChange={setLocation} clearable searchable w={140} />
          <Select placeholder="Experience" data={Object.entries(EXPERIENCE).map(([value, label]) => ({ value, label }))} value={experience} onChange={setExperience} clearable w={130} />
          <Select placeholder="Gender" data={['Male', 'Female']} value={gender} onChange={setGender} clearable w={110} />
          {filtersOn && (
            <Button variant="subtle" leftSection={<IconX size={14} />} onClick={() => {
              setQuery(''); setLocation(null); setExperience(null); setGender(null);
            }}>
              Clear
            </Button>
          )}
          <TextInput
            placeholder="Name, company, role or phone"
            leftSection={<IconSearch size={16} />}
            value={query}
            onChange={e => setQuery(e.currentTarget.value)}
            style={{ flex: 1, minWidth: 220 }}
          />
        </Group>
      </Card>

      <DataTable<User>
        withTableBorder
        borderRadius="lg"
        highlightOnHover
        verticalSpacing="sm"
        minHeight={300}
        fetching={!list.data && !list.error}
        records={list.data?.items ?? []}
        totalRecords={list.data?.total ?? 0}
        recordsPerPage={perPage}
        recordsPerPageOptions={[25, 50, 100]}
        onRecordsPerPageChange={setPerPage}
        page={page}
        onPageChange={setPage}
        sortStatus={sort}
        onSortStatusChange={setSort}
        onRowClick={({ record }) => navigate(`/admin/users/${record.id}`)}
        noRecordsText={list.error?.message ?? 'No users match these filters'}
        columns={[
          {
            accessor: 'name', title: 'Member', sortable: true, width: 280,
            render: u => (
              <Group gap={6} wrap="nowrap">
                <UserCell user={{ ...u, role: u.position ? `${u.position} · ${u.company}` : u.company }} link={false} />
                {u.superUser && <Tooltip label="Super user · hosts events"><IconCrown size={15} color="var(--mantine-color-grape-6)" style={{ flexShrink: 0 }} /></Tooltip>}
              </Group>
            ),
          },
          { accessor: 'phone', title: 'Phone', render: u => <Text size="sm" className="tnum" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{u.phone}</Text> },
          { accessor: 'location' },
          { accessor: 'status', width: 130, render: u => (u.status === 'active' ? <Text size="sm" c="dimmed">Active</Text> : <StatusBadge status={u.status} />) },
          { accessor: 'connectionsCount', title: 'Connections', textAlign: 'center', render: u => <span className="tnum">{compact(u.connectionsCount)}</span> },
          { accessor: 'gender', render: u => <Text size="sm">{u.gender || '—'}</Text> },
          {
            accessor: 'lastActiveAt', title: 'Last active', sortable: true,
            render: u => (u.online ? <Badge color="teal" variant="light" size="sm">Online</Badge> : <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{since(u.lastActiveAt)}</Text>),
          },
          { accessor: 'joinedAt', title: 'Joined', sortable: true, render: u => <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{since(u.joinedAt)}</Text> },
          {
            accessor: 'actions', title: 'Actions', textAlign: 'center', width: 130,
            render: u => (
              <Group gap={4} justify="center" wrap="nowrap" onClick={e => e.stopPropagation()}>
                <Tooltip label="Edit details">
                  <ActionIcon variant="subtle" onClick={() => setEditing(u.id)} aria-label="Edit user"><IconPencil size={16} /></ActionIcon>
                </Tooltip>
                {u.status === 'active' ? (
                  <Tooltip label="Ban user">
                    <ActionIcon variant="subtle" color="orange" aria-label="Ban user" onClick={() => ban(u)}><IconBan size={16} /></ActionIcon>
                  </Tooltip>
                ) : (
                  <Tooltip label="Reinstate user">
                    <ActionIcon variant="subtle" color="teal" aria-label="Reinstate user" onClick={() => reinstate(u)}><IconUserCheck size={16} /></ActionIcon>
                  </Tooltip>
                )}
                <Tooltip label="Delete user">
                  <ActionIcon variant="subtle" color="red" aria-label="Delete user" onClick={() => deleteUser(u)}><IconTrash size={16} /></ActionIcon>
                </Tooltip>
              </Group>
            ),
          },
        ]}
      />

      <EditUserModal id={editing} onClose={() => setEditing(null)} />
    </>
  );
}

const FIELDS = ['fullName', 'position', 'company', 'location', 'bio', 'about'] as const;
type Form = Record<(typeof FIELDS)[number], string> & { verified: boolean; superUser: boolean };
const toForm = (u: UserDetail): Form => ({
  fullName: u.name, position: u.position, company: u.company, location: u.location, bio: u.bio, about: u.about, verified: u.verified,
  superUser: u.superUser,
});

/** Edits what the admin API allows: name, work, location, bio/about, verified badge, profile photo removal. */
export function EditUserModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { data: user } = useApi<UserDetail>(id && `/admin/users/${id}`);
  const locations = useApi<AppConfig>('/config').data?.locations ?? [];
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  // Fill once per opened user; a background refetch must not wipe what the admin typed.
  useEffect(() => setForm(f => (user && user.id === id ? f ?? toForm(user) : null)), [user, id]);
  const set = (k: keyof Form, v: string | boolean) => setForm(f => f && { ...f, [k]: v });
  const txt = (k: (typeof FIELDS)[number]) => ({ value: form?.[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(k, e.currentTarget.value) });

  const save = async () => {
    if (!user || !form) return;
    const before = toForm(user);
    const patch = Object.fromEntries(FIELDS.filter(k => form[k].trim() !== before[k]).map(k => [k, form[k].trim()]));
    setBusy(true);
    const ok =
      (!Object.keys(patch).length || (await act(api(`/admin/users/${user.id}`, { method: 'PATCH', body: patch })))) &&
      (form.verified === user.verified || (await act(api('/admin/users/actions', { body: { ids: [user.id], action: form.verified ? 'verify' : 'unverify' } })))) &&
      (form.superUser === user.superUser || (await act(api('/admin/users/actions', { body: { ids: [user.id], action: form.superUser ? 'super' : 'unsuper' } }))));
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Modal opened={!!id} onClose={onClose} title={`Edit ${user?.id === id ? displayName(user) : 'user'}`} size="lg">
      {form && user ? (
        <Stack gap="sm">
          <Group>
            <Avatar src={user.avatar} size={64} radius="xl" />
            <Button size="xs" variant="default" color="red" disabled={!user.avatar}
              onClick={() => act(api(`/admin/users/${user.id}/avatar`, { method: 'DELETE' }), 'Profile photo removed')}>
              Remove photo
            </Button>
          </Group>
          <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="sm">
            <TextInput label="Name" required maxLength={60} {...txt('fullName')} />
            <Select label="Location" data={[...new Set([...locations, form.location].filter(Boolean))]} value={form.location || null} onChange={v => set('location', v ?? '')} searchable />
            <TextInput label="Position" maxLength={80} {...txt('position')} />
            <TextInput label="Company" maxLength={80} {...txt('company')} />
          </SimpleGrid>
          <Textarea label="Bio" autosize minRows={2} maxLength={3000} {...txt('bio')} />
          <Textarea label="About" autosize minRows={3} maxLength={3000} {...txt('about')} />
          <Switch label="Verified badge" checked={form.verified} onChange={e => set('verified', e.currentTarget.checked)} />
          <Switch label="Super user" description="Can create daily and weekly events from the app’s + button" color="grape"
            checked={form.superUser} onChange={e => set('superUser', e.currentTarget.checked)} />
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>Cancel</Button>
            <Button onClick={save} loading={busy} disabled={form.fullName.trim().length < 2}>Save changes</Button>
          </Group>
        </Stack>
      ) : (
        <Text c="dimmed" size="sm">Loading…</Text>
      )}
    </Modal>
  );
}

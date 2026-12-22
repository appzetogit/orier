import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  ActionIcon, Alert, Anchor, Badge, Button, Card, Grid, Group, Image, Menu, SimpleGrid, Stack, Table, Tabs, Text, TextInput,
  Textarea, Timeline, Title, Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import {
  IconArrowLeft, IconBan, IconBell, IconBrandInstagram, IconBrandLinkedin, IconBriefcase, IconCheck, IconCrown, IconDots, IconEye, IconEyeOff, IconLink,
  IconMapPin, IconMicrophone2, IconPencil, IconPhotoOff, IconRosetteDiscountCheck, IconSchool, IconTrash, IconUserCheck, IconUserPause, IconWorld,
} from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import { ONBOARDING_STEPS, REPORT_REASONS, STEP_LABEL, type ReportRef, type UserDetail as Detail } from '../data/model.ts';
import { ago, compact, confirmAction, displayName, dur, Empty, Loading, maskPhone, ms, openSanction, PageHeader, ReportBadge, stamp, StatusBadge, StepBadge, UserAvatar } from '../ui';
import { ban, deleteUser, EditUserModal, reinstate } from './Users';

function NotifyForm({ onSend }: { onSend: (title: string, body: string) => void }) {
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  return (
    <Stack>
      <TextInput label="Title" required maxLength={65} value={title} onChange={e => setTitle(e.currentTarget.value)} />
      <Textarea label="Message" required autosize minRows={3} maxLength={240} value={body} onChange={e => setBody(e.currentTarget.value)} />
      <Group justify="flex-end">
        <Button variant="default" onClick={() => modals.closeAll()}>Cancel</Button>
        <Button disabled={title.trim().length < 2 || body.trim().length < 2} onClick={() => { onSend(title.trim(), body.trim()); modals.closeAll(); }}>Send push</Button>
      </Group>
    </Stack>
  );
}

const userAction = (id: string, action: string, extra: object, ok: string) => act(api('/admin/users/actions', { body: { ids: [id], action, ...extra } }), ok);

export default function UserDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { data, error, fresh } = useApi<Detail>(`/admin/users/${id}`, 15_000);
  const [showPhone, setShowPhone] = useState(false);
  const [editing, setEditing] = useState(false);

  if (!data || !fresh) {
    if (!error) return <Loading />;
    return (
      <>
        <PageHeader title={error.status === 404 ? 'User not found' : 'Couldn’t load this user'} subtitle={error.message} />
        <Button component={Link} to="/admin/users" variant="default" leftSection={<IconArrowLeft size={16} />}>Back to users</Button>
      </>
    );
  }

  const user = data;
  const name = displayName(user);
  const reached = ONBOARDING_STEPS.indexOf(user.step);

  return (
    <>
      <Anchor component={Link} to="/admin/users" size="sm" c="dimmed">
        <Group gap={4}><IconArrowLeft size={14} /> Users</Group>
      </Anchor>

      <Card mt="sm" mb="md">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="lg">
          <Group gap="lg" wrap="nowrap" align="flex-start">
            <UserAvatar user={user} size={88} />
            <div>
              <Group gap="xs">
                <Title order={2} fz={24}>{name}</Title>
                {user.verified && <Tooltip label="Verified"><IconRosetteDiscountCheck size={22} color="var(--mantine-color-orier-6)" /></Tooltip>}
              </Group>
              <Text c="dimmed">{user.position ? `${user.position}${user.company ? ` at ${user.company}` : ''}` : 'No work details yet'}</Text>
              <Group gap="xs" mt="xs">
                <StatusBadge status={user.status} />
                <StepBadge step={user.step} />
                {user.superUser && <Badge color="grape" variant="light" leftSection={<IconCrown size={12} />}>Super user</Badge>}
                {user.online ? <Badge color="teal" variant="light">Online</Badge> : <Badge color="gray" variant="light">Seen {ago(user.lastActiveAt)}</Badge>}
              </Group>
              <Group gap="lg" mt="sm" c="dimmed">
                {user.location && <Group gap={4}><IconMapPin size={15} /><Text size="sm">{user.location}</Text></Group>}
                <Group gap={4}>
                  <Text size="sm" className="tnum">{showPhone ? user.phone : maskPhone(user.phone)}</Text>
                  <ActionIcon size="sm" variant="subtle" color="gray" onClick={() => setShowPhone(v => !v)} aria-label={showPhone ? 'Hide phone' : 'Reveal phone'}>
                    {showPhone ? <IconEyeOff size={14} /> : <IconEye size={14} />}
                  </ActionIcon>
                </Group>
                <Text size="sm">Joined {stamp(user.joinedAt)}</Text>
              </Group>
            </div>
          </Group>

          {user.status !== 'deleted' && <Group gap="xs">
            <Button variant="light" leftSection={user.verified ? <IconCheck size={16} /> : <IconRosetteDiscountCheck size={16} />}
              onClick={() => userAction(user.id, user.verified ? 'unverify' : 'verify', {}, user.verified ? 'Verified badge removed' : 'Member verified')}>
              {user.verified ? 'Verified' : 'Verify'}
            </Button>
            <Tooltip label={user.superUser ? 'Can host daily and weekly events · click to remove' : 'Let them host daily and weekly events from the app'}>
              <Button variant={user.superUser ? 'filled' : 'light'} color="grape" leftSection={<IconCrown size={16} />}
                onClick={() => user.superUser
                  ? confirmAction({
                    title: `Remove ${name} as super user?`,
                    body: 'They can’t create events anymore, and their events leave the app until they are a super user again.',
                    label: 'Remove super user',
                    danger: true,
                    onConfirm: () => userAction(user.id, 'unsuper', {}, 'No longer a super user'),
                  })
                  : userAction(user.id, 'super', {}, `${name} is now a super user`)}>
                {user.superUser ? 'Super user' : 'Make super user'}
              </Button>
            </Tooltip>
            <Button variant="default" leftSection={<IconBell size={16} />} disabled={user.status !== 'active'}
              onClick={() => modals.open({
                title: <Text component="span" fw={700}>Notify {name}</Text>,
                children: <NotifyForm onSend={(title, body) => act(api(`/admin/users/${user.id}/push`, { body: { title, body } }), `Push sent to ${name}`)} />,
              })}>
              Notify
            </Button>
            {user.status === 'active' ? (
              <Button color="orange" variant="light" leftSection={<IconUserPause size={16} />}
                onClick={() => openSanction('suspend', name, (days, reason) => userAction(user.id, 'suspend', { days, reason }, 'Account suspended'))}>
                Suspend
              </Button>
            ) : (
              <Button color="teal" variant="light" leftSection={<IconUserCheck size={16} />} onClick={() => reinstate(user)}>Reinstate</Button>
            )}
            <Menu position="bottom-end">
              <Menu.Target><ActionIcon variant="default" size="lg" aria-label="More actions"><IconDots size={18} /></ActionIcon></Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<IconPencil size={16} />} onClick={() => setEditing(true)}>Edit details</Menu.Item>
                <Menu.Item leftSection={<IconPhotoOff size={16} />} disabled={!user.avatar}
                  onClick={() => act(api(`/admin/users/${user.id}/avatar`, { method: 'DELETE' }), 'Profile photo removed')}>
                  Remove profile photo
                </Menu.Item>
                <Menu.Item color="red" leftSection={<IconBan size={16} />} disabled={user.status === 'banned'} onClick={() => ban(user)}>Ban account</Menu.Item>
                <Menu.Divider />
                <Menu.Item color="red" leftSection={<IconTrash size={16} />} onClick={() => deleteUser(user, () => navigate('/admin/users'))}>Delete account</Menu.Item>
              </Menu.Dropdown>
            </Menu>
          </Group>}
        </Group>

        {user.status === 'deleted' && <Alert mt="md" color="gray" title="Account deleted">The member deleted their account or an admin removed it.</Alert>}
        {(user.status === 'suspended' || user.status === 'banned') && (
          <Alert mt="md" color={user.status === 'banned' ? 'red' : 'orange'}
            title={user.status === 'banned' ? 'Banned' : `Suspended${user.suspendedUntil ? ` until ${stamp(user.suspendedUntil)}` : ''}`}>
            {user.statusReason || 'No reason recorded'}
          </Alert>
        )}
        {user.liveRoom && (
          <Alert mt="md" color="grape" icon={<IconMicrophone2 />} title={`In a room right now · ${user.liveRoom.role}`}>
            <Anchor component={Link} to={`/admin/rooms/${user.liveRoom.id}`}>{user.liveRoom.title}</Anchor>
          </Alert>
        )}

        <SimpleGrid cols={{ base: 2, sm: 4 }} mt="lg">
          {[
            ['Connections', compact(user.connectionsCount)],
            ['Rooms hosted', user.hostedRooms.length],
            ['Reports against', user.reportsAgainst.length],
            ['Reports filed', user.reportsFiled.length],
          ].map(([label, value]) => (
            <div key={label}>
              <Text size="xs" c="dimmed" tt="uppercase" fw={700}>{label}</Text>
              <Text fz={22} fw={800} c={label === 'Reports against' && Number(value) > 0 ? 'red' : undefined}>{value}</Text>
            </div>
          ))}
        </SimpleGrid>
      </Card>

      <Tabs defaultValue="profile" keepMounted={false}>
        <Tabs.List mb="md">
          <Tabs.Tab value="profile">Profile</Tabs.Tab>
          <Tabs.Tab value="rooms">Rooms ({user.hostedRooms.length})</Tabs.Tab>
          <Tabs.Tab value="reports">Reports ({user.reportsAgainst.length + user.reportsFiled.length})</Tabs.Tab>
          <Tabs.Tab value="onboarding">Onboarding</Tabs.Tab>
          <Tabs.Tab value="history">Admin history ({user.history.length})</Tabs.Tab>
        </Tabs.List>

        <Tabs.Panel value="profile">
          <Grid>
            <Grid.Col span={{ base: 12, md: 8 }}>
              <Stack>
                <Card>
                  <Title order={5} mb="xs">Bio</Title>
                  <Text size="sm" c={user.bio ? undefined : 'dimmed'} style={{ whiteSpace: 'pre-wrap' }}>{user.bio || 'No bio'}</Text>
                  <Title order={5} mt="lg" mb="xs">About</Title>
                  <Text size="sm" c={user.about ? undefined : 'dimmed'} style={{ whiteSpace: 'pre-wrap' }}>{user.about || 'Nothing here yet'}</Text>
                </Card>
                <Card>
                  <Title order={5} mb="sm">Experience</Title>
                  {user.experiences.length ? (
                    <Timeline bulletSize={26}>
                      {user.experiences.map((x, i) => (
                        <Timeline.Item key={x.id ?? i} bullet={<IconBriefcase size={14} />} title={[x.title, x.company].filter(Boolean).join(' · ')}>
                          <Text size="xs" c="dimmed">{x.start} – {x.end || 'Present'}{x.location ? ` · ${x.location}` : ''}</Text>
                          {x.description && <Text size="sm" mt={4}>{x.description}</Text>}
                        </Timeline.Item>
                      ))}
                    </Timeline>
                  ) : <Text size="sm" c="dimmed">No experience added</Text>}
                </Card>
                <Card>
                  <Title order={5} mb="sm">Education</Title>
                  {user.education.length ? (
                    <Timeline bulletSize={26}>
                      {user.education.map((x, i) => (
                        <Timeline.Item key={x.id ?? i} bullet={<IconSchool size={14} />} title={x.school || '—'}>
                          <Text size="sm">{[x.degree, x.field].filter(Boolean).join(' · ')}</Text>
                          <Text size="xs" c="dimmed">{x.start || '—'} – {x.end || 'Present'}{x.location ? ` · ${x.location}` : ''}</Text>
                          {x.description && <Text size="sm" mt={4}>{x.description}</Text>}
                        </Timeline.Item>
                      ))}
                    </Timeline>
                  ) : <Text size="sm" c="dimmed">No education added</Text>}
                </Card>
                {user.photos.length > 0 && (
                  <Card>
                    <Title order={5} mb="sm">Photos</Title>
                    <SimpleGrid cols={{ base: 2, sm: 3 }}>
                      {user.photos.map(p => <Image key={p} src={p} radius="md" h={140} alt="" />)}
                    </SimpleGrid>
                  </Card>
                )}
              </Stack>
            </Grid.Col>
            <Grid.Col span={{ base: 12, md: 4 }}>
              <Card>
                <Title order={5} mb="sm">Details</Title>
                <Table variant="vertical" withRowBorders={false} verticalSpacing={6}>
                  <Table.Tbody>
                    {[
                      ['Gender', user.gender || '—'],
                      ['Date of birth', user.dob || '—'],
                      ['Experience', `${user.experienceYears} yr${user.experienceYears === 1 ? '' : 's'}`],
                      ['User ID', user.id],
                    ].map(([k, v]) => (
                      <Table.Tr key={k}><Table.Th w={120} bg="transparent"><Text size="sm" c="dimmed">{k}</Text></Table.Th><Table.Td><Text size="sm" style={{ wordBreak: 'break-all' }}>{v}</Text></Table.Td></Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
                <Title order={5} mt="lg" mb="sm">Links</Title>
                <Stack gap={6}>
                  {user.linkedin && <Anchor href={user.linkedin} target="_blank" rel="noreferrer" size="sm"><Group gap={6}><IconBrandLinkedin size={16} />LinkedIn</Group></Anchor>}
                  {user.instagram && <Anchor href={user.instagram} target="_blank" rel="noreferrer" size="sm"><Group gap={6}><IconBrandInstagram size={16} />Instagram</Group></Anchor>}
                  {user.website && <Anchor href={user.website} target="_blank" rel="noreferrer" size="sm"><Group gap={6} wrap="nowrap"><IconWorld size={16} /><Text span size="sm" truncate>{user.website}</Text></Group></Anchor>}
                  {user.extraLinks.map(l => <Anchor key={l} href={l} target="_blank" rel="noreferrer" size="sm"><Group gap={6} wrap="nowrap"><IconLink size={16} /><Text span size="sm" truncate>{l}</Text></Group></Anchor>)}
                  {!user.linkedin && !user.instagram && !user.website && !user.extraLinks.length && <Text size="sm" c="dimmed">No links</Text>}
                </Stack>
              </Card>
            </Grid.Col>
          </Grid>
        </Tabs.Panel>

        <Tabs.Panel value="rooms">
          <Card p={0}>
            {user.hostedRooms.length ? (
              <Table.ScrollContainer minWidth={600}>
                <Table verticalSpacing="sm" highlightOnHover>
                  <Table.Thead><Table.Tr><Table.Th pl="lg">Room</Table.Th><Table.Th>Started</Table.Th><Table.Th>Duration</Table.Th><Table.Th ta="right">Peak</Table.Th><Table.Th pr="lg">Status</Table.Th></Table.Tr></Table.Thead>
                  <Table.Tbody>
                    {user.hostedRooms.map(r => (
                      <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/admin/rooms/${r.id}`)}>
                        <Table.Td pl="lg"><Text size="sm" fw={600} lineClamp={1}>{r.title}</Text></Table.Td>
                        <Table.Td><Text size="sm">{stamp(r.startedAt)}</Text></Table.Td>
                        <Table.Td className="tnum">{dur(ms(r.endedAt ?? Date.now()) - ms(r.startedAt))}</Table.Td>
                        <Table.Td ta="right" className="tnum">{r.peakListeners}</Table.Td>
                        <Table.Td pr="lg">{r.status === 'live' ? <Badge color="red" leftSection={<span className="live-dot" style={{ width: 6, height: 6, background: '#fff' }} />}>Live</Badge> : <Badge color="gray" variant="light">Ended</Badge>}</Table.Td>
                      </Table.Tr>
                    ))}
                  </Table.Tbody>
                </Table>
              </Table.ScrollContainer>
            ) : <Empty>Hasn’t hosted a room yet</Empty>}
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="reports">
          <Stack>
            {([['Reports against this user (as room host)', user.reportsAgainst], ['Reports filed by this user', user.reportsFiled]] as [string, ReportRef[]][]).map(([title, list]) => (
              <Card key={title} p={0}>
                <Title order={5} p="lg" pb="xs">{title}</Title>
                {list.length ? (
                  <Table verticalSpacing="sm" highlightOnHover>
                    <Table.Tbody>
                      {list.map(r => (
                        <Table.Tr key={r.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/admin/reports?id=${r.id}`)}>
                          <Table.Td pl="lg"><Text size="sm" fw={600}>{REPORT_REASONS[r.reason]}</Text><Text size="xs" c="dimmed" lineClamp={1}>{r.roomTitle} · {r.details || 'No details'}</Text></Table.Td>
                          <Table.Td><Text size="sm" c="dimmed">{ago(r.createdAt)}</Text></Table.Td>
                          <Table.Td pr="lg" ta="right"><ReportBadge status={r.status} /></Table.Td>
                        </Table.Tr>
                      ))}
                    </Table.Tbody>
                  </Table>
                ) : <Empty>None</Empty>}
              </Card>
            ))}
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="onboarding">
          <Card>
            <Timeline active={reached - 1} bulletSize={24} lineWidth={2}>
              {ONBOARDING_STEPS.filter(s => s !== 'done').map((s, i) => (
                <Timeline.Item key={s} title={STEP_LABEL[s]} bullet={i < reached ? <IconCheck size={13} /> : undefined} color={i < reached ? 'teal' : 'gray'}>
                  <Text size="sm" c="dimmed">
                    {i < reached ? 'Completed' : i === reached ? 'Currently on this screen' : 'Not reached'}
                    {s === 'terms' && user.consentAt ? ` · consented ${stamp(user.consentAt)} to Terms v${user.termsVersion} & Privacy v${user.privacyVersion}` : ''}
                  </Text>
                </Timeline.Item>
              ))}
            </Timeline>
          </Card>
        </Tabs.Panel>

        <Tabs.Panel value="history">
          <Card p={0}>
            {user.history.length ? (
              <Table verticalSpacing="sm">
                <Table.Tbody>
                  {user.history.map(e => (
                    <Table.Tr key={e.id}>
                      <Table.Td pl="lg"><Badge variant="light" color="gray" tt="none">{e.action}</Badge></Table.Td>
                      <Table.Td><Text size="sm">{e.detail ?? ''}</Text></Table.Td>
                      <Table.Td><Text size="sm" c="dimmed">{e.actor}</Text></Table.Td>
                      <Table.Td pr="lg" ta="right"><Text size="sm" c="dimmed">{stamp(e.at)}</Text></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            ) : <Empty>No admin actions on this account</Empty>}
          </Card>
        </Tabs.Panel>
      </Tabs>

      <EditUserModal id={editing ? user.id : null} onClose={() => setEditing(false)} />
    </>
  );
}

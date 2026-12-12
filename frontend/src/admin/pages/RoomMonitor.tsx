import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import dayjs from 'dayjs';
import {
  ActionIcon, Anchor, Avatar, Badge, Box, Button, Card, Grid, Group, Menu, ScrollArea, SimpleGrid, Stack, Switch, Text, Title,
  Tooltip, UnstyledButton,
} from '@mantine/core';
import { AreaChart } from '@mantine/charts';
import {
  IconArrowLeft, IconBrandWhatsapp, IconCrown, IconExternalLink, IconLinkOff, IconMicrophoneOff,
  IconPlayerStop, IconStar, IconStarFilled, IconTrash, IconUser, IconUserMinus,
} from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import { REPORT_REASONS, type RoomDetail, type StageMember } from '../data/model.ts';
import { ago, confirmAction, displayName, dur, Empty, Loading, ms, PageHeader, ReportBadge, stamp, useNow } from '../ui';
import { endRoomDialog, InterestBadge, setFeatured } from './Rooms';

const speakerAction = (roomId: string, userId: string, action: 'mute' | 'remove' | 'make-host', ok: string) =>
  act(api(`/admin/rooms/${roomId}/speakers/${userId}/${action}`, { method: 'POST' }), ok);

function StageTile({ roomId, sp, live }: { roomId: string; sp: StageMember; live: boolean }) {
  const navigate = useNavigate();
  const name = displayName(sp);
  const host = sp.role === 'host';
  return (
    <Menu position="bottom" withinPortal disabled={!live}>
      <Menu.Target>
        <UnstyledButton style={{ textAlign: 'center', borderRadius: 12, padding: 8 }} aria-label={`${name} actions`}>
          <Box pos="relative" w={64} h={64} mx="auto">
            <Avatar src={sp.avatar} name={sp.name} color="initials" size={64} radius="xl" />
            {host && (
              <Box pos="absolute" left={-4} top={-4} bg="yellow.5" c="dark" style={{ borderRadius: 999, padding: 3, lineHeight: 0 }}>
                <IconCrown size={12} />
              </Box>
            )}
          </Box>
          <Text size="xs" fw={600} mt={8} lineClamp={1}>{name}</Text>
          <Text size="xs" c="dimmed">{host ? 'Host' : 'Speaker'}</Text>
        </UnstyledButton>
      </Menu.Target>
      <Menu.Dropdown>
        <Menu.Label>{name}</Menu.Label>
        <Menu.Item leftSection={<IconUser size={16} />} onClick={() => navigate(`/admin/users/${sp.id}`)}>View profile</Menu.Item>
        <Menu.Item leftSection={<IconMicrophoneOff size={16} />} onClick={() => speakerAction(roomId, sp.id, 'mute', `${name} muted`)}>Mute mic</Menu.Item>
        <Menu.Item leftSection={<IconCrown size={16} />} disabled={host} onClick={() => speakerAction(roomId, sp.id, 'make-host', `${name} is now a co-host`)}>Make co-host</Menu.Item>
        <Menu.Divider />
        <Menu.Item color="red" leftSection={<IconUserMinus size={16} />}
          onClick={() => confirmAction({
            title: 'Remove from the room?', body: `${name} will be removed from the room and can’t rejoin it.`, label: 'Remove', danger: true,
            onConfirm: () => speakerAction(roomId, sp.id, 'remove', `${name} removed`),
          })}>
          Remove from room
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

export default function RoomMonitor() {
  const { id } = useParams();
  const { data: room, error, fresh } = useApi<RoomDetail>(`/admin/rooms/${id}`, 3000);
  const now = useNow(1000);
  const [follow, setFollow] = useState(true);
  const viewport = useRef<HTMLDivElement>(null);
  const lastMsg = room?.chat.at(-1)?.id;

  useEffect(() => {
    if (follow) viewport.current?.scrollTo({ top: viewport.current.scrollHeight, behavior: 'smooth' });
  }, [lastMsg, follow]);

  if (!room || !fresh) {
    if (!error) return <Loading />;
    return (
      <>
        <PageHeader title={error.status === 404 ? 'Room not found' : 'Couldn’t load this room'} subtitle={error.message} />
        <Button component={Link} to="/admin/rooms" variant="default" leftSection={<IconArrowLeft size={16} />}>Back to rooms</Button>
      </>
    );
  }

  const live = room.status === 'live';
  const onStage = new Set(room.stage.map(s => s.id));

  return (
    <>
      <Anchor component={Link} to="/admin/rooms" size="sm" c="dimmed"><Group gap={4}><IconArrowLeft size={14} /> Rooms</Group></Anchor>
      <Card mt="sm" mb="md">
        <Group justify="space-between" align="flex-start" wrap="wrap" gap="md">
          <div style={{ flex: 1, minWidth: 280 }}>
            <Group gap="xs" mb={6}>
              {live ? (
                <Badge color="red" size="lg" leftSection={<span className="live-dot" style={{ width: 7, height: 7, background: '#fff' }} />}>Live · {dur(now - ms(room.startedAt))}</Badge>
              ) : (
                <Badge color="gray" size="lg" variant="light">Ended {room.endedBy === 'admin' ? 'by admin ' : room.endedBy === 'system' ? 'automatically ' : ''}· ran {dur(ms(room.endedAt ?? now) - ms(room.startedAt))}</Badge>
              )}
              <InterestBadge id={room.interest} size="lg" />
              {room.featured && <Badge color="yellow" variant="light" size="lg" leftSection={<IconStarFilled size={12} />}>Featured</Badge>}
            </Group>
            <Title order={2} fz={24}>{room.title}</Title>
            <Text c="dimmed" mt={4}>{room.description}</Text>
            <Group gap="lg" mt="sm">
              <Text size="sm">Host · <Anchor component={Link} to={`/admin/users/${room.host.id}`} size="sm">{displayName(room.host)}</Anchor></Text>
              <Text size="sm" c="dimmed">Started {stamp(room.startedAt)}</Text>
              <Text size="sm" c="dimmed">ID {room.id}</Text>
            </Group>
            {room.whatsappLink && (
              <Group gap={6} mt="xs">
                <IconBrandWhatsapp size={16} color="var(--mantine-color-green-6)" />
                <Anchor href={room.whatsappLink} target="_blank" rel="noreferrer" size="sm">{room.whatsappLink} <IconExternalLink size={12} /></Anchor>
              </Group>
            )}
          </div>
          {live && (
            <Group gap="xs">
              <Button variant="default" leftSection={room.featured ? <IconStarFilled size={16} /> : <IconStar size={16} />} onClick={() => setFeatured(room.id, !room.featured)}>
                {room.featured ? 'Unfeature' : 'Feature on Home'}
              </Button>
              {room.whatsappLink && (
                <Button variant="default" leftSection={<IconLinkOff size={16} />}
                  onClick={() => confirmAction({
                    title: 'Remove WhatsApp link?', body: 'Participants will no longer see the group link in this room.', label: 'Remove link', danger: true,
                    onConfirm: () => act(api(`/admin/rooms/${room.id}`, { method: 'PATCH', body: { whatsappLink: '' } }), 'Link removed'),
                  })}>
                  Remove link
                </Button>
              )}
              <Button color="red" leftSection={<IconPlayerStop size={16} />} onClick={() => endRoomDialog(room)}>End room</Button>
            </Group>
          )}
        </Group>

        <SimpleGrid cols={{ base: 2, sm: 3, md: 5 }} mt="lg">
          {[
            ['In the room', live ? room.listeners : '—'],
            ['Peak', room.peakListeners],
            ['Total joins', room.totalJoins],
            ['On stage', live ? room.stage.length : '—'],
            ['Open reports', room.openReports],
          ].map(([label, value]) => (
            <div key={label}>
              <Text size="xs" c="dimmed" tt="uppercase" fw={700}>{label}</Text>
              <Text fz={24} fw={800} className="tnum" c={label === 'Open reports' && Number(value) > 0 ? 'red' : undefined}>{value}</Text>
            </div>
          ))}
        </SimpleGrid>
      </Card>

      <Grid gap="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Stack>
            <Card>
              <Group justify="space-between" mb="sm">
                <Title order={4}>Stage</Title>
                <Text size="sm" c="dimmed">{live ? 'Tap a speaker to moderate' : 'Room has ended'}</Text>
              </Group>
              {room.stage.length ? (
                <SimpleGrid cols={{ base: 3, xs: 4, sm: 6 }} spacing="xs">
                  {room.stage.map(sp => <StageTile key={sp.id} roomId={room.id} sp={sp} live={live} />)}
                </SimpleGrid>
              ) : <Empty>Nobody on stage</Empty>}
            </Card>
            {live && room.history.length > 1 && (
              <Card>
                <Title order={4}>People in the room</Title>
                <Text size="sm" c="dimmed" mb="md">Last {Math.max(1, Math.round((room.history.length * 2) / 60))} min, sampled every 2 seconds</Text>
                <AreaChart
                  h={200}
                  data={room.history.map(h => ({ time: dayjs(h.t).format('HH:mm:ss'), Listening: h.listeners }))}
                  dataKey="time"
                  series={[{ name: 'Listening', color: 'orier.6' }]}
                  curveType="monotone"
                  withDots={false}
                  gridAxis="x"
                  strokeDasharray="0"
                  tickLine="none"
                  xAxisProps={{ minTickGap: 48 }}
                  yAxisProps={{ width: 40, domain: [(min: number) => Math.floor(min * 0.85), (max: number) => Math.ceil(max * 1.08)] }}
                  areaProps={{ isAnimationActive: false }}
                />
              </Card>
            )}
            <Card p={0}>
              <Title order={4} p="lg" pb="xs">Reports on this room</Title>
              {room.reports.length ? room.reports.map(r => (
                <Group key={r.id} px="lg" py="sm" justify="space-between" wrap="nowrap" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
                  <div>
                    <Text size="sm" fw={600}>{REPORT_REASONS[r.reason]}</Text>
                    <Text size="xs" c="dimmed">{r.details || 'No details'} · by {displayName(r.reporter)} · {ago(r.createdAt)}</Text>
                  </div>
                  <Group gap="xs" wrap="nowrap">
                    <ReportBadge status={r.status} />
                    <Button size="xs" variant="subtle" component={Link} to={`/admin/reports?id=${r.id}`}>Review</Button>
                  </Group>
                </Group>
              )) : <Empty>No reports</Empty>}
            </Card>
          </Stack>
        </Grid.Col>

        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card p={0} h={live ? 'calc(100vh - 140px)' : 560} mah={760} style={{ display: 'flex', flexDirection: 'column', position: 'sticky', top: 76 }}>
            <Group justify="space-between" p="md" style={{ borderBottom: '1px solid var(--mantine-color-default-border)' }}>
              <div>
                <Title order={5}>Room chat</Title>
                <Text size="xs" c="dimmed">{room.chat.length >= 100 ? 'Latest 100 messages' : `${room.chat.length} messages`}{live ? ' · updates every few seconds' : ''}</Text>
              </div>
              {live && <Switch size="xs" label="Follow" checked={follow} onChange={e => setFollow(e.currentTarget.checked)} />}
            </Group>
            <ScrollArea viewportRef={viewport} style={{ flex: 1 }} px="md" type="auto">
              {room.chat.length ? (
                <Stack gap={10} py="md">
                  {room.chat.map(m => (
                    <Group key={m.id} gap="xs" wrap="nowrap" align="flex-start" className="chat-row">
                      <Avatar src={m.user.avatar} name={m.user.name} color="initials" size="sm" radius="xl" />
                      <Box style={{ flex: 1, minWidth: 0 }}>
                        <Group gap={6} wrap="nowrap">
                          <Anchor component={Link} to={`/admin/users/${m.user.id}`} size="xs" fw={700} c="inherit" truncate>{displayName(m.user)}</Anchor>
                          {onStage.has(m.user.id) && <Badge size="xs" variant="light">stage</Badge>}
                          <Text size="xs" c="dimmed">{dayjs(m.createdAt).format('HH:mm')}</Text>
                        </Group>
                        <Text size="sm" style={{ wordBreak: 'break-word' }}>{m.text}</Text>
                      </Box>
                      <Tooltip label="Delete message">
                        <ActionIcon size="sm" variant="subtle" color="red" aria-label="Delete message"
                          onClick={() => act(api(`/admin/rooms/${room.id}/messages/${m.id}`, { method: 'DELETE' }), 'Message deleted')}>
                          <IconTrash size={14} />
                        </ActionIcon>
                      </Tooltip>
                    </Group>
                  ))}
                </Stack>
              ) : <Empty>No messages{live ? ' yet' : ''}</Empty>}
            </ScrollArea>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}

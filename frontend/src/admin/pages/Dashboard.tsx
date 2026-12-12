import { useState } from 'react';
import { Link } from 'react-router';
import dayjs from 'dayjs';
import {
  Anchor, Avatar, Badge, Card, Grid, Group, ScrollArea, SegmentedControl, SimpleGrid, Stack, Table, Text, ThemeIcon, Timeline, Title,
} from '@mantine/core';
import { AreaChart, BarChart } from '@mantine/charts';
import {
  IconAlertTriangle, IconHeadphones, IconMessageCircle, IconMicrophone2, IconShieldCheck, IconUserPlus, IconUsers, IconUserCheck,
  IconPlayerStop,
} from '@tabler/icons-react';
import { useApi, useSession } from '../data/api.ts';
import { REPORT_REASONS, type Activity, type Dashboard as Data, type ReportReason } from '../data/model.ts';
import { ago, compact, displayName, dur, Loading, ms, PageHeader, RankBars, StatCard, useNow } from '../ui';

const LIVE_METRICS = {
  online: { label: 'Online', unit: 'members online' },
  listeners: { label: 'Listening', unit: 'listening in rooms' },
  messages: { label: 'Messages', unit: 'messages per 2s' },
} as const;
const DAILY_METRICS = { signups: 'Signups', dau: 'Daily active', rooms: 'Rooms hosted', messages: 'Messages' } as const;

const ACTIVITY_ICON: Record<Activity['kind'], { icon: React.ReactNode; color: string }> = {
  signup: { icon: <IconUserPlus size={13} />, color: 'orier' },
  onboarded: { icon: <IconUserCheck size={13} />, color: 'teal' },
  'room.start': { icon: <IconMicrophone2 size={13} />, color: 'grape' },
  'room.end': { icon: <IconPlayerStop size={13} />, color: 'gray' },
  report: { icon: <IconAlertTriangle size={13} />, color: 'red' },
  admin: { icon: <IconShieldCheck size={13} />, color: 'dark' },
};

export default function Dashboard() {
  const now = useNow(1000);
  const me = useSession(s => s.me);
  const { data, error } = useApi<Data>('/admin/dashboard', 5000);
  const [liveMetric, setLiveMetric] = useState<keyof typeof LIVE_METRICS>('online');
  const [dailyMetric, setDailyMetric] = useState<keyof typeof DAILY_METRICS>('signups');

  if (!data) return <Loading error={error} />;
  const { series, daily, activity, openReports, liveRooms: live } = data;
  const last = series.at(-1);
  const today = daily.at(-1);
  const yesterday = daily.at(-2);
  const msgsPerMin = series.slice(-30).reduce((n, p) => n + p.messages, 0);

  const byReason = data.byReason.map(r => ({ name: REPORT_REASONS[r.name as ReportReason] ?? r.name, value: r.value }));
  const liveData = series.map(p => ({ time: dayjs(p.t).format('HH:mm:ss'), value: p[liveMetric] }));
  const dailyData = daily.map(d => ({ date: dayjs(d.date).format('D MMM'), value: d[dailyMetric] }));
  const hour = new Date().getHours();

  return (
    <>
      <PageHeader
        title={`Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${me?.name}`}
        subtitle={`${dayjs(now).format('dddd, D MMMM · HH:mm:ss')} · everything below updates live`}
      />

      <SimpleGrid cols={{ base: 1, xs: 2, md: 3, xl: 6 }} spacing="md">
        <StatCard label="Online now" value={compact(last?.online ?? 0)} icon={<IconUsers size={20} />} spark={series.slice(-45).map(p => p.online)} hint={`${compact(data.onboarded)} onboarded members`} to="/admin/users?status=online" />
        <StatCard label="Live rooms" value={data.liveCount} icon={<IconMicrophone2 size={20} />} hint="Rooms open right now" to="/admin/rooms" />
        <StatCard label="Listening" value={compact(last?.listeners ?? 0)} icon={<IconHeadphones size={20} />} spark={series.slice(-45).map(p => p.listeners)} hint="Across all live rooms" />
        <StatCard label="Messages / min" value={compact(msgsPerMin)} icon={<IconMessageCircle size={20} />} spark={series.slice(-45).map(p => p.messages)} hint={`${compact(today?.messages ?? 0)} today`} />
        <StatCard label="Signups today" value={today?.signups ?? 0} icon={<IconUserPlus size={20} />} hint={`${yesterday?.signups ?? 0} yesterday · ${data.verified} verified total`} to="/admin/users" />
        <StatCard label="Open reports" value={openReports} icon={<IconAlertTriangle size={20} />} color={openReports ? 'red' : 'teal'} hint={openReports ? 'Needs review' : 'Queue is clear'} to="/admin/reports" />
      </SimpleGrid>

      <Grid mt="md" gap="md">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card h="100%">
            <Group justify="space-between" mb="md">
              <div>
                <Group gap={8}><span className="live-dot" /><Title order={4}>Live · last 3 minutes</Title></Group>
                <Text size="sm" c="dimmed">{compact(last?.[liveMetric] ?? 0)} {LIVE_METRICS[liveMetric].unit}</Text>
              </div>
              <SegmentedControl size="xs" value={liveMetric} onChange={v => setLiveMetric(v as typeof liveMetric)}
                data={Object.entries(LIVE_METRICS).map(([value, m]) => ({ value, label: m.label }))} />
            </Group>
            <AreaChart
              h={260}
              data={liveData}
              dataKey="time"
              series={[{ name: 'value', label: LIVE_METRICS[liveMetric].label, color: 'orier.6' }]}
              curveType="monotone"
              withDots={false}
              strokeWidth={2}
              fillOpacity={0.25}
              gridAxis="x"
              strokeDasharray="0"
              tickLine="none"
              xAxisProps={{ minTickGap: 48 }}
              yAxisProps={{ width: 48, domain: [(min: number) => Math.floor(min * 0.85), (max: number) => Math.ceil(max * 1.08)] }}
              areaProps={{ isAnimationActive: false }}
              valueFormatter={v => v.toLocaleString('en-IN')}
            />
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card h="100%" p={0}>
            <Group justify="space-between" p="lg" pb="sm">
              <Title order={4}>Live activity</Title>
              <Badge variant="light" color="gray">{activity.length}</Badge>
            </Group>
            <ScrollArea h={300} px="lg" type="auto">
              {activity.length === 0 ? (
                <Text size="sm" c="dimmed">Waiting for events…</Text>
              ) : (
                <Timeline bulletSize={22} lineWidth={2}>
                  {activity.slice(0, 30).map(a => (
                    <Timeline.Item key={a.id} bullet={<ThemeIcon size={22} radius="xl" color={ACTIVITY_ICON[a.kind].color}>{ACTIVITY_ICON[a.kind].icon}</ThemeIcon>}>
                      {a.link ? (
                        <Anchor component={Link} to={a.link} size="sm" c="inherit" lineClamp={2}>{a.text}</Anchor>
                      ) : (
                        <Text size="sm" lineClamp={2}>{a.text}</Text>
                      )}
                      <Text size="xs" c="dimmed">{ago(a.at)}</Text>
                    </Timeline.Item>
                  ))}
                </Timeline>
              )}
            </ScrollArea>
          </Card>
        </Grid.Col>

        <Grid.Col span={12}>
          <Card h="100%">
            <Group justify="space-between" mb="md">
              <div>
                <Title order={4}>{DAILY_METRICS[dailyMetric]} · last 30 days</Title>
                <Text size="sm" c="dimmed">Today’s bar fills in as it happens</Text>
              </div>
              <SegmentedControl size="xs" value={dailyMetric} onChange={v => setDailyMetric(v as typeof dailyMetric)}
                data={Object.entries(DAILY_METRICS).map(([value, label]) => ({ value, label }))} />
            </Group>
            <BarChart
              h={260}
              data={dailyData}
              dataKey="date"
              series={[{ name: 'value', label: DAILY_METRICS[dailyMetric], color: 'orier.6' }]}
              gridAxis="x"
              strokeDasharray="0"
              tickLine="none"
              xAxisProps={{ minTickGap: 24 }}
              yAxisProps={{ width: 48 }}
              barProps={{ radius: [4, 4, 0, 0], isAnimationActive: false }}
              maxBarWidth={18}
              valueFormatter={v => v.toLocaleString('en-IN')}
            />
          </Card>
        </Grid.Col>

        <Grid.Col span={{ base: 12, xl: 6 }}>
          <Card h="100%" p={0}>
            <Group justify="space-between" p="lg" pb="xs">
              <Title order={4}>Top live rooms</Title>
              <Anchor component={Link} to="/admin/rooms" size="sm">All rooms</Anchor>
            </Group>
            <Table.ScrollContainer minWidth={520}>
              <Table verticalSpacing="sm" highlightOnHover>
                <Table.Thead>
                  <Table.Tr>
                    <Table.Th pl="lg">Room</Table.Th>
                    <Table.Th ta="right">Listening</Table.Th>
                    <Table.Th>Stage</Table.Th>
                    <Table.Th pr="lg" ta="right">Live for</Table.Th>
                  </Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {live.slice(0, 6).map(r => (
                    <Table.Tr key={r.id}>
                      <Table.Td pl="lg" maw={280}>
                        <Anchor component={Link} to={`/admin/rooms/${r.id}`} size="sm" fw={600} c="inherit" lineClamp={1}>{r.title}</Anchor>
                        <Text size="xs" c="dimmed">Host · {displayName(r.host)}</Text>
                      </Table.Td>
                      <Table.Td ta="right" className="tnum" fw={600}>{r.listeners}</Table.Td>
                      <Table.Td>
                        <Avatar.Group spacing="sm">
                          {r.stage.slice(0, 4).map(sp => <Avatar key={sp.id} src={sp.avatar} name={sp.name} color="initials" size="sm" radius="xl" />)}
                          {r.stage.length > 4 && <Avatar size="sm" radius="xl">+{r.stage.length - 4}</Avatar>}
                        </Avatar.Group>
                      </Table.Td>
                      <Table.Td pr="lg" ta="right" className="tnum" c="dimmed">{dur(now - ms(r.startedAt))}</Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            </Table.ScrollContainer>
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6, xl: 3 }}>
          <Card h="100%">
            <Title order={4}>Reports by reason</Title>
            <Text size="sm" c="dimmed" mb="md">Last 30 days</Text>
            {byReason.length ? <RankBars data={byReason} /> : <Text c="dimmed" size="sm">No reports</Text>}
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 6, xl: 3 }}>
          <Card h="100%">
            <Title order={4}>Members by city</Title>
            <Text size="sm" c="dimmed" mb="md">Onboarded members</Text>
            <Stack gap={0}>
              {data.byCity.length ? <RankBars data={data.byCity} /> : <Text c="dimmed" size="sm">No members yet</Text>}
            </Stack>
          </Card>
        </Grid.Col>
      </Grid>
    </>
  );
}

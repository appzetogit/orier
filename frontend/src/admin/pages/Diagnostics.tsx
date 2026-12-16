import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  Alert, Badge, Button, Card, CloseButton, Code, Drawer, Grid, Group, ScrollArea, SegmentedControl, Select, SimpleGrid, Stack, Table, Tabs,
  Text, TextInput,
} from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { DataTable } from 'mantine-datatable';
import { IconAlertTriangle, IconBug, IconCircleCheck, IconDeviceMobile, IconMessageReport, IconSearch } from '@tabler/icons-react';
import { useApi } from '../data/api.ts';
import type { AppDevice, AppIssue, DeviceInfo, DiagnosticsSummary, IssueKind, Page } from '../data/model.ts';
import { ago, Empty, Loading, PageHeader, RankBars, stamp, StatCard, UserCell } from '../ui';

const KIND: Record<IssueKind, { label: string; color: string }> = {
  crash: { label: 'Crash', color: 'red' },
  anr: { label: 'Froze (ANR)', color: 'orange' },
  error: { label: 'Error', color: 'yellow' },
  audio: { label: 'Audio', color: 'grape' },
  report: { label: 'User report', color: 'blue' },
};
const KindBadge = ({ kind }: { kind: IssueKind }) => (
  <Badge variant="light" color={KIND[kind].color} tt="none">{KIND[kind].label}</Badge>
);

const phone = (d: DeviceInfo) => [d.brand, d.model].filter(Boolean).join(' ') || 'Unknown phone';
const yes = (v: unknown) => (v ? 'Yes' : 'No');
const allowed = (v: unknown) => (v === null ? '—' : v ? 'Allowed' : 'Off');

/** Known phone fields in reading order, with labels; anything else the app sends is listed after them. */
const FIELDS: [string, string, ((v: NonNullable<DeviceInfo[string]>) => string)?][] = [
  ['brand', 'Brand'], ['model', 'Model'], ['manufacturer', 'Manufacturer'], ['device', 'Codename'],
  ['os', 'OS'], ['sdk', 'API level'], ['osBuild', 'ROM build'], ['securityPatch', 'Security patch'],
  ['appVersion', 'App version'], ['appBuild', 'App build'], ['jsVersion', 'JS bundle'], ['installer', 'Installed from'],
  ['chip', 'Chipset'], ['abis', 'CPU'], ['ramMb', 'RAM', v => `${(+v / 1024).toFixed(1)} GB`], ['lowRamPhone', 'Low-RAM phone', yes],
  ['freeStorageMb', 'Free storage', v => `${(+v / 1024).toFixed(1)} GB`],
  ['screenPx', 'Screen (px)'], ['windowDp', 'App window (dp)'], ['densityDpi', 'Density (dpi)'], ['defaultDensityDpi', 'Default density (dpi)'],
  ['pixelRatio', 'Pixel ratio'], ['systemFontScale', 'Font size (phone)', v => `${v}×`], ['appFontScale', 'Font size (in app)', v => `${v}×`],
  ['refreshRate', 'Refresh rate', v => `${v} Hz`], ['navigation', 'Navigation'], ['insetTop', 'Status bar (dp)'], ['insetBottom', 'Bottom bar (dp)'],
  ['darkMode', 'Dark mode', yes], ['network', 'Network'], ['vpn', 'VPN', yes], ['batterySaver', 'Battery saver', yes],
  ['batteryOptimized', 'Battery optimisation', v => (v ? 'On (restricts background)' : 'Off')], ['notifications', 'Notifications', allowed],
  ['micAllowed', 'Microphone', allowed], ['locale', 'Locale'], ['timeZone', 'Time zone'], ['platform', 'Platform'], ['reactNative', 'React Native'],
];
const KNOWN = new Set(FIELDS.map(f => f[0]));

/** What on this phone could explain a problem, in plain words. */
function warnings(d: DeviceInfo) {
  const w: string[] = [];
  if (+(d.systemFontScale ?? 1) > 1.2) w.push(`Font size is ${d.systemFontScale}× on this phone; the app caps text at 1.2×, so it looks smaller than the rest of the phone.`);
  if (d.densityDpi && d.defaultDensityDpi && +d.densityDpi > +d.defaultDensityDpi)
    w.push(`Display size is enlarged (${d.densityDpi} dpi, default ${d.defaultDensityDpi}): screens have ${Math.round((1 - +d.defaultDensityDpi / +d.densityDpi) * 100)}% less room.`);
  if (d.batteryOptimized) w.push('Battery optimisation is on for Orier: the phone may cut room audio and notifications in the background.');
  if (d.notifications === false) w.push('Notifications are turned off for Orier.');
  if (d.micAllowed === false) w.push('Microphone permission isn’t granted: they can’t speak in rooms.');
  if (d.lowRamPhone) w.push('Low-RAM phone: Android closes background apps quickly.');
  if (d.freeStorageMb != null && +d.freeStorageMb < 500) w.push(`Almost out of storage (${d.freeStorageMb} MB free).`);
  if (d.network === 'offline') w.push('It was offline when it last checked in.');
  return w;
}

function DeviceTable({ info }: { info: DeviceInfo }) {
  const rows = [
    ...FIELDS.filter(([k]) => info[k] != null).map(([k, label, fmt]) => [label, fmt ? fmt(info[k]!) : String(info[k])]),
    ...Object.entries(info).filter(([k, v]) => !KNOWN.has(k) && v != null).map(([k, v]) => [k, String(v)]),
  ];
  return (
    <Table withRowBorders={false} verticalSpacing={4} fz="sm">
      <Table.Tbody>
        {rows.map(([k, v]) => (
          <Table.Tr key={k}>
            <Table.Td c="dimmed" w="45%">{k}</Table.Td>
            <Table.Td style={{ wordBreak: 'break-word' }}>{v}</Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

function Warnings({ info }: { info: DeviceInfo }) {
  const w = warnings(info);
  return w.length ? (
    <Alert color="yellow" icon={<IconAlertTriangle size={18} />} title="On this phone">
      <Stack gap={4}>{w.map(x => <Text key={x} size="sm">{x}</Text>)}</Stack>
    </Alert>
  ) : null;
}

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Card p="md" withBorder>
    <Text size="xs" c="dimmed" fw={700} tt="uppercase" mb={8}>{title}</Text>
    {children}
  </Card>
);

function IssueDrawer({ issue, openDevice }: { issue: AppIssue; openDevice: (id: string) => void }) {
  const context = Object.entries(issue.context ?? {}).filter(([, v]) => v != null);
  return (
    <Stack>
      <Group gap="xs">
        <KindBadge kind={issue.kind} />
        {issue.fatal && <Badge color="red" variant="outline" tt="none">App closed</Badge>}
      </Group>
      <Text fw={600} style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{issue.message}</Text>
      <Text size="xs" c="dimmed">Happened {stamp(issue.at)} ({ago(issue.at)}) · received {ago(issue.receivedAt)}</Text>
      <Warnings info={issue.device} />
      <Section title="Person">
        {issue.user ? <UserCell user={issue.user} /> : <Text size="sm" c="dimmed">Not signed in yet</Text>}
      </Section>
      {context.length > 0 && (
        <Section title="Where">
          <Table withRowBorders={false} verticalSpacing={4} fz="sm">
            <Table.Tbody>
              {context.map(([k, v]) => (
                <Table.Tr key={k}><Table.Td c="dimmed" w="45%">{k}</Table.Td><Table.Td style={{ wordBreak: 'break-word' }}>{String(v)}</Table.Td></Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Section>
      )}
      {issue.stack && (
        <Section title="Stack trace">
          <ScrollArea.Autosize mah={320}><Code block fz="xs">{issue.stack}</Code></ScrollArea.Autosize>
        </Section>
      )}
      <Section title={`Phone · ${phone(issue.device)}`}>
        <DeviceTable info={issue.device} />
        <Button mt="sm" variant="light" fullWidth leftSection={<IconDeviceMobile size={16} />} onClick={() => openDevice(issue.installId)}>
          Everything from this phone
        </Button>
      </Section>
    </Stack>
  );
}

function DeviceDrawer({ id, openIssue }: { id: string; openIssue: (i: AppIssue) => void }) {
  const { data: d, error, fresh } = useApi<AppDevice & { issues: AppIssue[] }>(`/admin/diagnostics/devices/${id}`);
  if (!d || !fresh) return <Loading error={error} />;
  return (
    <Stack>
      <div>
        <Text fw={700} fz="lg">{phone(d.info)}</Text>
        <Text size="sm" c="dimmed">{[d.info.os, d.info.appVersion && `app ${d.info.appVersion}`].filter(Boolean).join(' · ')}</Text>
        <Text size="xs" c="dimmed" mt={4}>First seen {ago(d.firstSeenAt)} · last check-in {ago(d.lastSeenAt)}</Text>
      </div>
      <Warnings info={d.info} />
      <Section title="Person">{d.user ? <UserCell user={d.user} /> : <Text size="sm" c="dimmed">Never signed in on this phone</Text>}</Section>
      <Section title={`Issues (${d.issues.length})`}>
        {d.issues.length ? (
          <Stack gap={6}>
            {d.issues.map(i => (
              <Group key={i.id} justify="space-between" wrap="nowrap" style={{ cursor: 'pointer' }} onClick={() => openIssue(i)}>
                <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                  <KindBadge kind={i.kind} />
                  <Text size="sm" truncate>{i.message}</Text>
                </Group>
                <Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{ago(i.at)}</Text>
              </Group>
            ))}
          </Stack>
        ) : <Text size="sm" c="dimmed">No issues from this phone</Text>}
      </Section>
      <Section title="Phone"><DeviceTable info={d.info} /></Section>
    </Stack>
  );
}

export default function Diagnostics() {
  const [params, setParams] = useSearchParams();
  const [days, setDays] = useState('7');
  const [tab, setTab] = useState<string | null>('issues');
  const [kind, setKind] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [fp, setFp] = useState<{ id: string; label: string } | null>(null);
  const [page, setPage] = useState(1);
  const [search] = useDebouncedValue(q.trim(), 300);
  const [issue, setIssue] = useState<AppIssue | null>(null);
  const deviceId = params.get('device');
  useEffect(() => setPage(1), [tab, kind, search, fp]);

  const sum = useApi<DiagnosticsSummary>(`/admin/diagnostics/summary?days=${days}`, 30_000);
  const qs = new URLSearchParams({ page: String(page), perPage: '25', ...(search && { q: search }) });
  if (tab === 'issues' && kind) qs.set('kind', kind);
  if (tab === 'issues' && fp) qs.set('fingerprint', fp.id);
  const issues = useApi<Page<AppIssue>>(tab === 'issues' ? `/admin/diagnostics/issues?${qs}` : null, 30_000);
  const devices = useApi<Page<AppDevice>>(tab === 'devices' ? `/admin/diagnostics/devices?${qs}` : null, 30_000);

  if (!sum.data) return <Loading error={sum.error} />;
  const s = sum.data;
  const count = (k: IssueKind) => s.byKind.find(b => b.name === k)?.value ?? 0;
  const span = days === '1' ? 'the last 24 hours' : `the last ${days} days`;
  const openDevice = (id: string) => { setIssue(null); setParams({ device: id }); };

  return (
    <>
      <PageHeader
        title="App diagnosis"
        subtitle="Crashes, freezes, audio failures and problem reports from the app, each with the phone it happened on. Kept for 60 days."
        actions={<SegmentedControl value={days} onChange={setDays} data={[{ value: '1', label: '24 h' }, { value: '7', label: '7 days' }, { value: '30', label: '30 days' }]} />}
      />

      <SimpleGrid cols={{ base: 1, xs: 2, lg: 4 }} mb="lg">
        <StatCard label="Crash-free phones" value={s.devices ? `${(s.crashFree * 100).toFixed(1)}%` : '—'} icon={<IconCircleCheck size={20} />} color="teal"
          hint={`of ${s.devices.toLocaleString('en-IN')} phones that opened the app in ${span}`} />
        <StatCard label="Phones with issues" value={s.affected.toLocaleString('en-IN')} icon={<IconDeviceMobile size={20} />} color="orange" hint={`any kind, in ${span}`} />
        <StatCard label="Crashes & freezes" value={(count('crash') + count('anr')).toLocaleString('en-IN')} icon={<IconBug size={20} />} color="red"
          hint={`${count('audio')} audio failures · ${count('error')} errors`} />
        <StatCard label="User reports" value={count('report').toLocaleString('en-IN')} icon={<IconMessageReport size={20} />} hint="sent from Help center" />
      </SimpleGrid>

      <Grid mb="lg">
        <Grid.Col span={{ base: 12, lg: 8 }}>
          <Card h="100%">
            <Text fw={700} mb="sm">Top issues</Text>
            {s.issues.length ? (
              <Table highlightOnHover verticalSpacing="xs">
                <Table.Thead>
                  <Table.Tr><Table.Th>Issue</Table.Th><Table.Th ta="right">Times</Table.Th><Table.Th ta="right">Phones</Table.Th><Table.Th>Last</Table.Th></Table.Tr>
                </Table.Thead>
                <Table.Tbody>
                  {s.issues.map(i => (
                    <Table.Tr key={i.fingerprint} style={{ cursor: 'pointer' }} onClick={() => { setTab('issues'); setKind(null); setFp({ id: i.fingerprint, label: i.message }); }}>
                      <Table.Td>
                        <Group gap="xs" wrap="nowrap"><KindBadge kind={i.kind} /><Text size="sm" lineClamp={1}>{i.message}</Text></Group>
                      </Table.Td>
                      <Table.Td ta="right" fw={600}>{i.count}</Table.Td>
                      <Table.Td ta="right">{i.devices}</Table.Td>
                      <Table.Td><Text size="xs" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{ago(i.lastAt)}{i.appVersion ? ` · v${i.appVersion}` : ''}</Text></Table.Td>
                    </Table.Tr>
                  ))}
                </Table.Tbody>
              </Table>
            ) : <Empty>No issues in {span} 🎉</Empty>}
          </Card>
        </Grid.Col>
        <Grid.Col span={{ base: 12, lg: 4 }}>
          <Card h="100%">
            <Tabs defaultValue="phone">
              <Tabs.List mb="md">
                <Tabs.Tab value="phone">Phone</Tabs.Tab>
                <Tabs.Tab value="os">Android</Tabs.Tab>
                <Tabs.Tab value="app">App version</Tabs.Tab>
              </Tabs.List>
              {([['phone', s.byPhone], ['os', s.byOs], ['app', s.byApp]] as const).map(([v, data]) => (
                <Tabs.Panel key={v} value={v}>{data.length ? <RankBars data={data} color="red.6" /> : <Empty>Nothing yet</Empty>}</Tabs.Panel>
              ))}
            </Tabs>
          </Card>
        </Grid.Col>
      </Grid>

      <Tabs value={tab} onChange={setTab}>
        <Group justify="space-between" mb="md" wrap="wrap">
          <Tabs.List>
            <Tabs.Tab value="issues">Issues</Tabs.Tab>
            <Tabs.Tab value="devices">Phones</Tabs.Tab>
          </Tabs.List>
          <Group gap="xs">
            {tab === 'issues' && fp && (
              <Badge size="lg" variant="light" tt="none" maw={260} rightSection={<CloseButton size="xs" onClick={() => setFp(null)} aria-label="Show all issues" />}>
                <Text size="xs" truncate>{fp.label}</Text>
              </Badge>
            )}
            {tab === 'issues' && (
              <Select placeholder="All kinds" clearable w={160} value={kind} onChange={setKind}
                data={Object.entries(KIND).map(([value, k]) => ({ value, label: k.label }))} />
            )}
            <TextInput w={260} leftSection={<IconSearch size={16} />} value={q} onChange={e => setQ(e.currentTarget.value)}
              placeholder={tab === 'issues' ? 'Message, phone model or app version' : 'Phone model, or the person’s name / number'} />
          </Group>
        </Group>
      </Tabs>

      {tab === 'issues' ? (
        <DataTable<AppIssue>
          withTableBorder borderRadius="lg" highlightOnHover verticalSpacing="sm" minHeight={260}
          fetching={!issues.data && !issues.error}
          records={issues.data?.items ?? []}
          totalRecords={issues.data?.total ?? 0} recordsPerPage={25} page={page} onPageChange={setPage}
          onRowClick={({ record }) => setIssue(record)}
          noRecordsText={issues.error?.message ?? 'No issues'}
          columns={[
            { accessor: 'at', title: 'When', render: r => <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{ago(r.at)}</Text> },
            { accessor: 'kind', render: r => <KindBadge kind={r.kind} /> },
            { accessor: 'message', render: r => <Text size="sm" lineClamp={1} maw={380}>{r.message}</Text> },
            { accessor: 'phone', title: 'Phone', render: r => <Text size="sm">{phone(r.device)}</Text> },
            { accessor: 'os', title: 'OS', render: r => <Text size="sm">{String(r.device.os ?? '—')}</Text> },
            { accessor: 'app', title: 'App', render: r => <Text size="sm">{String(r.device.appVersion ?? '—')}</Text> },
            { accessor: 'user', title: 'Person', render: r => (r.user ? <UserCell user={r.user} /> : <Text size="sm" c="dimmed">Before sign-in</Text>) },
          ]}
        />
      ) : (
        <DataTable<AppDevice>
          withTableBorder borderRadius="lg" highlightOnHover verticalSpacing="sm" minHeight={260}
          fetching={!devices.data && !devices.error}
          records={devices.data?.items ?? []}
          totalRecords={devices.data?.total ?? 0} recordsPerPage={25} page={page} onPageChange={setPage}
          onRowClick={({ record }) => openDevice(record.id)}
          noRecordsText={devices.error?.message ?? 'No phones yet'}
          columns={[
            { accessor: 'phone', title: 'Phone', render: r => <Text size="sm" fw={600}>{phone(r.info)}</Text> },
            { accessor: 'os', title: 'OS', render: r => <Text size="sm">{String(r.info.os ?? '—')}</Text> },
            { accessor: 'app', title: 'App', render: r => <Text size="sm">{String(r.info.appVersion ?? '—')}</Text> },
            { accessor: 'user', title: 'Person', render: r => (r.user ? <UserCell user={r.user} /> : <Text size="sm" c="dimmed">Not signed in</Text>) },
            { accessor: 'issues', title: 'Issues', render: r => <Badge variant="light" color={r.issues ? 'red' : 'gray'}>{r.issues}</Badge> },
            { accessor: 'lastSeenAt', title: 'Last seen', render: r => <Text size="sm" c="dimmed" style={{ whiteSpace: 'nowrap' }}>{ago(r.lastSeenAt)}</Text> },
          ]}
        />
      )}

      <Drawer opened={!!issue} onClose={() => setIssue(null)} position="right" size="lg" title={<Text component="span" fw={700} fz="lg">Issue</Text>}>
        {issue && <IssueDrawer issue={issue} openDevice={openDevice} />}
      </Drawer>
      <Drawer opened={!!deviceId} onClose={() => setParams({})} position="right" size="lg" title={<Text component="span" fw={700} fz="lg">Phone</Text>}>
        {deviceId && <DeviceDrawer key={deviceId} id={deviceId} openIssue={i => { setParams({}); setIssue(i); }} />}
      </Drawer>
    </>
  );
}

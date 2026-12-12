import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  Affix, Alert, Badge, Button, Card, Divider, Drawer, Group, Paper, Select, Stack, Tabs, Text, Textarea, Transition,
} from '@mantine/core';
import { DataTable } from 'mantine-datatable';
import { IconBan, IconCheck, IconEye, IconMessageReport, IconMicrophone2, IconPlayerStop, IconX } from '@tabler/icons-react';
import { act, api, useApi } from '../data/api.ts';
import { REPORT_REASONS, type Page, type Report, type ReportDetail, type ReportStatus } from '../data/model.ts';
import { ago, displayName, Loading, openSanction, PageHeader, ReportBadge, stamp, UserCell } from '../ui';
import { endRoomDialog } from './Rooms';

const TABS: ReportStatus[] = ['open', 'reviewing', 'resolved', 'dismissed'];
const setReports = (ids: string[], status: ReportStatus, resolution?: string) =>
  act(api('/admin/reports', { method: 'PATCH', body: { ids, status, resolution } }), `${ids.length > 1 ? `${ids.length} reports` : 'Report'} marked ${status}`);

function ReportDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: report, error, fresh } = useApi<ReportDetail>(`/admin/reports/${id}`);
  const [note, setNote] = useState('');
  if (!report || !fresh) return <Loading error={error} />;

  const host = report.target;
  const done = report.status === 'resolved' || report.status === 'dismissed';
  const resolve = (resolution: string) => setReports([report.id], 'resolved', [resolution, note.trim()].filter(Boolean).join(' · '));

  return (
    <Stack>
      <Group justify="space-between">
        <Badge size="lg" color="red" variant="light" tt="none">{REPORT_REASONS[report.reason]}</Badge>
        <Select
          size="xs" w={130} allowDeselect={false} aria-label="Report status"
          data={TABS.map(t => ({ value: t, label: t[0].toUpperCase() + t.slice(1) }))}
          value={report.status}
          onChange={v => v && setReports([report.id], v as ReportStatus, note.trim() || undefined)}
        />
      </Group>
      <Text size="xs" c="dimmed">Filed {stamp(report.createdAt)} ({ago(report.createdAt)})</Text>
      {report.details && <Text size="sm" style={{ whiteSpace: 'pre-wrap' }}>“{report.details}”</Text>}

      <Card p="md" withBorder>
        <Group justify="space-between" wrap="nowrap">
          <div style={{ minWidth: 0 }}>
            <Text size="xs" c="dimmed" fw={700} tt="uppercase">Room</Text>
            <Text fw={600} lineClamp={2}>{report.room.title}</Text>
            <Text size="xs" c="dimmed">
              {report.room.status === 'live' ? `Live now · ${report.listeners} in the room` : `Ended ${ago(report.roomEndedAt ?? report.roomStartedAt)}`}
            </Text>
          </div>
          <Button size="xs" variant="light" component={Link} to={`/admin/rooms/${report.roomId}`} leftSection={<IconMicrophone2 size={14} />}>Monitor</Button>
        </Group>
      </Card>

      <Card p="md" withBorder>
        <Text size="xs" c="dimmed" fw={700} tt="uppercase" mb={6}>Reported host</Text>
        <UserCell user={host} />
        <Badge mt="xs" variant="light" color={report.priorOnTarget.length > 2 ? 'red' : 'gray'}>
          {report.priorOnTarget.length} other report{report.priorOnTarget.length === 1 ? '' : 's'}
        </Badge>
      </Card>

      <Card p="md" withBorder>
        <Text size="xs" c="dimmed" fw={700} tt="uppercase" mb={6}>Reporter</Text>
        <UserCell user={report.reporter} />
        <Text size="xs" c="dimmed" mt="xs">Has filed {report.byReporter} report{report.byReporter === 1 ? '' : 's'} in total</Text>
      </Card>

      {done ? (
        <Alert color={report.status === 'resolved' ? 'teal' : 'gray'} title={report.status === 'resolved' ? 'Resolved' : 'Dismissed'}>
          {[report.resolution, report.handledBy, report.handledAt && ago(report.handledAt)].filter(Boolean).join(' · ')}
          <Button mt="sm" size="xs" variant="default" display="block" onClick={() => setReports([report.id], 'open', 'Reopened')}>Reopen</Button>
        </Alert>
      ) : (
        <>
          <Divider label="Take action" labelPosition="left" />
          <Textarea placeholder="Note for the audit log (optional)" autosize minRows={2} maxLength={250} value={note} onChange={e => setNote(e.currentTarget.value)} />
          {report.status === 'open' && (
            <Button variant="light" color="yellow" leftSection={<IconEye size={16} />} onClick={() => setReports([report.id], 'reviewing', 'Picked up for review')}>
              Mark as reviewing
            </Button>
          )}
          <Group grow>
            <Button variant="default" leftSection={<IconMessageReport size={16} />}
              onClick={async () => {
                const ok = await act(api(`/admin/users/${report.targetId}/push`, {
                  body: { title: 'A note from the Orier team', body: 'Your room was reported for breaking community guidelines. Please review the Terms before hosting again.' },
                }));
                if (ok) resolve('Warned host');
              }}>
              Warn host
            </Button>
            <Button variant="default" color="red" leftSection={<IconPlayerStop size={16} />} disabled={report.room.status !== 'live'}
              onClick={() => endRoomDialog({ id: report.roomId, title: report.room.title, listeners: report.listeners }, `Report: ${REPORT_REASONS[report.reason]}`, () => resolve('Room ended'))}>
              End room
            </Button>
          </Group>
          <Button variant="light" color="red" leftSection={<IconBan size={16} />}
            onClick={() => openSanction('ban', displayName(host), async (_, reason) => {
              if (await act(api('/admin/users/actions', { body: { ids: [report.targetId], action: 'ban', reason } }))) resolve('Host banned');
            })}>
            Ban host
          </Button>
          <Button variant="subtle" color="gray" leftSection={<IconX size={16} />}
            onClick={() => setReports([report.id], 'dismissed', note.trim() || 'No violation found').then(ok => ok && onClose())}>
            Dismiss · no violation
          </Button>
        </>
      )}
    </Stack>
  );
}

export default function Reports() {
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<ReportStatus>('open');
  const [reason, setReason] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Report[]>([]);
  const openId = params.get('id');
  useEffect(() => { setPage(1); setSelected([]); }, [tab, reason]);

  const counts = useApi<Record<ReportStatus, number>>('/admin/reports/counts', 10_000).data;
  const list = useApi<Page<Report>>(`/admin/reports?status=${tab}${reason ? `&reason=${reason}` : ''}&page=${page}&perPage=25`, 10_000);
  const rows = list.data?.items ?? [];
  const sel = selected.filter(s => rows.some(r => r.id === s.id)).map(s => s.id);

  return (
    <>
      <PageHeader title="Reports" subtitle="Room reports from the app’s “Report room” sheet. The queue refreshes every few seconds." />
      <Tabs value={tab} onChange={v => setTab(v as ReportStatus)}>
        <Group justify="space-between" mb="md" wrap="wrap">
          <Tabs.List>
            {TABS.map(t => (
              <Tabs.Tab key={t} value={t} rightSection={counts && <Badge size="sm" variant={t === 'open' && counts.open ? 'filled' : 'light'} color={t === 'open' ? 'red' : 'gray'}>{counts[t]}</Badge>}>
                {t[0].toUpperCase() + t.slice(1)}
              </Tabs.Tab>
            ))}
          </Tabs.List>
          <Select placeholder="All reasons" clearable value={reason} onChange={setReason} w={240}
            data={Object.entries(REPORT_REASONS).map(([value, label]) => ({ value, label }))} />
        </Group>
      </Tabs>

      <DataTable<Report>
        withTableBorder
        borderRadius="lg"
        highlightOnHover
        verticalSpacing="sm"
        minHeight={260}
        fetching={!list.data && !list.error}
        records={rows}
        totalRecords={list.data?.total ?? 0}
        recordsPerPage={25}
        page={page}
        onPageChange={setPage}
        selectedRecords={selected}
        onSelectedRecordsChange={setSelected}
        onRowClick={({ record }) => setParams({ id: record.id })}
        noRecordsText={list.error?.message ?? (tab === 'open' ? 'Queue is clear 🎉' : 'Nothing here')}
        columns={[
          { accessor: 'reason', render: r => <Text size="sm" fw={600}>{REPORT_REASONS[r.reason]}</Text> },
          { accessor: 'room', title: 'Room', render: r => <Text size="sm" lineClamp={1} maw={260}>{r.room.title}</Text> },
          { accessor: 'target', title: 'Host', render: r => <UserCell user={r.target} /> },
          { accessor: 'reporter', title: 'Reporter', render: r => <Text size="sm">{displayName(r.reporter)}</Text> },
          { accessor: 'createdAt', title: 'Filed', render: r => <Text size="sm" c="dimmed">{ago(r.createdAt)}</Text> },
          { accessor: 'status', render: r => <ReportBadge status={r.status} /> },
          ...(tab === 'resolved' || tab === 'dismissed'
            ? [{ accessor: 'resolution', render: (r: Report) => <Text size="sm" c="dimmed" lineClamp={1}>{[r.resolution, r.handledBy].filter(Boolean).join(' · ')}</Text> }]
            : []),
        ]}
      />

      <Drawer opened={!!openId} onClose={() => setParams({})} position="right" size="md" title={<Text component="span" fw={700} fz="lg">Report</Text>}>
        {openId && <ReportDrawer key={openId} id={openId} onClose={() => setParams({})} />}
      </Drawer>

      <Affix position={{ bottom: 24, left: '50%' }} style={{ transform: 'translateX(-50%)' }}>
        <Transition mounted={sel.length > 0 && (tab === 'open' || tab === 'reviewing')} transition="slide-up">
          {style => (
            <Paper style={style} shadow="xl" withBorder p="sm" radius="xl">
              <Group gap="xs" wrap="nowrap">
                <Text size="sm" fw={600} px="xs">{sel.length} selected</Text>
                {tab === 'open' && <Button size="xs" variant="light" color="yellow" leftSection={<IconEye size={14} />} onClick={() => { setReports(sel, 'reviewing', 'Picked up for review'); setSelected([]); }}>Reviewing</Button>}
                <Button size="xs" variant="light" color="gray" leftSection={<IconCheck size={14} />} onClick={() => { setReports(sel, 'dismissed', 'No violation found'); setSelected([]); }}>Dismiss</Button>
                <Button size="xs" variant="subtle" color="gray" onClick={() => setSelected([])}>Clear</Button>
              </Group>
            </Paper>
          )}
        </Transition>
      </Affix>
    </>
  );
}

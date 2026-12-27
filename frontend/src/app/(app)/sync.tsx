import { ArrowDownToLine, CloudUpload, GitCompareArrows, RefreshCw, RotateCcw, Undo2, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { fieldName, fieldValue } from '@/core/fields';
import { formatDateTime, timeAgo } from '@/core/format';
import type { Attachment, OutboxRow } from '@/core/types';
import { CardRow, When } from '@/features/records/Bits';
import { SpinningIcon, useSyncSummary } from '@/features/shell/SyncPill';
import { useApp, useServices, useSyncState } from '@/state/app';
import { errorText, useQuery, useSticky } from '@/state/hooks';
import { Badge, TONES } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Dialog } from '@/ui/Overlay';
import { EmptyState, Page, Panel } from '@/ui/Page';
import { Segments } from '@/ui/Segments';
import { Table } from '@/ui/Table';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

interface HistoryRow { id: number; started_at: string; finished_at: string; outcome: string; sent: number; received: number; photos: number; conflicts: number; failed: number; message: string | null }
type Photo = Attachment & { batch_code: string | null };

const EXPLAIN: Record<string, string> = {
  online: 'Everything on this device is also on the server.',
  offline: 'You can keep working. Your entries are stored on this device and are sent when the connection returns.',
  synchronizing: 'Sending your entries and fetching what others changed.',
  pending: 'These entries are stored on this device and are sent shortly.',
  failed: 'The server did not accept some entries. Review them below.',
  conflict: 'Someone else changed the same record. Choose which version to keep.',
  signed_out: 'Sign in again to send your entries.',
};
const VERB: Record<string, string> = { create: 'New', update: 'Change', delete: 'Deletion', dispatch: 'Dispatch', deliver: 'Delivery', cancel: 'Cancellation' };

export default function SyncScreen() {
  const { sync, store, db } = useServices();
  const { online } = useApp();
  const state = useSyncState();
  const summary = useSyncSummary();
  const { toast, confirm } = useFeedback();
  const { medium } = useLayout();
  const [tab, setTab] = useSticky<'queue' | 'history'>('sync.tab', 'queue');
  const [compare, setCompare] = useState<OutboxRow | null>(null);
  const [busy, setBusy] = useState(false);
  const { data } = useQuery(async (d) => ({
    queue: await d.all<OutboxRow>("SELECT * FROM outbox ORDER BY CASE status WHEN 'conflict' THEN 0 WHEN 'failed' THEN 1 ELSE 2 END, id"),
    photos: await d.all<Photo>("SELECT a.*, NULL AS batch_code FROM attachments a WHERE a.server_id IS NULL AND a.deleted_at IS NULL AND a.sync_status IN ('pending', 'failed') ORDER BY a.captured_at"),
    history: await d.all<HistoryRow>('SELECT * FROM sync_history ORDER BY id DESC LIMIT 100'),
    last: await d.getMeta('last_sync'),
  }));
  const queue = data?.queue ?? [];
  const photos = data?.photos ?? [];

  const discard = async (op: OutboxRow) => {
    const answer = await confirm({ title: 'Discard this entry?', subject: op.label, message: op.action === 'create' ? 'It was never accepted by the server and is removed from this device, with anything that depends on it.' : 'The record goes back to how it was before your change.', confirmLabel: 'Discard', cancelLabel: 'Keep it', danger: true });
    if (answer === null) return;
    await store.discard(op.id).then(() => toast('success', 'Entry discarded'), (error) => toast('error', 'That did not work', errorText(error)));
  };
  const again = async (op: OutboxRow) => {
    await store.retry(op.id);
    sync.schedule();
  };
  const againPhoto = async (photo: Photo) => {
    await db.write(() => db.run("UPDATE attachments SET sync_status = 'pending', sync_error = NULL, upload_attempts = 0 WHERE uuid = ?", [photo.uuid]));
    sync.schedule();
  };
  const dropPhoto = async (photo: Photo) => {
    if ((await confirm({ title: 'Discard this photo?', subject: `Taken ${formatDateTime(photo.captured_at)}`, message: 'It is removed from this device and was never uploaded.', confirmLabel: 'Discard', danger: true })) === null) return;
    await db.write(() => db.run('DELETE FROM attachments WHERE uuid = ?', [photo.uuid]));
  };
  const keep = async (side: 'server' | 'client') => {
    setBusy(true);
    try {
      await sync.resolve(compare!, side);
      toast('success', side === 'client' ? 'Your version was kept' : 'The other version was kept');
      setCompare(null);
    } catch (error) {
      toast('error', 'The conflict was not resolved', errorText(error));
    } finally {
      setBusy(false);
    }
  };

  const look = TONES[summary.tone];
  return (
    <Page title="Synchronization" subtitle="Whether your work has reached the server.">
      <Panel>
        <View style={{ flexDirection: medium ? 'row' : 'column', alignItems: medium ? 'center' : 'stretch', gap: space.lg }}>
          <View style={{ flex: medium ? 1 : undefined, flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: look.back, alignItems: 'center', justifyContent: 'center' }}><SpinningIcon icon={summary.icon} spinning={summary.key === 'synchronizing'} size={24} tint={look.text} /></View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="heading">{summary.text}</Text>
              <Text tone="muted">{state.phase === 'error' && state.message ? state.message : EXPLAIN[summary.key]}</Text>
              <Text variant="small" tone="muted">{data?.last ? `Last completed ${timeAgo(data.last)}, ${formatDateTime(data.last)}` : 'Not completed yet on this device.'}</Text>
            </View>
          </View>
          <Button icon={RefreshCw} label="Synchronize now" busy={state.phase === 'syncing'} disabled={!online} onPress={() => void sync.sync()} />
        </View>
      </Panel>
      <Panel flush>
        <Segments value={tab} onChange={setTab} items={[{ value: 'queue', label: 'Not yet sent', count: queue.length + photos.length }, { value: 'history', label: 'History' }]} />
        {tab === 'queue' ? (
          queue.length + photos.length === 0 ? <EmptyState icon={ArrowDownToLine} title="Nothing is waiting" message="All your entries have been sent." /> : (
            <View>
              {queue.map((op) => (
                <View key={op.id} style={[styles.row, !medium && { flexDirection: 'column', alignItems: 'stretch' }]}>
                  <View style={{ flex: medium ? 1 : undefined, gap: 3 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                      <Text variant="strong">{op.label}</Text>
                      {op.status === 'conflict' ? <Badge tone="warning" icon={GitCompareArrows} text="Conflict" /> : op.status === 'failed' ? <Badge tone="danger" icon={XCircle} text="Not accepted" /> : <Badge tone="info" icon={CloudUpload} text={op.status === 'sending' ? 'Sending' : 'Waiting'} />}
                    </View>
                    <Text variant="small" tone="muted">{VERB[op.action] ?? 'Change'}, entered {formatDateTime(op.created_at)}</Text>
                    {op.error_message ? <Text variant="small" tone={op.status === 'failed' ? 'red' : 'text'}>{op.error_message}</Text> : null}
                  </View>
                  {op.status === 'conflict' ? <Button small icon={GitCompareArrows} label="Compare" onPress={() => setCompare(op)} /> : null}
                  {op.status === 'failed' ? <View style={{ flexDirection: 'row', gap: 8 }}><Button small kind="secondary" icon={RotateCcw} label="Try again" onPress={() => again(op)} /><Button small kind="ghost" icon={Undo2} label="Discard" onPress={() => discard(op)} /></View> : null}
                </View>
              ))}
              {photos.map((photo) => (
                <View key={photo.uuid} style={[styles.row, !medium && { flexDirection: 'column', alignItems: 'stretch' }]}>
                  <View style={{ flex: medium ? 1 : undefined, gap: 3 }}>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}><Text variant="strong">Photo of {photo.subject_type === 'inspections' ? 'an inspection' : 'handling'}</Text>{photo.sync_status === 'failed' ? <Badge tone="danger" icon={XCircle} text="Not accepted" /> : <Badge tone="info" icon={CloudUpload} text="Waiting" />}</View>
                    <Text variant="small" tone="muted">Taken {formatDateTime(photo.captured_at)}</Text>
                    {photo.sync_error ? <Text variant="small" tone="red">{photo.sync_error}</Text> : null}
                  </View>
                  {photo.sync_status === 'failed' ? <View style={{ flexDirection: 'row', gap: 8 }}><Button small kind="secondary" icon={RotateCcw} label="Try again" onPress={() => againPhoto(photo)} /><Button small kind="ghost" icon={Undo2} label="Discard" onPress={() => dropPhoto(photo)} /></View> : null}
                </View>
              ))}
            </View>
          )
        ) : (
          <Table<HistoryRow>
            name="sync.history"
            rows={data?.history ?? []}
            rowKey={(h) => String(h.id)}
            rowLabel={(h) => `Synchronization on ${formatDateTime(h.finished_at)}`}
            columns={[
              { key: 'at', title: 'Finished', flex: 1.2, cell: (h) => <When at={h.finished_at} /> },
              { key: 'outcome', title: 'Outcome', flex: 1.2, cell: (h) => <Outcome row={h} /> },
              { key: 'sent', title: 'Sent', align: 'right', cell: (h) => h.sent },
              { key: 'photos', title: 'Photos', align: 'right', cell: (h) => h.photos },
              { key: 'received', title: 'Received', align: 'right', cell: (h) => h.received },
              { key: 'conflicts', title: 'Conflicts', align: 'right', cell: (h) => h.conflicts },
              { key: 'failed', title: 'Not accepted', align: 'right', cell: (h) => h.failed },
            ]}
            card={(h) => <CardRow title={formatDateTime(h.finished_at)} badge={<Outcome row={h} />} lines={[`${h.sent} sent, ${h.received} received`, h.message]} />}
            empty={<EmptyState title="No history yet" />}
          />
        )}
      </Panel>
      {compare ? <Compare op={compare} busy={busy} onClose={() => setCompare(null)} onKeep={keep} /> : null}
    </Page>
  );
}

function Outcome({ row }: { row: HistoryRow }) {
  if (row.outcome === 'failed') return <Badge tone="neutral" text="Interrupted" />;
  return row.failed ? <Badge tone="danger" text="Some not accepted" /> : row.conflicts ? <Badge tone="warning" text="With conflicts" /> : <Badge tone="success" text="Completed" />;
}

/** Both versions side by side, only where they differ. Nothing is overwritten until someone chooses. */
function Compare({ op, busy, onClose, onKeep }: { op: OutboxRow; busy: boolean; onClose: () => void; onKeep: (side: 'server' | 'client') => void }) {
  const { data } = useQuery(async (db) => {
    const mine = JSON.parse(op.payload) as Record<string, unknown>;
    const theirs = op.server_snapshot ? (JSON.parse(op.server_snapshot) as Record<string, unknown>) : null;
    const same = (a: unknown, b: unknown) => String(typeof a === 'boolean' ? Number(a) : (a ?? '')) === String(typeof b === 'boolean' ? Number(b) : (b ?? ''));
    const rows = await Promise.all(Object.keys(mine).filter((key) => theirs && key in theirs && !same(mine[key], theirs[key])).map(async (key) => ({ key, mine: await fieldValue(db, key, mine[key]), theirs: await fieldValue(db, key, theirs![key]) })));
    return { rows, deleted: Boolean(theirs?.deleted_at) };
  }, [op.id]);
  const removing = op.action === 'delete';
  return (
    <Dialog open onClose={onClose} title="Two versions of one record" description={op.label} width={680} footer={<><Button kind="secondary" label="Keep the other version" busy={busy} onPress={() => onKeep('server')} /><Button label="Keep my version" busy={busy} onPress={() => onKeep('client')} /></>}>
      <Text>{removing ? 'You deleted this record while someone else changed it.' : data?.deleted ? 'Someone deleted this record while you changed it.' : 'Someone changed this record after you last received it. Choose which version to keep. The other one stays in the audit log.'}</Text>
      {data === undefined ? <ActivityIndicator color={color.teal} /> : data.rows.length ? (
        <View style={styles.compare}>
          <View style={[styles.line, { backgroundColor: color.sunken }]}><Text variant="smallStrong" tone="muted" style={styles.third}>Detail</Text><Text variant="smallStrong" tone="muted" style={styles.third}>Mine</Text><Text variant="smallStrong" tone="muted" style={styles.third}>Other</Text></View>
          {data.rows.map((row) => <View key={row.key} style={[styles.line, { borderTopWidth: 1, borderTopColor: color.line }]}><Text variant="small" tone="muted" style={styles.third}>{fieldName(row.key)}</Text><Text variant="label" style={styles.third}>{row.mine}</Text><Text variant="label" style={styles.third}>{row.theirs}</Text></View>)}
        </View>
      ) : removing || data.deleted ? null : <Text variant="small" tone="muted">Both versions now hold the same values, so either choice gives the same result.</Text>}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingHorizontal: space.lg, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: color.line },
  compare: { borderWidth: 1, borderColor: color.line, borderRadius: radius.md, overflow: 'hidden' },
  line: { flexDirection: 'row', gap: 10, paddingHorizontal: 12, paddingVertical: 9 },
  third: { flex: 1 },
});

import { Redirect, useLocalSearchParams } from 'expo-router';
import { hasMoved } from '@/core/batches';
import { can } from '@/core/permissions';
import type { Batch } from '@/core/types';
import { BatchForm } from '@/features/batches/BatchForm';
import { useServices, useUser } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { EmptyState, Page, Skeleton } from '@/ui/Page';

export default function EditBatch() {
  const { uuid } = useLocalSearchParams<{ uuid: string }>();
  const { store } = useServices();
  const { role } = useUser();
  const { data } = useQuery(async () => ({ batch: await store.find<Batch>('catch_batches', uuid), locked: await hasMoved(store, uuid) }), [uuid]);
  if (!can(role, 'batches.write')) return <Redirect href="/batches" />;
  return (
    <Page narrow back={`/batches/${uuid}`} title={data?.batch ? `Edit ${data.batch.batch_code}` : 'Edit batch'}>
      {!data ? <Skeleton /> : data.batch ? <BatchForm batch={data.batch} locked={data.locked} /> : <EmptyState title="Batch not found" message="It may have been deleted." />}
    </Page>
  );
}

import { Redirect } from 'expo-router';
import { can } from '@/core/permissions';
import { BatchForm } from '@/features/batches/BatchForm';
import { useUser } from '@/state/app';
import { Page } from '@/ui/Page';

export default function NewBatch() {
  const { role } = useUser();
  if (!can(role, 'batches.write')) return <Redirect href="/batches" />;
  return <Page narrow back="/batches" title="Register a catch batch" subtitle="It gets a code and a QR label as soon as you save."><BatchForm batch={null} /></Page>;
}

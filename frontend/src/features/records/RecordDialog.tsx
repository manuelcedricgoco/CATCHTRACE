import { Pencil, Trash2 } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { SyncBadge } from '@/ui/Badge';
import { Button } from '@/ui/Button';
import { Dialog } from '@/ui/Overlay';
import { Details } from '@/ui/Page';
import { Text } from '@/ui/Text';
import type { BaseRecord } from '@/core/types';

interface Props { title: string; record: BaseRecord; badge?: ReactNode; items: [string, ReactNode][]; children?: ReactNode; onClose: () => void; onEdit?: () => void; onDelete?: () => void }

/** One simple record with what can be done to it. */
export function RecordDialog({ title, record, badge, items, children, onClose, onEdit, onDelete }: Props) {
  return (
    <Dialog open onClose={onClose} title={title} footer={onEdit || onDelete ? <>{onDelete ? <Button kind="ghost" icon={Trash2} label="Delete" onPress={onDelete} /> : null}{onEdit ? <Button icon={Pencil} label="Edit" onPress={onEdit} /> : null}</> : undefined}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>{badge}<SyncBadge status={record.sync_status} /></View>
      {record.sync_error ? <Text variant="small" tone="red">{record.sync_error}</Text> : null}
      <Details items={items} />
      {children}
    </Dialog>
  );
}

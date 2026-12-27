import type { ReactNode } from 'react';
import { Button } from '@/ui/Button';
import { FormError } from '@/ui/Field';
import { Dialog } from '@/ui/Overlay';
import { useCloseGuard } from './useSave';

interface Props { title: string; description?: string; dirty: boolean; busy: boolean; error?: string; onClose: () => void; onSave: () => void; saveLabel?: string; width?: number; children: ReactNode; extra?: ReactNode }

/** Short forms open over the list they belong to. Mount it only while open, so it always starts fresh. */
export function FormDialog({ title, description, dirty, busy, error, onClose, onSave, saveLabel = 'Save', width, children, extra }: Props) {
  const close = useCloseGuard(dirty, onClose);
  return (
    <Dialog open onClose={close} title={title} description={description} width={width} footer={<>{extra}<Button kind="secondary" label="Cancel" onPress={close} /><Button label={saveLabel} busy={busy} onPress={onSave} /></>}>
      <FormError message={error} />
      {children}
    </Dialog>
  );
}

import type { Entity } from '@/core/schema';
import type { BaseRecord } from '@/core/types';
import { useApp, useServices } from '@/state/app';
import { errorText } from '@/state/hooks';
import { useFeedback } from '@/ui/Feedback';

/** Tells people their work is stored, and where. */
export function useSaved() {
  const { online } = useApp();
  const { sync } = useServices();
  const { toast } = useFeedback();
  // The network can be fine while the server is not, so the last attempt counts too.
  return (message: string) => toast('success', message, online && sync.state.phase !== 'error' ? undefined : 'Stored on this device. It is sent when the server can be reached.');
}

export const blankToNull = <T extends Record<string, unknown>>(values: T): { [K in keyof T]: T[K] | null } =>
  Object.fromEntries(Object.entries(values).map(([k, v]) => [k, typeof v === 'string' ? v.trim() || null : v])) as { [K in keyof T]: T[K] | null };

/** Creates or updates a simple record and says so. */
export function useSaveRecord() {
  const { store } = useServices();
  const saved = useSaved();
  return async (entity: Entity, existing: BaseRecord | null, values: Record<string, unknown>, name: string): Promise<string> => {
    const clean = blankToNull(values);
    const uuid = existing ? (await store.update(entity, existing.uuid, clean, name), existing.uuid) : await store.create(entity, clean, name);
    saved(existing ? `${name} updated` : `${name} added`);
    return uuid;
  };
}

export function useRemoveRecord() {
  const { store } = useServices();
  const { confirm, toast } = useFeedback();
  return async (entity: Entity, record: BaseRecord, name: string, consequence: string): Promise<boolean> => {
    const answer = await confirm({ title: 'Delete this record?', subject: name, message: `${consequence} The deletion is kept in the audit log.`, confirmLabel: 'Delete', danger: true });
    if (answer === null) return false;
    try {
      await store.remove(entity, record.uuid, name);
      toast('success', `${name} deleted`);
      return true;
    } catch (error) {
      toast('error', 'It could not be deleted', errorText(error));
      return false;
    }
  };
}

/** Asks before closing a form that has unsaved entries. */
export function useCloseGuard(dirty: boolean, close: () => void) {
  const { confirm } = useFeedback();
  return async () => {
    if (!dirty || (await confirm({ title: 'Discard what you entered?', message: 'The form has not been saved.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true })) !== null) close();
  };
}

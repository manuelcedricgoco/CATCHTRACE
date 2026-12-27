import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, NetworkError } from '@/core/sync';
import type { LocalDatabase } from '@/core/database';
import { RuleError } from '@/core/types';
import { useServices } from './app';

export interface Query<T> { data: T | undefined; error: string | null; reload: () => void }

/** Reads from the local database and reads again whenever it changes, so screens are always current. */
export function useQuery<T>(read: (db: LocalDatabase) => Promise<T>, deps: unknown[] = []): Query<T> {
  const { db } = useServices();
  const [state, setState] = useState<{ data: T | undefined; error: string | null }>({ data: undefined, error: null });
  const [attempt, setAttempt] = useState(0);
  const latest = useRef(read);
  useEffect(() => {
    latest.current = read;
  });

  const key = `${attempt}|${JSON.stringify(deps)}`;
  useEffect(() => {
    let run = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = () => {
      const id = ++run;
      latest.current(db).then(
        (data) => id === run && setState({ data, error: null }),
        (error: Error) => id === run && setState((old) => ({ data: old.data, error: error.message })),
      );
    };
    load();
    // A sync writes many groups in a row. One refresh afterwards is enough.
    const stop = db.onChange(() => {
      clearTimeout(timer);
      timer = setTimeout(load, 60);
    });
    return () => {
      clearTimeout(timer);
      stop();
      run = -1; // Answers that arrive after this are ignored.
    };
  }, [db, key]);

  return { ...state, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

/** Reads from the server. For the few screens that need a connection, such as reports and accounts. */
export function useRemote<T>(request: () => Promise<T>, deps: unknown[] = []): Query<T> & { loading: boolean; offline: boolean } {
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}|${JSON.stringify(deps)}`;
  const [state, setState] = useState<{ data: T | undefined; error: string | null; offline: boolean; answered: string | null }>({ data: undefined, error: null, offline: false, answered: null });
  const latest = useRef(request);
  useEffect(() => {
    latest.current = request;
  });
  useEffect(() => {
    let current = true;
    latest.current().then(
      (data) => current && setState({ data, error: null, offline: false, answered: key }),
      (error) => current && setState((old) => ({ data: old.data, error: errorText(error), offline: error instanceof NetworkError, answered: key })),
    );
    return () => {
      current = false;
    };
  }, [key]);
  // Loading until the answer to the current question is in, not to an earlier one.
  return { data: state.data, error: state.error, offline: state.offline, loading: state.answered !== key, reload: useCallback(() => setAttempt((n) => n + 1), []) };
}

const memory = new Map<string, unknown>();

/** State that survives leaving a screen and coming back, such as the filters of a list. */
export function useSticky<T>(key: string, initial: T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(() => (memory.has(key) ? (memory.get(key) as T) : initial));
  return [value, useCallback((next: T) => {
    memory.set(key, next);
    setValue(next);
  }, [key])];
}

export function useDebounced<T>(value: T, ms = 250): T {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return settled;
}

/** Text for people. Technical details go to the console during development only. */
export function errorText(error: unknown): string {
  if (error instanceof RuleError || error instanceof ApiError) return error.message;
  if (error instanceof NetworkError) return 'The server could not be reached. Check your connection and try again.';
  if (__DEV__) console.error(error);
  return error instanceof Error && error.message ? error.message : 'Something went wrong. Try again.';
}

type Errors<T> = Partial<Record<keyof T | 'form', string>>;

/** Values, messages and submitting for one form. */
export function useForm<T extends object>(initial: T, validate: (values: T) => Errors<T>) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors<T>>({});
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);

  const set = <K extends keyof T>(key: K, value: T[K]) => {
    setDirty(true);
    setValues((old) => ({ ...old, [key]: value }));
    setErrors((old) => ({ ...old, [key]: undefined, form: undefined }));
  };

  /** Runs the action when everything is filled in. Returns whether it succeeded. */
  const submit = async (action: (values: T) => Promise<void>): Promise<boolean> => {
    if (busy) return false;
    const found = Object.fromEntries(Object.entries(validate(values)).filter(([, message]) => message)) as Errors<T>;
    setErrors(found);
    if (Object.keys(found).length) return false;
    setBusy(true);
    try {
      await action(values);
      setDirty(false);
      return true;
    } catch (error) {
      const fields: Errors<T> = {};
      if (error instanceof RuleError && error.field && error.field in values) fields[error.field as keyof T] = error.message;
      else if (error instanceof ApiError && error.errors) for (const [name, messages] of Object.entries(error.errors)) fields[(name in values ? name : 'form') as keyof T] = messages[0];
      else fields.form = errorText(error);
      setErrors(fields);
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { values, errors, busy, dirty, set, setValues, setErrors, submit };
}

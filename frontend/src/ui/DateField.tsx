import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, X } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { formatDate, formatDateTime, fromLocal, type LocalTime, monthName, pad, toLocal } from '@/core/format';
import { Button, IconButton, type PressState } from './Button';
import { Field, type FieldProps, useControlStyle } from './Field';
import { Popover } from './Overlay';
import { Text } from './Text';
import { color, radius, space, useLayout, type ViewRef } from './theme';

interface Props extends FieldProps {
  /** date: YYYY-MM-DD. datetime: ISO 8601 in UTC. Always shown in Philippine time. */
  mode: 'date' | 'datetime';
  value: string | null;
  onChange: (value: string | null) => void;
  min?: string;
  max?: string;
  placeholder?: string;
  clearable?: boolean;
  bare?: boolean;
}

const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
const dayKey = (t: Pick<LocalTime, 'year' | 'month' | 'day'>) => `${t.year}-${pad(t.month)}-${pad(t.day)}`;
const parse = (value: string): LocalTime => (value.length === 10 ? { year: +value.slice(0, 4), month: +value.slice(5, 7), day: +value.slice(8, 10), hour: 0, minute: 0 } : toLocal(value));

/** Calendar with direct month and year choice, and a time row for date-times. */
export function DateField({ label, required, hint, error, mode, value, onChange, min, max, placeholder, bare, clearable = !required }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<LocalTime>(() => parse(value ?? new Date().toISOString()));
  const [view, setView] = useState({ year: draft.year, month: draft.month });
  const [choosing, setChoosing] = useState<'day' | 'month' | 'year'>('day');
  const anchor = useRef<ViewRef>(null);
  const { medium } = useLayout();
  const control = useControlStyle();

  const [minDay, maxDay] = [min ? dayKey(parse(min)) : '', max ? dayKey(parse(max)) : '9999'];
  const today = dayKey(toLocal(new Date()));
  const show = () => {
    const start = parse(value ?? new Date().toISOString());
    setDraft(start);
    setView({ year: start.year, month: start.month });
    setChoosing('day');
    setOpen(true);
  };
  const commit = (t: LocalTime) => {
    if (mode === 'date') onChange(dayKey(t));
    else {
      const iso = fromLocal(t);
      onChange(max && iso > max ? max : min && iso < min ? min : iso);
    }
    setOpen(false);
  };
  const pickDay = (day: number) => {
    const next = { ...draft, ...view, day };
    setDraft(next);
    if (mode === 'date') commit(next);
  };
  const shift = (step: number) => {
    if (choosing === 'year') return setView({ ...view, year: view.year + step * 12 });
    if (choosing === 'month') return setView({ ...view, year: view.year + step });
    const index = view.year * 12 + view.month - 1 + step;
    setView({ year: Math.floor(index / 12), month: (index % 12) + 1 });
  };

  const first = new Date(Date.UTC(view.year, view.month - 1, 1)).getUTCDay();
  const count = new Date(Date.UTC(view.year, view.month, 0)).getUTCDate();
  const cells: (number | null)[] = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const firstYear = view.year - (view.year % 12);
  const outOfRange = mode === 'datetime' && ((max !== undefined && fromLocal(draft) > max) || (min !== undefined && fromLocal(draft) < min));

  const text = value ? (mode === 'date' ? formatDate(value) : formatDateTime(value)) : '';
  const trigger = (
    <View ref={anchor} collapsable={false} style={control(open, error)}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}${text ? `, ${text}` : ''}`} onPress={show} style={styles.trigger}>
        <CalendarDays size={18} color={color.muted} />
        <Text numberOfLines={1} style={{ flex: 1, fontSize: bare ? 15 : 16, color: value ? color.text : color.placeholder }}>{text || placeholder || (mode === 'date' ? 'Select date' : 'Select date and time')}</Text>
      </Pressable>
      {clearable && value ? <IconButton icon={X} label={`Clear ${label.toLowerCase()}`} size={16} onPress={() => onChange(null)} /> : null}
    </View>
  );

  const grid = (items: { key: number; text: string; selected: boolean; onPress: () => void }[]) => (
    <View style={styles.choices}>
      {items.map((item) => (
        <Pressable key={item.key} accessibilityRole="button" onPress={item.onPress} style={(state) => [styles.choice, (state as PressState).hovered && { backgroundColor: color.hover }, item.selected && { backgroundColor: color.teal }]}>
          <Text variant="label" style={{ color: item.selected ? '#FFFFFF' : color.text }}>{item.text}</Text>
        </Pressable>
      ))}
    </View>
  );

  return (
    <>
      {bare ? trigger : <Field label={label} required={required} hint={hint} error={error}>{trigger}</Field>}
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} title={label} width={316}>
        <View style={{ padding: medium ? 12 : 16, gap: space.md }}>
          <View style={styles.header}>
            <IconButton icon={ChevronLeft} label="Previous" onPress={() => shift(-1)} />
            <View style={{ flexDirection: 'row', gap: 2 }}>
              <HeaderButton text={monthName(view.month)} active={choosing === 'month'} onPress={() => setChoosing(choosing === 'month' ? 'day' : 'month')} />
              <HeaderButton text={String(view.year)} active={choosing === 'year'} onPress={() => setChoosing(choosing === 'year' ? 'day' : 'year')} />
            </View>
            <IconButton icon={ChevronRight} label="Next" onPress={() => shift(1)} />
          </View>

          {choosing === 'month' ? grid(Array.from({ length: 12 }, (_, i) => ({ key: i, text: monthName(i + 1).slice(0, 3), selected: view.month === i + 1, onPress: () => { setView({ ...view, month: i + 1 }); setChoosing('day'); } }))) : null}
          {choosing === 'year' ? grid(Array.from({ length: 12 }, (_, i) => ({ key: i, text: String(firstYear + i), selected: view.year === firstYear + i, onPress: () => { setView({ ...view, year: firstYear + i }); setChoosing('month'); } }))) : null}
          {choosing === 'day' ? (
            <View>
              <View style={styles.week}>{DAYS.map((d) => <View key={d} style={styles.cell}><Text variant="small" tone="muted">{d}</Text></View>)}</View>
              {Array.from({ length: cells.length / 7 }, (_, row) => (
                <View key={row} style={styles.week}>
                  {cells.slice(row * 7, row * 7 + 7).map((day, column) => {
                    if (day === null) return <View key={column} style={styles.cell} />;
                    const key = dayKey({ ...view, day });
                    const off = key < minDay || key > maxDay;
                    const selected = key === dayKey(draft) && (value !== null || mode === 'datetime');
                    return (
                      <Pressable key={column} accessibilityRole="button" accessibilityLabel={formatDate(key)} accessibilityState={{ selected, disabled: off }} disabled={off} onPress={() => pickDay(day)} style={(state) => [styles.cell, styles.day, { height: medium ? 36 : 44 }, (state as PressState).hovered && { backgroundColor: color.hover }, key === today && { borderColor: color.teal }, selected && { backgroundColor: color.teal }]}>
                        <Text variant={selected || key === today ? 'strong' : 'body'} style={{ color: off ? '#A6B4C1' : selected ? '#FFFFFF' : key === today ? color.teal : color.text }}>{day}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              ))}
            </View>
          ) : null}

          {mode === 'datetime' ? (
            <>
              <View style={styles.time}>
                <Text variant="label" tone="muted" style={{ flex: 1 }}>Time</Text>
                <Stepper label="Hour" text={String(draft.hour % 12 || 12)} onStep={(n) => setDraft({ ...draft, hour: (draft.hour + n + 24) % 24 })} />
                <Text variant="heading">:</Text>
                <Stepper label="Minute" text={pad(draft.minute)} onStep={(n) => setDraft({ ...draft, minute: (Math.round((draft.minute + n * 5) / 5) * 5 + 60) % 60 })} />
                <Pressable accessibilityRole="button" accessibilityLabel={draft.hour < 12 ? 'AM, change to PM' : 'PM, change to AM'} onPress={() => setDraft({ ...draft, hour: (draft.hour + 12) % 24 })} style={(state) => [styles.meridiem, (state as PressState).hovered && { backgroundColor: color.hover }]}>
                  <Text variant="strong" tone="teal">{draft.hour < 12 ? 'AM' : 'PM'}</Text>
                </Pressable>
              </View>
              {outOfRange ? <Text variant="small" tone="red">{max && fromLocal(draft) > max ? 'This time has not happened yet.' : `Choose a time after ${formatDateTime(min)}.`}</Text> : null}
              <View style={{ flexDirection: 'row', gap: space.sm }}>
                <Button kind="secondary" grow label="Now" onPress={() => commit(toLocal(new Date()))} />
                <Button grow label="Set" disabled={outOfRange} onPress={() => commit(draft)} />
              </View>
            </>
          ) : today >= minDay && today <= maxDay ? <Button kind="ghost" small label="Today" onPress={() => commit(toLocal(new Date()))} /> : null}
        </View>
      </Popover>
    </>
  );
}

function HeaderButton({ text, active, onPress }: { text: string; active: boolean; onPress: () => void }) {
  const Icon = active ? ChevronUp : ChevronDown;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${text}, change`} onPress={onPress} style={(state) => [styles.headerButton, ((state as PressState).hovered || active) && { backgroundColor: color.hover }]}>
      <Text variant="strong">{text}</Text>
      <Icon size={14} color={color.muted} />
    </Pressable>
  );
}

function Stepper({ label, text, onStep }: { label: string; text: string; onStep: (n: number) => void }) {
  return (
    <View style={styles.stepper} accessible={false}>
      <IconButton icon={ChevronUp} label={`${label} up`} size={16} onPress={() => onStep(1)} style={styles.step} />
      <Text variant="heading" accessibilityLabel={`${label} ${text}`}>{text}</Text>
      <IconButton icon={ChevronDown} label={`${label} down`} size={16} onPress={() => onStep(-1)} style={styles.step} />
    </View>
  );
}

const styles = StyleSheet.create({
  trigger: { flex: 1, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 12, borderRadius: radius.md },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  headerButton: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, minHeight: 36, borderRadius: radius.md },
  week: { flexDirection: 'row' },
  cell: { flex: 1, minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: radius.md, borderWidth: 1, borderColor: 'transparent' },
  choices: { flexDirection: 'row', flexWrap: 'wrap' },
  choice: { width: '33.33%', minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md },
  time: { flexDirection: 'row', alignItems: 'center', gap: space.sm, borderTopWidth: 1, borderTopColor: color.line, paddingTop: space.md },
  stepper: { alignItems: 'center', width: 44 },
  step: { height: 28, width: 44 },
  meridiem: { minWidth: 48, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, borderWidth: 1, borderColor: color.lineStrong },
});

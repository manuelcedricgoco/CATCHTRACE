import { Check, ChevronDown, Plus, X } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';
import type { PressState } from './Button';
import { IconButton } from './Button';
import { Field, type FieldProps, SearchField, useControlStyle } from './Field';
import { Popover } from './Overlay';
import { Text } from './Text';
import { color, isWeb, radius, space, useLayout, type ViewRef } from './theme';

export interface Option { value: string; label: string; detail?: string }

interface Props extends FieldProps {
  /** undefined while loading */
  options: Option[] | undefined;
  value: string | null;
  onChange: (value: string | null) => void;
  placeholder?: string;
  clearable?: boolean;
  disabled?: boolean;
  /** Shown when there is nothing to choose from at all. */
  emptyText?: string;
  /** Offers to add a new record from inside the list. */
  create?: { label: string; onPress: () => void };
  /** Only the control, for filter rows where the placeholder names the field. */
  bare?: boolean;
}

/** Searchable dropdown. Works with touch, mouse and keyboard (type, arrows, Enter, Escape). */
export function Select({ label, required, hint, error, options, value, onChange, placeholder = 'Select', clearable = !required, disabled, emptyText = 'Nothing to choose from yet.', create, bare }: Props) {
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [active, highlight] = useState(0);
  // Keys can arrive faster than the screen updates, so the position is also kept outside of state.
  const position = useRef(0);
  const setActive = (index: number) => {
    position.current = index;
    highlight(index);
  };
  const anchor = useRef<ViewRef>(null);
  const list = useRef<FlatList<Option>>(null);
  const { medium } = useLayout();
  const control = useControlStyle();

  const words = term.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (options ?? []).filter((o) => words.every((w) => `${o.label} ${o.detail ?? ''}`.toLowerCase().includes(w)));
  const selected = options?.find((o) => o.value === value);
  const searchable = (options?.length ?? 0) > 6;

  const show = () => {
    setTerm('');
    setActive(Math.max(0, (options ?? []).findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const pick = (option: Option) => {
    onChange(option.value);
    setOpen(false);
  };
  const onKey = (key: string) => {
    if (key === 'ArrowDown') setActive(Math.min(position.current + 1, matches.length - 1));
    else if (key === 'ArrowUp') setActive(Math.max(position.current - 1, 0));
    else if (key === 'Enter' && matches[position.current]) pick(matches[position.current]);
  };
  useEffect(() => {
    if (open && matches.length > 5 && active < matches.length) list.current?.scrollToIndex({ index: active, viewPosition: 0.5, animated: false });
    // Only follow the highlighted row, not every keystroke.
  }, [active, open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Short lists have no search box, so arrows, Enter and typing the first letters are read from the page.
  const keys = useRef(onKey);
  const jump = useRef((_text: string) => {});
  useEffect(() => {
    keys.current = onKey;
    jump.current = (text) => {
      const found = matches.findIndex((o) => o.label.toLowerCase().split(/[\s(.]+/).some((word) => word.startsWith(text)));
      if (found >= 0) setActive(found);
    };
  });
  useEffect(() => {
    if (!isWeb || !open || searchable) return;
    let typed = '';
    let reset: ReturnType<typeof setTimeout>;
    const listen = (event: KeyboardEvent) => {
      if (['ArrowDown', 'ArrowUp', 'Enter'].includes(event.key)) keys.current(event.key);
      else if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) {
        clearTimeout(reset);
        typed += event.key.toLowerCase();
        reset = setTimeout(() => { typed = ''; }, 700);
        jump.current(typed);
      } else return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('keydown', listen, true);
    return () => {
      clearTimeout(reset);
      window.removeEventListener('keydown', listen, true);
    };
  }, [open, searchable]);

  const trigger = (
    <View ref={anchor} collapsable={false} style={[control(open, error), disabled && { backgroundColor: color.hover }]}>
      <Pressable accessibilityRole="combobox" accessibilityLabel={`${label}${selected ? `, ${selected.label}` : ''}`} accessibilityState={{ expanded: open, disabled }} disabled={disabled} onPress={show} style={[styles.trigger, bare && !medium && { paddingHorizontal: 10, gap: 4 }]}>
        <Text numberOfLines={1} style={{ flex: 1, fontSize: bare ? 15 : 16, color: selected ? color.text : color.placeholder }}>{selected?.label ?? placeholder}</Text>
        {options === undefined ? <ActivityIndicator size="small" color={color.muted} /> : <ChevronDown size={18} color={color.muted} />}
      </Pressable>
      {clearable && value !== null && !disabled ? <IconButton icon={X} label={`Clear ${label.toLowerCase()}`} size={16} onPress={() => onChange(null)} /> : null}
    </View>
  );

  return (
    <>
      {bare ? trigger : <Field label={label} required={required} hint={hint} error={error}>{trigger}</Field>}
      <Popover open={open} onClose={() => setOpen(false)} anchor={anchor} title={label} width={300}>
        {/* Phones would cover the list with the keyboard, so there the user taps the search box first. */}
        {searchable ? <View style={styles.search}><SearchField autoFocus={medium} value={term} onChange={(text) => { setTerm(text); setActive(0); }} placeholder={`Search ${label.toLowerCase()}`} onKey={onKey} /></View> : null}
        <FlatList
          ref={list}
          data={matches}
          keyExtractor={(o) => o.value}
          keyboardShouldPersistTaps="handled"
          style={{ flexGrow: 0, flexShrink: 1, maxHeight: medium ? 280 : undefined }}
          onScrollToIndexFailed={() => {}}
          initialNumToRender={Math.max(20, active + 5)}
          accessibilityRole="list"
          renderItem={({ item, index }) => (
            <Pressable accessibilityRole="menuitem" accessibilityState={{ selected: item.value === value }} onPress={() => pick(item)} style={(state) => [styles.option, { minHeight: medium ? 42 : 52 }, ((state as PressState).hovered || state.pressed || (isWeb && medium && index === active)) && { backgroundColor: color.hover }]}>
              <View style={{ flex: 1 }}>
                <Text variant={item.value === value ? 'strong' : 'body'} numberOfLines={1}>{item.label}</Text>
                {item.detail ? <Text variant="small" tone="muted" numberOfLines={1}>{item.detail}</Text> : null}
              </View>
              {item.value === value ? <Check size={18} color={color.teal} strokeWidth={2.4} /> : null}
            </Pressable>
          )}
          ListEmptyComponent={
            <View style={styles.empty}>
              {options === undefined ? <><ActivityIndicator color={color.teal} /><Text variant="small" tone="muted">Loading</Text></> : <Text tone="muted" center>{options.length ? `No match for “${term.trim()}”.` : emptyText}</Text>}
            </View>
          }
        />
        {create ? (
          <Pressable accessibilityRole="button" onPress={() => { setOpen(false); create.onPress(); }} style={(state) => [styles.create, (state as PressState).hovered && { backgroundColor: color.hover }]}>
            <Plus size={18} color={color.teal} strokeWidth={2.4} />
            <Text variant="strong" tone="teal">{create.label}</Text>
          </Pressable>
        ) : null}
      </Popover>
    </>
  );
}

const styles = StyleSheet.create({
  trigger: { flex: 1, minWidth: 0, alignSelf: 'stretch', flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 12, borderRadius: radius.md },
  search: { padding: space.sm, borderBottomWidth: 1, borderBottomColor: color.line },
  option: { flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: 14, paddingVertical: 6 },
  empty: { alignItems: 'center', gap: space.sm, padding: space.xl },
  create: { flexDirection: 'row', alignItems: 'center', gap: space.sm, minHeight: 46, paddingHorizontal: 14, borderTopWidth: 1, borderTopColor: color.line },
});

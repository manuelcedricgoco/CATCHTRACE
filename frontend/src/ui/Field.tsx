import { CircleAlert, Eye, EyeOff, Search, X } from 'lucide-react-native';
import { type ReactNode, type Ref, useEffect, useId, useImperativeHandle, useRef, useState } from 'react';
import { type KeyboardTypeOptions, Pressable, StyleSheet, Switch as NativeSwitch, TextInput, type TextInputProps, View } from 'react-native';
import { IconButton } from './Button';
import { Text } from './Text';
import { color, font, type InputRef, isWeb, radius, space, TOUCH, useLayout } from './theme';

/** Dialogs fade in, and a browser will not focus a field it does not show yet, so this repeats until it does. */
function useWebFocus(input: { current: InputRef | null }, wanted?: boolean) {
  useEffect(() => {
    if (!isWeb || !wanted) return;
    let tries = 0;
    const timer = setInterval(() => {
      const chosen = document.activeElement;
      // Someone who already picked another field keeps it.
      if (!chosen?.matches('input, textarea')) input.current?.focus();
      if (document.activeElement?.matches('input, textarea') || ++tries > 100) clearInterval(timer);
    }, 30);
    return () => clearInterval(timer);
  }, [input, wanted]);
}

export interface FieldProps { label: string; required?: boolean; hint?: string; error?: string }

/** Label, input and message, in the same order everywhere. */
export function Field({ label, required, hint, error, id, children }: FieldProps & { id?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Text variant="label" nativeID={id}>{label}{required ? <Text variant="label" tone="red" accessibilityLabel=" required"> *</Text> : null}</Text>
      {children}
      {error ? (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'flex-start' }} role="alert">
          <CircleAlert size={15} color={color.red} style={{ marginTop: 2 }} />
          <Text variant="small" tone="red" style={{ flex: 1 }}>{error}</Text>
        </View>
      ) : hint ? <Text variant="small" tone="muted">{hint}</Text> : null}
    </View>
  );
}

export function useControlStyle() {
  const { wide } = useLayout();
  return (focused: boolean, error?: string) => [styles.control, { minHeight: wide ? 42 : TOUCH, borderColor: error ? color.red : focused ? color.teal : color.lineStrong }, focused && { boxShadow: `0 0 0 3px ${error ? color.redSoft : color.tealSoft}` }];
}

interface TextFieldProps extends FieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  disabled?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: TextInputProps['autoCapitalize'];
  autoComplete?: TextInputProps['autoComplete'];
  maxLength?: number;
  unit?: string;
  password?: boolean;
  onSubmit?: () => void;
  autoFocus?: boolean;
  inputRef?: Ref<InputRef>;
}

export function TextField({ label, required, hint, error, value, onChange, placeholder, multiline, disabled, keyboardType, autoCapitalize = 'sentences', autoComplete, maxLength = multiline ? 2000 : 150, unit, password, onSubmit, autoFocus, inputRef }: TextFieldProps) {
  const [focused, setFocused] = useState(false);
  const [shown, setShown] = useState(false);
  const id = useId();
  const control = useControlStyle();
  const input = useRef<InputRef>(null);
  useImperativeHandle(inputRef, () => input.current as InputRef);
  useWebFocus(input, autoFocus);
  return (
    <Field label={label} required={required} hint={hint} error={error} id={id}>
      <View style={[control(focused, error), multiline && { alignItems: 'flex-start' }, disabled && styles.disabled]}>
        <TextInput
          ref={input}
          accessibilityLabel={label}
          accessibilityLabelledBy={id}
          aria-required={required}
          aria-invalid={Boolean(error)}
          value={value}
          onChangeText={onChange}
          placeholder={placeholder}
          placeholderTextColor={color.placeholder}
          editable={!disabled}
          multiline={multiline}
          numberOfLines={multiline ? 3 : 1}
          keyboardType={keyboardType}
          autoCapitalize={password ? 'none' : autoCapitalize}
          autoCorrect={!password && keyboardType === undefined}
          autoComplete={autoComplete}
          secureTextEntry={password && !shown}
          maxLength={maxLength}
          autoFocus={autoFocus && !isWeb}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onSubmitEditing={multiline ? undefined : onSubmit}
          returnKeyType={onSubmit ? 'go' : undefined}
          style={[styles.input, multiline && styles.multiline, isWeb && ({ outlineStyle: 'none' } as object)]}
        />
        {unit ? <Text variant="label" tone="muted" style={{ paddingRight: 12 }}>{unit}</Text> : null}
        {password ? <IconButton icon={shown ? EyeOff : Eye} label={shown ? 'Hide password' : 'Show password'} onPress={() => setShown(!shown)} style={{ height: '100%', maxHeight: 44 }} /> : null}
      </View>
    </Field>
  );
}

/** Keeps the text as typed. Use parseNumber when submitting. */
export function NumberField(props: Omit<TextFieldProps, 'keyboardType' | 'multiline' | 'password'> & { negative?: boolean }) {
  const { negative, onChange, ...rest } = props;
  const clean = (text: string) => {
    const digits = text.replace(/,/g, '').replace(negative ? /[^0-9.-]/g : /[^0-9.]/g, '').replace(/(?!^)-/g, '');
    const [whole, ...fraction] = digits.split('.');
    onChange(fraction.length ? `${whole}.${fraction.join('')}` : whole);
  };
  // iPhone's decimal pad has no minus key.
  return <TextField {...rest} onChange={clean} keyboardType={negative ? 'numbers-and-punctuation' : 'decimal-pad'} maxLength={rest.maxLength ?? 14} />;
}

export const parseNumber = (text: string): number | null => {
  const value = Number(text);
  return text.trim() === '' || !Number.isFinite(value) ? null : value;
};

export function SearchField({ value, onChange, placeholder, autoFocus, onKey }: { value: string; onChange: (value: string) => void; placeholder: string; autoFocus?: boolean; onKey?: (key: string) => void }) {
  const [focused, setFocused] = useState(false);
  const control = useControlStyle();
  const input = useRef<InputRef>(null);
  useWebFocus(input, autoFocus);
  return (
    <View style={[control(focused), { paddingLeft: 12 }]}>
      <Search size={18} color={color.muted} />
      <TextInput
        ref={input}
        accessibilityLabel={placeholder}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={color.placeholder}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus={autoFocus && !isWeb}
        inputMode="search"
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onKeyPress={(event) => onKey?.(event.nativeEvent.key)}
        style={[styles.input, { paddingLeft: 8 }, isWeb && ({ outlineStyle: 'none' } as object)]}
      />
      {value ? <IconButton icon={X} label="Clear search" size={16} onPress={() => onChange('')} /> : null}
    </View>
  );
}

export function SwitchField({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (value: boolean) => void }) {
  return (
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: value }} accessibilityLabel={label} onPress={() => onChange(!value)} style={styles.switch}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="label">{label}</Text>
        {hint ? <Text variant="small" tone="muted">{hint}</Text> : null}
      </View>
      <View pointerEvents="none">
        <NativeSwitch value={value} focusable={false} trackColor={{ true: color.teal, false: color.lineStrong }} thumbColor="#FFFFFF" {...(isWeb ? ({ activeThumbColor: '#FFFFFF' } as object) : null)} />
      </View>
    </Pressable>
  );
}

/** A few choices that fit side by side. */
export function Choice<T extends string>({ label, required, hint, error, options, value, onChange }: FieldProps & { options: { value: T; label: string }[]; value: T | null; onChange: (value: T) => void }) {
  return (
    <Field label={label} required={required} hint={hint} error={error}>
      <View accessibilityRole="radiogroup" style={styles.choices}>
        {options.map((option) => {
          const selected = option.value === value;
          return (
            <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }} accessibilityLabel={option.label} onPress={() => onChange(option.value)} style={[styles.choice, { borderColor: selected ? color.teal : error ? color.red : color.lineStrong, backgroundColor: selected ? color.tealSoft : color.surface }]}>
              <Text variant="label" center style={{ color: selected ? color.tealDark : color.text }}>{option.label}</Text>
            </Pressable>
          );
        })}
      </View>
    </Field>
  );
}

/** Two columns when there is room. */
export function FormRow({ children }: { children: ReactNode }) {
  const { medium } = useLayout();
  const items = (Array.isArray(children) ? children : [children]).filter(Boolean) as ReactNode[];
  return <View style={{ flexDirection: medium ? 'row' : 'column', gap: space.lg }}>{items.map((child, index) => <View key={index} style={medium ? { flex: 1, minWidth: 0 } : undefined}>{child}</View>)}</View>;
}

export function FormError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <View role="alert" style={styles.formError}>
      <CircleAlert size={18} color={color.red} />
      <Text variant="label" tone="red" style={{ flex: 1 }}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  control: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: radius.md, backgroundColor: color.surface },
  disabled: { backgroundColor: color.hover },
  input: { flex: 1, minWidth: 0, alignSelf: 'stretch', paddingHorizontal: 12, paddingVertical: 0, fontFamily: font.regular, fontSize: 16, color: color.text },
  multiline: { minHeight: 84, paddingVertical: 10, textAlignVertical: 'top', lineHeight: 22 },
  switch: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: TOUCH },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  choice: { flexGrow: 1, flexBasis: 96, minHeight: 44, paddingHorizontal: 10, justifyContent: 'center', borderWidth: 1, borderRadius: radius.md },
  formError: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', padding: space.md, borderRadius: radius.md, backgroundColor: color.redSoft },
});

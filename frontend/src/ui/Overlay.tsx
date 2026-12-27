import { X } from 'lucide-react-native';
import { type ReactNode, type RefObject, useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, ReduceMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton } from './Button';
import { Text } from './Text';
import { color, floating, radius, space, useLayout, type ViewRef } from './theme';

const fade = FadeIn.duration(140).reduceMotion(ReduceMotion.System);
const rise = FadeInDown.duration(180).reduceMotion(ReduceMotion.System);

interface DialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  footer?: ReactNode;
  width?: number;
  role?: 'dialog' | 'alertdialog';
}

/** Centred on wide screens, a bottom sheet on phones where thumbs reach. */
export function Dialog({ open, onClose, title, description, children, footer, width = 560, role = 'dialog' }: DialogProps) {
  const { medium, height } = useLayout();
  const insets = useSafeAreaInsets();
  // The browser stacks layers in the order they are created, so a closed dialog must not hold one: a question asked from
  // inside a form would otherwise open behind it.
  if (!open) return null;
  return (
    <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        <Animated.View entering={fade} style={[styles.backdrop, medium ? styles.center : styles.bottom]}>
          <Pressable accessibilityLabel="Close" focusable={false} style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View entering={rise} role={role} aria-modal aria-label={title} style={[styles.panel, floating, medium ? { width, maxWidth: '92%', maxHeight: height * 0.9, borderRadius: radius.lg } : { width: '100%', maxHeight: height - insets.top - 24, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingBottom: insets.bottom }]}>
            <View style={styles.head}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="heading">{title}</Text>
                {description ? <Text variant="small" tone="muted">{description}</Text> : null}
              </View>
              <IconButton icon={X} label="Close" onPress={onClose} style={{ marginRight: -8, marginTop: -6 }} />
            </View>
            {children ? <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">{children}</ScrollView> : null}
            {footer ? <View style={[styles.foot, !medium && { flexDirection: 'column-reverse' }]}>{footer}</View> : null}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

interface PopoverProps { open: boolean; onClose: () => void; anchor: RefObject<ViewRef | null>; title: string; children: ReactNode; width?: number }

/** Opens next to its field on wide screens and as a bottom sheet on phones. */
export function Popover({ open, ...props }: PopoverProps) {
  // Mounted only while open, so every opening measures the field again.
  return open ? <OpenPopover {...props} /> : null;
}

function OpenPopover({ onClose, anchor, title, children, width }: Omit<PopoverProps, 'open'>) {
  const { medium, width: screen, height } = useLayout();
  const insets = useSafeAreaInsets();
  const [box, setBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  // The first height decides the side. Filtering a list must not make it jump.
  const [tall, setTall] = useState(0);
  useEffect(() => {
    if (medium) anchor.current?.measureInWindow((x, y, w, h) => setBox({ x, y, w, h }));
  }, [medium, anchor, screen, height]);

  if (!medium) {
    return (
      <Modal visible transparent animationType="none" statusBarTranslucent onRequestClose={onClose}>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
          <Animated.View entering={fade} style={[styles.backdrop, styles.bottom]}>
            <Pressable accessibilityLabel="Close" focusable={false} style={StyleSheet.absoluteFill} onPress={onClose} />
            <Animated.View entering={rise} role="dialog" aria-label={title} style={[styles.panel, floating, { width: '100%', maxHeight: height * 0.8, borderTopLeftRadius: 14, borderTopRightRadius: 14, paddingBottom: insets.bottom + 8 }]}>
              <View style={styles.head}>
                <Text variant="heading" style={{ flex: 1 }}>{title}</Text>
                <IconButton icon={X} label="Close" onPress={onClose} style={{ marginRight: -8, marginTop: -6 }} />
              </View>
              {children}
            </Animated.View>
          </Animated.View>
        </KeyboardAvoidingView>
      </Modal>
    );
  }

  const panelWidth = Math.max(width ?? 0, box?.w ?? 0, 240);
  const left = box ? Math.max(8, Math.min(box.x, screen - panelWidth - 8)) : 0;
  const below = box ? box.y + box.h + 4 : 0;
  const place = !box || !tall ? styles.unplaced
    : below + tall <= height - 8 ? { top: below }
    : box.y - tall - 4 >= 8 ? { bottom: height - box.y + 4 }
    : { top: Math.max(8, height - tall - 8) };
  return (
    <Modal visible transparent animationType="none" onRequestClose={onClose}>
      <Pressable accessibilityLabel="Close" focusable={false} style={StyleSheet.absoluteFill} onPress={onClose} />
      {box ? (
        <View
          role="dialog"
          aria-label={title}
          onLayout={(event) => {
            if (!tall) setTall(event.nativeEvent.layout.height);
          }}
          style={[styles.popover, floating, { width: panelWidth, left, maxHeight: height - 16 }, place]}
        >
          {children}
        </View>
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: { flex: 1, backgroundColor: color.overlay },
  center: { alignItems: 'center', justifyContent: 'center' },
  bottom: { justifyContent: 'flex-end' },
  panel: { backgroundColor: color.surface, overflow: 'hidden' },
  popover: { position: 'absolute', backgroundColor: color.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: color.line, overflow: 'hidden' },
  unplaced: { top: 0, opacity: 0 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: space.md, paddingHorizontal: 20, paddingTop: 18, paddingBottom: 12 },
  body: { paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20, gap: space.lg },
  foot: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.sm, paddingHorizontal: 20, paddingVertical: 14, borderTopWidth: 1, borderTopColor: color.line },
});

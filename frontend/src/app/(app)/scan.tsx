import * as ImagePicker from 'expo-image-picker';
import { useRouter } from 'expo-router';
import { ImageUp, ScanLine } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { parseCode } from '@/core/codes';
import { QrCamera } from '@/features/scan/QrCamera';
import { readQrImage } from '@/features/scan/readImage';
import { useServices } from '@/state/app';
import { errorText } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { TextField } from '@/ui/Field';
import { Page, Panel } from '@/ui/Page';
import { Text } from '@/ui/Text';
import { color, radius, space, useLayout } from '@/ui/theme';

/** Looks the batch up on this device first, so scanning works without a connection. */
export default function Scan() {
  const { db, sync } = useServices();
  const { toast } = useFeedback();
  const { wide } = useLayout();
  const router = useRouter();
  const [code, setCode] = useState('');
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState(false);

  const open = async (text: string): Promise<string | null> => {
    const parsed = parseCode(text);
    if (!parsed) return 'This is not a CATCHTRACE batch code.';
    const look = () => db.first<{ uuid: string }>(`SELECT uuid FROM catch_batches WHERE ${'uuid' in parsed ? 'uuid' : 'batch_code'} = ? AND deleted_at IS NULL`, ['uuid' in parsed ? parsed.uuid : parsed.code]);
    let batch = await look();
    if (!batch) {
      // It may have been registered on another device a moment ago.
      await sync.sync();
      batch = await look();
    }
    if (!batch) return sync.state.phase === 'idle' ? 'No batch has this code. It may have been deleted.' : 'This batch is not on this device yet. Connect and synchronize, then scan again.';
    router.push({ pathname: '/batches/[uuid]', params: { uuid: batch.uuid } });
    return null;
  };

  const run = async (text: string, typed: boolean) => {
    if (busy) return;
    setBusy(true);
    const message = await open(text).catch(errorText);
    setBusy(false);
    if (message && typed) setProblem(message);
    else if (message) toast('warning', message);
  };
  const fromImage = async () => {
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
    if (result.canceled) return;
    const text = await readQrImage(result.assets[0].uri).catch(() => null);
    if (text) await run(text, false);
    else toast('warning', 'No QR code was found in this picture', 'Use a sharp picture where the whole label is visible.');
  };

  return (
    <Page narrow title="Scan a batch label" subtitle="Point the camera at the QR code. This works offline for batches on this device.">
      <View style={[styles.camera, { height: wide ? 380 : 340 }]}>
        <QrCamera onCode={(text) => void run(text, false)} />
      </View>
      <Panel>
        <View style={{ gap: space.lg }}>
          <TextField label="Or type the batch code" value={code} onChange={(v) => { setCode(v); setProblem(undefined); }} error={problem} placeholder="MBO-261227-7K3QF" autoCapitalize="characters" maxLength={20} onSubmit={() => run(code, true)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
            <Button icon={ScanLine} label="Open batch" busy={busy} disabled={!code.trim()} onPress={() => run(code, true)} />
            <Button kind="secondary" icon={ImageUp} label="Read from a picture" onPress={fromImage} />
          </View>
        </View>
      </Panel>
      <Text variant="small" tone="muted" center>A label holds only the batch identifier. Details are shown only to people who are signed in.</Text>
    </Page>
  );
}

const styles = StyleSheet.create({
  camera: { borderRadius: radius.lg, overflow: 'hidden', backgroundColor: color.surface, borderWidth: 1, borderColor: color.line },
});

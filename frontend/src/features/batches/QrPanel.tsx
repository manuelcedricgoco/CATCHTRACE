import { Download, Printer } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { qrPayload } from '@/core/codes';
import { labelHtml } from '@/core/html';
import { label } from '@/core/options';
import { qrPath, qrPng } from '@/core/qr';
import type { Batch } from '@/core/types';
import { printHtml, saveFile } from '@/platform/files';
import { errorText } from '@/state/hooks';
import { Button } from '@/ui/Button';
import { useFeedback } from '@/ui/Feedback';
import { Text } from '@/ui/Text';

export function QrCode({ payload, size, title }: { payload: string; size: number; title: string }) {
  const qr = useMemo(() => qrPath(payload, 4), [payload]);
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={title}>
      <Svg width={size} height={size} viewBox={`0 0 ${qr.size} ${qr.size}`}>
        <Rect width={qr.size} height={qr.size} fill="#FFFFFF" />
        <Path d={qr.path} fill="#000000" />
      </Svg>
    </View>
  );
}

/** Made on the device from the batch's own identifier, so it works offline and never changes. */
export function QrPanel({ batch, species, landing }: { batch: Batch; species: string; landing: string }) {
  const { toast } = useFeedback();
  const payload = qrPayload(batch.uuid);
  const attempt = (work: () => Promise<void>) => () => void work().catch((error) => toast('error', 'That did not work', errorText(error)));
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      <QrCode payload={payload} size={196} title={`QR code of batch ${batch.batch_code}`} />
      <Text variant="code">{batch.batch_code}</Text>
      <View style={{ flexDirection: 'row', gap: 8, alignSelf: 'stretch' }}>
        <Button grow kind="secondary" small icon={Printer} label="Print label" onPress={attempt(() => printHtml(labelHtml({ code: batch.batch_code, payload, species, caughtAt: batch.caught_at, quantityKg: batch.quantity_kg, condition: label(batch.product_condition), landing })))} />
        <Button grow kind="secondary" small icon={Download} label="Download" onPress={attempt(() => saveFile(`${batch.batch_code}.png`, qrPng(payload), 'image/png'))} />
      </View>
    </View>
  );
}

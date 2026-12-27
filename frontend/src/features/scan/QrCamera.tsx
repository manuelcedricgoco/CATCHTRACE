import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import { CameraOff } from 'lucide-react-native';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Page';

/** Decodes on the device, without internet. */
export function QrCamera({ onCode }: { onCode: (text: string) => void }) {
  const [permission, request] = useCameraPermissions();
  const last = useRef({ text: '', at: 0 });
  if (!permission) return <View style={styles.box} />;
  if (!permission.granted) {
    return (
      <View style={[styles.box, { backgroundColor: '#FFFFFF' }]}>
        <EmptyState icon={CameraOff} title="The camera is off for CATCHTRACE" message="Allow it to scan labels. You can always type the code instead." action={<Button label={permission.canAskAgain ? 'Allow camera' : 'Open settings'} onPress={() => void (permission.canAskAgain ? request() : Linking.openSettings())} />} />
      </View>
    );
  }
  return (
    <CameraView
      style={styles.box}
      facing="back"
      barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
      onBarcodeScanned={({ data }) => {
        // The camera reports the same code many times a second.
        if (data === last.current.text && Date.now() - last.current.at < 3000) return;
        last.current = { text: data, at: Date.now() };
        onCode(data);
      }}
    />
  );
}

const styles = StyleSheet.create({ box: { flex: 1, backgroundColor: '#071F38', justifyContent: 'center' } });

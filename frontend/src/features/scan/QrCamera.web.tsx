import jsQR from 'jsqr';
import { CameraOff } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/ui/Button';
import { EmptyState } from '@/ui/Page';

/**
 * Uses the decoder that ships with the app. The one in expo-camera is downloaded from the internet
 * in browsers without built-in barcode support, so it would fail offline.
 */
export function QrCamera({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const report = useRef(onCode);
  const [attempt, setAttempt] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  useEffect(() => {
    report.current = onCode;
  });
  useEffect(() => {
    let stopped = false;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let last = { text: '', at: 0 };
    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d', { willReadFrequently: true })!;
    const look = () => {
      const view = video.current;
      if (stopped || !view) return;
      if (view.readyState >= 2 && view.videoWidth) {
        const scale = Math.min(1, 640 / Math.max(view.videoWidth, view.videoHeight));
        canvas.width = view.videoWidth * scale;
        canvas.height = view.videoHeight * scale;
        context.drawImage(view, 0, 0, canvas.width, canvas.height);
        const found = jsQR(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, { inversionAttempts: 'dontInvert' });
        if (found?.data && (found.data !== last.text || Date.now() - last.at > 3000)) {
          last = { text: found.data, at: Date.now() };
          report.current(found.data);
        }
      }
      timer = setTimeout(look, 140);
    };
    (async () => {
      if (!navigator.mediaDevices) throw new Error('This browser cannot use the camera here. Open CATCHTRACE over https or on localhost.');
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
      if (stopped || !video.current) return stream.getTracks().forEach((t) => t.stop());
      video.current.srcObject = stream;
      await video.current.play();
      look();
    })().catch((error: Error) => {
      if (stopped) return;
      setProblem(error.name === 'NotAllowedError' ? 'Camera access was not allowed. Change it in the address bar, or type the code.' : error.name === 'NotFoundError' ? 'No camera was found on this device. Type the code or choose a picture of the label.' : error.message);
    });
    return () => {
      stopped = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [attempt]);
  if (problem) {
    return <View style={{ flex: 1, justifyContent: 'center' }}><EmptyState icon={CameraOff} title="The camera is not available" message={problem} action={<Button kind="secondary" label="Try again" onPress={() => { setProblem(null); setAttempt(attempt + 1); }} />} /></View>;
  }
  return <video ref={video} muted playsInline aria-label="Camera view" style={{ width: '100%', height: '100%', objectFit: 'cover', background: '#071F38' }} />;
}

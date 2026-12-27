import { CloudUpload, ImageOff } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Image, Pressable, View } from 'react-native';
import type { Attachment } from '@/core/types';
import { cachePhoto } from '@/platform/files';
import { useServices } from '@/state/app';
import { useQuery } from '@/state/hooks';
import { Dialog } from '@/ui/Overlay';
import { Text } from '@/ui/Text';
import { color, radius } from '@/ui/theme';

/** Photos taken on this device show at once. Others are fetched when opened, then kept for offline use. */
function Photo({ photo, size, onPress }: { photo: Attachment; size: number; onPress?: () => void }) {
  const { api, db } = useServices();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (photo.local_uri) return;
    let current = true;
    void (async () => {
      try {
        const uri = await cachePhoto(photo.uuid, await api.photo(photo.uuid), photo.mime_type);
        await db.write(() => db.run('UPDATE attachments SET local_uri = ? WHERE uuid = ?', [uri, photo.uuid]));
      } catch {
        if (current) setFailed(true);
      }
    })();
    return () => {
      current = false;
    };
  }, [photo.local_uri, photo.uuid, photo.mime_type, api, db]);
  return (
    <Pressable disabled={!onPress || !photo.local_uri} accessibilityRole="button" accessibilityLabel="Open photo" onPress={onPress} style={{ width: size, height: size, borderRadius: radius.md, backgroundColor: color.hover, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {photo.local_uri ? <Image source={{ uri: photo.local_uri }} style={{ width: size, height: size }} /> : failed ? <ImageOff size={20} color={color.muted} accessibilityLabel="Not available offline" /> : <ActivityIndicator color={color.teal} />}
      {photo.sync_status === 'pending' ? <View style={{ position: 'absolute', right: 4, bottom: 4, padding: 3, borderRadius: 4, backgroundColor: color.surface }}><CloudUpload size={13} color={color.muted} accessibilityLabel="Waiting to upload" /></View> : null}
    </Pressable>
  );
}

export function Photos({ subject }: { subject: string }) {
  const { data } = useQuery((db) => db.all<Attachment>('SELECT * FROM attachments WHERE subject_uuid = ? AND deleted_at IS NULL ORDER BY captured_at', [subject]), [subject]);
  const [open, setOpen] = useState<Attachment | null>(null);
  if (!data?.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {data.map((photo) => <Photo key={photo.uuid} photo={photo} size={72} onPress={() => setOpen(photo)} />)}
      <Dialog open={open !== null} onClose={() => setOpen(null)} title="Photo" width={760}>
        {open?.local_uri ? <Image source={{ uri: open.local_uri }} resizeMode="contain" style={{ width: '100%', height: 480, backgroundColor: color.sunken }} /> : null}
        {open?.sync_error ? <Text variant="small" tone="red">{open.sync_error}</Text> : null}
      </Dialog>
    </View>
  );
}

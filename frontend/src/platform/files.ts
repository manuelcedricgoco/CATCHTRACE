import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Directory, File, Paths } from 'expo-file-system';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';
import { newUuid } from '@/core/codes';
import type { PhotoInput } from '@/core/monitoring';
import type { Attachment } from '@/core/types';

export const MAX_SIDE = 1600;

/** Shrinks a photo and copies it to permanent app storage, because the picker's file is temporary. */
export async function keepPhoto(uri: string, width: number, height: number): Promise<PhotoInput> {
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > MAX_SIDE) context.resize(width >= height ? { width: MAX_SIDE } : { height: MAX_SIDE });
  const image = await context.renderAsync();
  const saved = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  const folder = new Directory(Paths.document, 'photos');
  if (!folder.exists) folder.create();
  const file = new File(folder, `${newUuid()}.jpg`);
  await new File(saved.uri).move(file);
  return { uri: file.uri, mime_type: 'image/jpeg', size_bytes: file.size ?? 0 };
}

export const photoFile = async (photo: Attachment): Promise<Blob> => new File(photo.local_uri!) as unknown as Blob;

/** Keeps a downloaded photo so it opens offline next time. */
export async function cachePhoto(uuid: string, data: ArrayBuffer, _mime: string): Promise<string> {
  const folder = new Directory(Paths.document, 'photos');
  if (!folder.exists) folder.create();
  const file = new File(folder, `${uuid}.jpg`);
  file.write(new Uint8Array(data));
  return file.uri;
}

/** Opens the share sheet, where the file can be saved, sent or opened. */
export async function saveFile(name: string, data: ArrayBuffer | Uint8Array, mime: string): Promise<void> {
  const file = new File(Paths.cache, name);
  file.write(data instanceof Uint8Array ? data : new Uint8Array(data));
  await Sharing.shareAsync(file.uri, { mimeType: mime, dialogTitle: name });
}

export async function printHtml(html: string): Promise<void> {
  await Print.printAsync({ html });
}

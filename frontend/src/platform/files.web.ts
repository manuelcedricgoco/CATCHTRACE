import type { PhotoInput } from '@/core/monitoring';
import type { Attachment } from '@/core/types';

export const MAX_SIDE = 1600;

const toDataUri = (blob: Blob): Promise<string> =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });

/** Browsers have no lasting file paths, so the shrunk photo is kept in the local database. */
export async function keepPhoto(uri: string, width: number, height: number): Promise<PhotoInput> {
  const scale = Math.min(1, MAX_SIDE / Math.max(width, height));
  const image = new Image();
  image.src = uri;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(image.naturalWidth * scale);
  canvas.height = Math.round(image.naturalHeight * scale);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.75));
  if (!blob) throw new Error('This photo could not be read.');
  return { uri: await toDataUri(blob), mime_type: 'image/jpeg', size_bytes: blob.size };
}

export const photoFile = async (photo: Attachment): Promise<Blob> => (await fetch(photo.local_uri!)).blob();

export const cachePhoto = (_uuid: string, data: ArrayBuffer, mime: string): Promise<string> => toDataUri(new Blob([data], { type: mime }));

export async function saveFile(name: string, data: ArrayBuffer | Uint8Array, mime: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([data as BlobPart], { type: mime }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Prints from a hidden frame, so only the document is printed and not the app around it. */
export async function printHtml(html: string): Promise<void> {
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0;right:0;bottom:0';
  frame.srcdoc = html;
  document.body.appendChild(frame);
  await new Promise((resolve) => (frame.onload = resolve));
  frame.contentWindow!.focus();
  frame.contentWindow!.print();
  setTimeout(() => frame.remove(), 60000);
}

import { isNativePlatform } from './platform';

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The file could not be prepared for sharing.'));
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1];
      if (!base64) reject(new Error('The file could not be prepared for sharing.'));
      else resolve(base64);
    };
    reader.readAsDataURL(blob);
  });
}

/** Download on web; use an app-cache file and Android's share sheet on device. */
export async function downloadBlob(
  value: Blob,
  filename: string,
  mimeType = 'application/octet-stream',
): Promise<string> {
  const blob = value.type === mimeType ? value : new Blob([value], { type: mimeType });
  const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_').replace(/^\.+/, '') || 'download';

  if (!isNativePlatform()) {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = safeName;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'Download started.';
  }

  const { Filesystem, Directory } = await import('@capacitor/filesystem');
  const { Share } = await import('@capacitor/share');
  const result = await Filesystem.writeFile({
    path: `trackly-downloads/${safeName}`,
    data: await blobToBase64(blob),
    directory: Directory.Cache,
    recursive: true,
  });
  await Share.share({
    title: safeName,
    dialogTitle: `Save or share ${safeName}`,
    files: [result.uri],
  });
  return 'Choose Save to Files or another app in the share sheet.';
}

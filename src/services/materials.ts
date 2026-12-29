import { supabase } from './supabase';
import { isNativePlatform, openExternalUrl } from './platform';
import { copyText } from './clipboard';
import { downloadBlob } from './download';
import { getStudyFileMime, type StudyFileKind } from './studyFileType';

const BUCKET = 'study-materials';
const SIGNED_URL_SECONDS = 300;

export type StudyMaterial = {
  path: string;
  name: string;
  size: number;
  createdAt: string;
  mimeType: string;
  kind: StudyFileKind | null;
};

function client() {
  if (!supabase) throw new Error('Sign in to access your private study materials.');
  return supabase;
}

function kindFromName(name: string): StudyFileKind | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.pdf')) return 'pdf';
  if (lower.endsWith('.pptx')) return 'pptx';
  return null;
}

function displayName(storageName: string): string {
  // Uploads use <uuid>-<safe original name>. Do not expose the random prefix.
  return storageName.length > 37 && storageName[36] === '-' ? storageName.slice(37) : storageName;
}

export async function listStudyMaterials(userId: string): Promise<StudyMaterial[]> {
  const { data, error } = await client()
    .storage.from(BUCKET)
    .list(userId, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw new Error('Your uploaded materials could not be loaded. Please try again.');

  return (data || [])
    .filter((file) => !file.name.includes('/'))
    .map((file) => {
      const name = displayName(file.name);
      const kind = kindFromName(name);
      const metadata = file.metadata as { size?: unknown; mimetype?: unknown } | null;
      const size = Number(metadata?.size || 0);
      const mimeType =
        typeof metadata?.mimetype === 'string' && metadata.mimetype
          ? metadata.mimetype
          : kind
            ? getStudyFileMime(kind)
            : 'application/octet-stream';
      return {
        path: `${userId}/${file.name}`,
        name,
        size: Number.isFinite(size) ? size : 0,
        createdAt: file.created_at || '',
        mimeType,
        kind,
      };
    });
}

async function signedUrl(path: string): Promise<string> {
  const { data, error } = await client()
    .storage.from(BUCKET)
    .createSignedUrl(path, SIGNED_URL_SECONDS);
  if (error || !data?.signedUrl) {
    throw new Error('A private link could not be created. Please try again.');
  }
  return data.signedUrl;
}

export async function openStudyMaterial(material: StudyMaterial): Promise<void> {
  const url = await signedUrl(material.path);
  if (isNativePlatform()) {
    await openExternalUrl(url);
    return;
  }
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function materialBlob(material: StudyMaterial): Promise<Blob> {
  const { data, error } = await client().storage.from(BUCKET).download(material.path);
  if (error || !data)
    throw new Error('The private file could not be downloaded. Please try again.');
  return data;
}

export async function downloadStudyMaterial(material: StudyMaterial): Promise<string> {
  return downloadBlob(await materialBlob(material), material.name, material.mimeType);
}

export async function deleteStudyMaterial(material: StudyMaterial): Promise<void> {
  const { error } = await client().storage.from(BUCKET).remove([material.path]);
  if (error) throw new Error('The private file could not be deleted. Please try again.');
}

export async function shareStudyMaterial(material: StudyMaterial): Promise<string> {
  if (isNativePlatform()) return downloadStudyMaterial(material);

  const url = await signedUrl(material.path);
  if (typeof navigator !== 'undefined' && navigator.share) {
    await navigator.share({
      title: material.name,
      text: `Trackly study material (private link expires soon): ${url}`,
      url,
    });
    return 'Share sheet opened.';
  }
  await copyText(url);
  return 'Private share link copied. It expires shortly.';
}

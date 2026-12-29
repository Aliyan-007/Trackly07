export const MAX_STUDY_FILE_BYTES = 10 * 1024 * 1024;
export type StudyFileKind = 'pdf' | 'pptx';

export const PDF_MIME = 'application/pdf';
export const PPTX_MIME =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation';

export function getStudyFileKind(file: Pick<File, 'name' | 'type'>): StudyFileKind | null {
  const name = file.name.toLowerCase();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.')) : '';
  const mime = file.type.toLowerCase().split(';')[0].trim();
  const extensionKind = extension === '.pdf' ? 'pdf' : extension === '.pptx' ? 'pptx' : null;
  const mimeKind = mime === PDF_MIME ? 'pdf' : mime === PPTX_MIME ? 'pptx' : null;

  // Android document providers often return an empty or generic MIME type. The
  // extension is a hint here; PDF/ZIP parsing verifies the actual payload.
  if (extensionKind && mimeKind && extensionKind !== mimeKind) return null;
  if (extension && extensionKind !== (mimeKind || extensionKind)) return null;
  return extensionKind || mimeKind;
}

export function getStudyFileMime(kind: StudyFileKind): string {
  return kind === 'pdf' ? PDF_MIME : PPTX_MIME;
}

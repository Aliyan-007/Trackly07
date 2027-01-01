import {
  assertTimetableSignature,
  getTimetableFileKind,
  parseTimetableCsv,
  parseTimetableRows,
  parseTimetableText,
  validateTimetableFile,
  type TimetableDraft,
  type TimetableFileKind,
} from '../utils/timetableImport';

export {
  getTimetableFileKind,
  MAX_TIMETABLE_FILE_BYTES,
  TIMETABLE_FILE_TYPES,
  validateTimetableFile,
} from '../utils/timetableImport';
export type { TimetableDraft, TimetableFileKind } from '../utils/timetableImport';

async function readSpreadsheet(file: File): Promise<TimetableDraft[]> {
  const XLSX = await import('xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const drafts: TimetableDraft[] = [];
  for (const name of workbook.SheetNames) {
    const sheet = workbook.Sheets[name];
    if (!sheet) continue;
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, {
      header: 1,
      raw: false,
      defval: '',
      blankrows: false,
    });
    drafts.push(...parseTimetableRows(rows, `${file.name} · ${name}`));
  }
  if (!drafts.length) throw new Error('No timetable rows were found in this spreadsheet.');
  return drafts;
}

type OcrImage = File | HTMLCanvasElement;

async function recognizeImages(images: OcrImage[]): Promise<string> {
  // Tesseract runs in a local Web Worker. Images and rendered PDF pages are
  // never uploaded to an AI service; only bundled engine/model assets are used.
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng', 1, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/tesseract-core-lstm.wasm.js',
    langPath: '/ocr/tessdata',
    // Android packages bundled .gz assets as uncompressed .traineddata files.
    gzip: false,
  });
  try {
    let text = '';
    for (const image of images) {
      const result = await worker.recognize(image);
      text += `${result.data.text}\n`;
    }
    return text;
  } finally {
    await worker.terminate();
  }
}

async function readImageText(file: File): Promise<string> {
  return recognizeImages([file]);
}

export async function readTimetableFile(file: File): Promise<TimetableDraft[]> {
  const kind = validateTimetableFile(file);
  const bytes = new Uint8Array(await file.arrayBuffer());
  assertTimetableSignature(bytes, kind);
  try {
    if (kind === 'pdf') {
      const { extractPdfText, renderPdfPages } = await import('./studyFileParser');
      const text = await extractPdfText(file);
      const textDrafts = parseTimetableText(text, file.name);
      if (textDrafts.length) return textDrafts;
      // Scanned and image-only PDFs need OCR. Rendering and recognition stay in
      // the WebView; no PDF or page image is sent to a third party.
      const pages = await renderPdfPages(file);
      const drafts = parseTimetableText(await recognizeImages(pages), file.name);
      if (!drafts.length) throw new Error('No readable timetable rows were found in this PDF.');
      return drafts;
    }
    if (kind === 'xlsx' || kind === 'xls') return readSpreadsheet(file);
    if (kind === 'csv') {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
      const drafts = parseTimetableCsv(text, file.name);
      if (!drafts.length) throw new Error('No timetable rows were found in this CSV.');
      return drafts;
    }
    const text = await readImageText(file);
    const drafts = parseTimetableText(text, file.name);
    if (!drafts.length) throw new Error('No readable timetable rows were found in this image.');
    return drafts;
  } catch (error) {
    if (error instanceof Error && /valid|No readable|No timetable|could not be read/i.test(error.message)) {
      throw error;
    }
    const detail = error instanceof Error ? error.message : 'The file could not be read.';
    throw new Error(`Timetable extraction failed: ${detail}`);
  }
}

export function timetableFileAccept(): string {
  return '.pdf,.xlsx,.xls,.csv,.png,.jpg,.jpeg,application/pdf,text/csv,image/png,image/jpeg';
}

export function timetableKindLabel(kind: TimetableFileKind | null): string {
  return kind ? kind.toUpperCase() : 'Timetable';
}

export { getTimetableFileKind as getImportFileKind };

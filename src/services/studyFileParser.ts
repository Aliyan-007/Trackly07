import JSZip from 'jszip';
import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist/legacy/build/pdf.mjs';
import pdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorker;

import type { StudyFileKind } from './studyFileType';

export { getStudyFileKind, getStudyFileMime, MAX_STUDY_FILE_BYTES } from './studyFileType';
export type { StudyFileKind } from './studyFileType';

async function extractPdf(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (new TextDecoder().decode(bytes.slice(0, 5)) !== '%PDF-') {
    throw new Error('The selected file is not a valid PDF.');
  }
  const pdf = await getDocument({ data: bytes }).promise;
  try {
    let text = '';
    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      text += `${content.items.map((item) => ('str' in item ? item.str : '')).join(' ')}\n`;
    }
    return text;
  } finally {
    await pdf.loadingTask.destroy();
  }
}

function xmlText(xml: string): string {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  if (document.getElementsByTagName('parsererror').length) {
    throw new Error('A slide in this PowerPoint file is not valid XML.');
  }
  const nodes = Array.from(document.getElementsByTagName('a:t'));
  if (nodes.length) return nodes.map((node) => node.textContent || '').join(' ');
  // Namespaces differ between PowerPoint producers; this fallback still extracts
  // text nodes without ever injecting XML into the page.
  return Array.from(document.getElementsByTagName('*'))
    .filter((node) => node.localName === 't')
    .map((node) => node.textContent || '')
    .join(' ');
}

async function extractPptx(file: File): Promise<string> {
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  if (!zip.file('ppt/presentation.xml')) {
    throw new Error('The selected ZIP file is not a PowerPoint presentation.');
  }
  const slides = Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  if (!slides.length) throw new Error('This PowerPoint file contains no readable slides.');

  let text = '';
  for (const slide of slides) {
    const source = await zip.files[slide].async('text');
    text += `${xmlText(source)}\n`;
  }
  return text.replace(/\s+/g, ' ').trim();
}

export async function readStudyFileText(file: File, kind: StudyFileKind): Promise<string> {
  try {
    return kind === 'pdf' ? await extractPdf(file) : await extractPptx(file);
  } catch (error) {
    if (
      error instanceof Error &&
      /valid PDF|valid XML|PowerPoint|readable slides/.test(error.message)
    ) {
      throw error;
    }
    throw new Error(
      `This ${kind === 'pdf' ? 'PDF' : 'PowerPoint'} could not be read. Try a text-based, standard file.`,
    );
  }
}

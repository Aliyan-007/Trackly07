import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  getStudyFileKind,
  getStudyFileMime,
  MAX_STUDY_FILE_BYTES,
} from '../src/services/studyFileType.ts';

const pdf = 'application/pdf';
const pptx = 'application/vnd.openxmlformats-officedocument.presentationml.presentation';

test('accepts PDF and PPTX extensions with missing Android provider MIME types', () => {
  assert.equal(getStudyFileKind({ name: 'Lecture.PDF', type: '' }), 'pdf');
  assert.equal(getStudyFileKind({ name: 'slides.pptx', type: 'application/octet-stream' }), 'pptx');
});

test('accepts a valid MIME type when a document provider omits the extension', () => {
  assert.equal(getStudyFileKind({ name: 'lecture', type: pdf }), 'pdf');
  assert.equal(getStudyFileKind({ name: 'slides', type: pptx }), 'pptx');
});

test('rejects mismatched extensions and MIME types', () => {
  assert.equal(getStudyFileKind({ name: 'slides.pdf', type: pptx }), null);
  assert.equal(getStudyFileKind({ name: 'slides.pptx', type: pdf }), null);
  assert.equal(getStudyFileKind({ name: 'notes.txt', type: pdf }), null);
  assert.equal(getStudyFileKind({ name: 'notes.txt', type: 'text/plain' }), null);
});

test('normalizes upload MIME types and retains the 10 MB boundary', () => {
  assert.equal(getStudyFileMime('pdf'), pdf);
  assert.equal(getStudyFileMime('pptx'), pptx);
  assert.equal(MAX_STUDY_FILE_BYTES, 10 * 1024 * 1024);
});

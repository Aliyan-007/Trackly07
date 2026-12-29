import { useCallback, useEffect, useRef, useState } from 'react';
import { Page } from '../layouts/AppLayout';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../services/supabase';
import { requestAI } from '../services/ai';
import { copyText } from '../services/clipboard';
import {
  getStudyFileKind,
  getStudyFileMime,
  MAX_STUDY_FILE_BYTES,
  type StudyFileKind,
} from '../services/studyFileType';
import {
  deleteStudyMaterial,
  downloadStudyMaterial,
  listStudyMaterials,
  openStudyMaterial,
  shareStudyMaterial,
  type StudyMaterial,
} from '../services/materials';
import {
  Upload,
  FileText,
  Copy,
  LoaderCircle,
  Trash2,
  RefreshCw,
} from '../components/shared/Icons';
import { MaterialSkeleton } from '../components/shared/Feedback';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';

const ACCEPT =
  '.pdf,.pptx,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation';

type Tone = 'info' | 'error' | 'success';
type MaterialAction = 'open' | 'download' | 'share';

function formatBytes(bytes: number): string {
  if (!bytes) return 'Size unavailable';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(value: string): string {
  if (!value) return 'Upload date unavailable';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? 'Upload date unavailable' : date.toLocaleDateString();
}

export function StudyFiles() {
  const { user } = useAuth();
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [fileKind, setFileKind] = useState<StudyFileKind | null>(null);
  const [status, setStatus] = useState('');
  const [tone, setTone] = useState<Tone>('info');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [materials, setMaterials] = useState<StudyMaterial[]>([]);
  const [materialsLoading, setMaterialsLoading] = useState(Boolean(user && supabase));
  const [materialsError, setMaterialsError] = useState('');
  const [materialBusy, setMaterialBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<StudyMaterial | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  const message = useCallback((text: string, nextTone: Tone = 'info') => {
    setStatus(text);
    setTone(nextTone);
  }, []);

  const refreshMaterials = useCallback(async () => {
    if (!user || !supabase) {
      setMaterials([]);
      setMaterialsError('');
      setMaterialsLoading(false);
      return;
    }
    setMaterialsLoading(true);
    setMaterialsError('');
    try {
      setMaterials(await listStudyMaterials(user.id));
    } catch (error) {
      setMaterialsError(error instanceof Error ? error.message : 'Materials could not be loaded.');
    } finally {
      setMaterialsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    void refreshMaterials();
  }, [refreshMaterials]);

  const pick = (selected: File | null) => {
    setNotes('');
    setFile(null);
    setFileKind(null);
    if (!selected) {
      message('');
      return;
    }
    if (!selected.size) {
      message('The selected file is empty. Choose another PDF or PowerPoint.', 'error');
      return;
    }
    if (selected.size > MAX_STUDY_FILE_BYTES) {
      message('Files must be 10 MB or smaller.', 'error');
      return;
    }
    const kind = getStudyFileKind(selected);
    if (!kind) {
      message('Upload a PDF or .pptx PowerPoint file with a matching type.', 'error');
      return;
    }
    setFile(selected);
    setFileKind(kind);
    message(
      'Ready to create notes. The file stays private until you choose Generate notes.',
      'success',
    );
  };

  const generate = async () => {
    if (!file || !fileKind || busy) return;
    if (!user || !supabase) {
      message('Sign in to upload private study materials.', 'error');
      return;
    }
    setBusy(true);
    setNotes('');
    let uploaded = false;
    try {
      message('Reading your material…');
      const { readStudyFileText } = await import('../services/studyFileParser');
      const text = await readStudyFileText(file, fileKind);
      if (text.trim().length < 40) {
        throw new Error(
          'No readable text was found. Try a text-based PDF or a standard .pptx file.',
        );
      }

      // This RPC is authoritative. A device-local counter must never grant or
      // deny access to the private bucket or bypass the server-side quota.
      message('Checking daily upload quota…');
      const { data: allowed, error: quotaError } = await supabase.rpc('consume_study_upload_quota');
      if (quotaError) {
        throw new Error('Unable to verify your daily upload quota. Please try again later.');
      }
      if (allowed !== true) {
        throw new Error('Daily upload limit reached. You can upload up to 4 files per day.');
      }

      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      const path = `${user.id}/${crypto.randomUUID()}-${safeName}`;
      message('Saving your source securely…');
      const upload = await supabase.storage.from('study-materials').upload(path, file, {
        contentType: getStudyFileMime(fileKind),
        upsert: false,
      });
      if (upload.error) throw new Error(upload.error.message || 'The private upload failed.');
      uploaded = true;
      await refreshMaterials();

      message('Material saved. AI is creating structured study notes…');
      const result = await requestAI({
        messages: [
          {
            role: 'user',
            content: `Turn this study material into clear student notes. Include a title, concise sections, key concepts, definitions, and a short revision checklist. Do not invent facts. Material:\n${text.slice(0, 20000)}`,
          },
        ],
        context: { feature: 'study-file-notes', filename: file.name },
      });
      setNotes(result.message);
      message('Notes are ready. Check them against the original material.', 'success');
    } catch (error) {
      const detail = error instanceof Error ? error.message : 'Could not generate notes.';
      message(
        uploaded ? `Material was uploaded, but notes could not be generated: ${detail}` : detail,
        'error',
      );
      if (uploaded) await refreshMaterials();
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const runMaterialAction = async (material: StudyMaterial, action: MaterialAction) => {
    if (materialBusy) return;
    setMaterialBusy(`${action}:${material.path}`);
    message('');
    try {
      if (action === 'open') {
        await openStudyMaterial(material);
        message(
          'Opened in the system browser. Use Download or Share if your viewer needs it.',
          'success',
        );
      } else if (action === 'download') {
        message(await downloadStudyMaterial(material), 'success');
      } else {
        message(await shareStudyMaterial(material), 'success');
      }
    } catch (error) {
      const detail =
        error instanceof Error ? error.message : 'The file action could not be completed.';
      message(detail, 'error');
    } finally {
      setMaterialBusy(null);
    }
  };

  const removeMaterial = async () => {
    if (!deleting || deleteBusy) return;
    setDeleteBusy(true);
    try {
      await deleteStudyMaterial(deleting);
      setDeleting(null);
      message('Material deleted from private storage.', 'success');
      await refreshMaterials();
    } catch (error) {
      message(error instanceof Error ? error.message : 'The file could not be deleted.', 'error');
    } finally {
      setDeleteBusy(false);
    }
  };

  const copyNotes = async () => {
    try {
      await copyText(notes);
      message('Notes copied.', 'success');
    } catch (error) {
      message(error instanceof Error ? error.message : 'Notes could not be copied.', 'error');
    }
  };

  return (
    <Page title="Study Files" eyebrow="Upload • Understand • Revise">
      <section className="card file-notes">
        <label className="drop-zone" htmlFor="study-file-input">
          <Upload size={26} aria-hidden="true" />
          <b>Choose a PDF or PowerPoint</b>
          <span>PDF and .pptx · up to 10 MB · secure limit of 4 uploads per day</span>
          <span className="btn btn-soft">Choose file</span>
          <input
            ref={inputRef}
            id="study-file-input"
            className="file-picker-input"
            type="file"
            accept={ACCEPT}
            onChange={(event) => {
              pick(event.target.files?.[0] || null);
              event.target.value = '';
            }}
          />
        </label>
        {file && (
          <div className="file-selected">
            <FileText size={18} aria-hidden="true" />
            <span>
              <b>{file.name}</b>
              <small>
                {formatBytes(file.size)} · {fileKind === 'pdf' ? 'PDF' : 'PowerPoint'}
              </small>
            </span>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || !fileKind}
              onClick={() => void generate()}
            >
              {busy ? <LoaderCircle size={16} className="spin" /> : <FileText size={16} />}
              {busy ? 'Working…' : 'Generate notes'}
            </button>
          </div>
        )}
        {busy && (
          <div className="upload-progress" role="status" aria-live="polite">
            <LoaderCircle size={18} className="spin" aria-hidden="true" />
            <div>
              <b>Creating your study notes</b>
              <progress aria-label="Study notes generation in progress" />
              <span>{status || 'Working through the secure upload and notes steps…'}</span>
            </div>
          </div>
        )}
        {status && !busy && (
          <p className="form-status" data-tone={tone} role={tone === 'error' ? 'alert' : 'status'}>
            {status}
          </p>
        )}
      </section>

      {notes && (
        <section className="card generated-notes">
          <div>
            <span className="eyebrow">AI-GENERATED NOTES</span>
            <button type="button" className="btn btn-soft" onClick={() => void copyNotes()}>
              <Copy size={15} /> Copy notes
            </button>
          </div>
          <article>{notes}</article>
        </section>
      )}

      <section className="material-list" aria-labelledby="uploaded-materials-title">
        <div>
          <h2 id="uploaded-materials-title">Uploaded materials</h2>
          <p className="muted tiny">Private to your account. Links expire after five minutes.</p>
        </div>
        {materialsLoading && <MaterialSkeleton />}
        {materialsError && !materialsLoading && (
          <div className="card material-empty inline-error" data-tone="error" role="alert">
            <span>{materialsError}</span>
            <button type="button" className="btn btn-soft" onClick={() => void refreshMaterials()}>
              <RefreshCw size={16} /> Retry loading
            </button>
          </div>
        )}
        {!materialsLoading && !materialsError && !materials.length && (
          <div className="card material-empty">No uploaded materials yet.</div>
        )}
        {!materialsLoading &&
          materials.map((material) => (
            <article className="card material-item" key={material.path}>
              <div>
                <b>{material.name}</b>
                <small>
                  {formatBytes(material.size)} · {formatDate(material.createdAt)} ·{' '}
                  {material.kind === 'pdf'
                    ? 'PDF'
                    : material.kind === 'pptx'
                      ? 'PowerPoint'
                      : 'File'}
                </small>
              </div>
              <div className="material-actions">
                {(['open', 'download', 'share'] as MaterialAction[]).map((action) => (
                  <button
                    type="button"
                    className="btn btn-soft"
                    key={action}
                    disabled={materialBusy !== null || deleteBusy}
                    onClick={() => void runMaterialAction(material, action)}
                  >
                    {materialBusy === `${action}:${material.path}` ? (
                      <LoaderCircle size={14} className="spin" />
                    ) : null}
                    {action === 'open' ? 'Open' : action === 'download' ? 'Download' : 'Share'}
                  </button>
                ))}
                <button
                  type="button"
                  className="btn btn-danger-soft"
                  aria-label={`Delete ${material.name}`}
                  disabled={materialBusy !== null || deleteBusy}
                  onClick={() => setDeleting(material)}
                >
                  <Trash2 size={16} /> Delete
                </button>
              </div>
            </article>
          ))}
      </section>

      <p className="muted tiny">
        AI notes are a study aid. Check generated content against the original material before
        relying on it. Android downloads use the system share sheet; no broad storage permission is
        requested.
      </p>
      {deleting && (
        <ConfirmDialog
          title="Delete this study material?"
          description={`“${deleting.name}” will be permanently removed from your private storage. Generated notes on this screen will remain until you clear them.`}
          confirmLabel={deleteBusy ? 'Deleting…' : 'Delete material'}
          cancelLabel="Keep material"
          onCancel={() => {
            if (!deleteBusy) setDeleting(null);
          }}
          onConfirm={() => void removeMaterial()}
        />
      )}
    </Page>
  );
}

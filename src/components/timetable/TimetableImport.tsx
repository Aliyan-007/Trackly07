import { useMemo, useRef, useState } from 'react';
import { AlertCircle, FileText, LoaderCircle, Plus, Trash2, Upload } from '../shared/Icons';
import { Modal } from '../ui/Modal';
import { useTracklyStore } from '../../stores/useTracklyStore';
import {
  WEEKDAY_NAMES,
  conflictSummary,
  draftToSchedule,
  findImportConflicts,
  refreshDraftIssues,
  type TimetableDraft,
} from '../../utils/timetableImport';
import {
  readTimetableFile,
  timetableFileAccept,
  validateTimetableFile,
} from '../../services/timetableFileParser';

const blankDraft = (sourceName: string, index: number): TimetableDraft => ({
  id: `manual-${index}-${crypto.randomUUID()}`,
  subject: '',
  day: null,
  start: '',
  end: '',
  location: '',
  teacher: '',
  semester: '',
  recurrence: 'weekly',
  date: '',
  recurrenceStart: '',
  recurrenceEnd: '',
  sourceName,
  issues: ['Subject, weekday or date, and start/end times are required.'],
  include: true,
  duplicateOverride: false,
});

export function TimetableImport({ onClose }: { onClose: () => void }) {
  const { schedule, addSchedule } = useTracklyStore();
  const inputRef = useRef<HTMLInputElement>(null);
  const [drafts, setDrafts] = useState<TimetableDraft[]>([]);
  const [sourceName, setSourceName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [reviewed, setReviewed] = useState(false);

  const conflicts = useMemo(() => findImportConflicts(drafts, schedule), [drafts, schedule]);
  const included = drafts.filter((draft) => draft.include && draft.issues.length === 0);
  const duplicateCount = included.filter((draft) => (conflicts.get(draft.id)?.duplicate.length || 0) > 0).length;
  const overlapCount = included.filter((draft) => (conflicts.get(draft.id)?.overlaps.length || 0) > 0).length;
  const hasConflicts = duplicateCount > 0 || overlapCount > 0;

  const pick = async (file: File | null) => {
    if (!file) return;
    setError('');
    setNotice('');
    setConfirmOpen(false);
    setReviewed(false);
    try {
      validateTimetableFile(file);
      setBusy(true);
      setSourceName(file.name);
      const extracted = await readTimetableFile(file);
      const initialConflicts = findImportConflicts(extracted, schedule);
      setDrafts(
        extracted.map((draft) => ({
          ...draft,
          include: (initialConflicts.get(draft.id)?.duplicate.length || 0) === 0,
          duplicateOverride: false,
        })),
      );
      setNotice(
        `${extracted.length} row${extracted.length === 1 ? '' : 's'} extracted. Review and edit the preview before adding anything. Files stay on this device.`,
      );
    } catch (cause) {
      setDrafts([]);
      setError(cause instanceof Error ? cause.message : 'The timetable could not be read.');
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const update = (id: string, patch: Partial<TimetableDraft>) => {
    setDrafts((current) => {
      const next = current.map((draft) =>
        draft.id === id ? refreshDraftIssues({ ...draft, ...patch, duplicateOverride: false }) : draft,
      );
      const nextConflicts = findImportConflicts(next, schedule);
      return next.map((draft) =>
        draft.id === id
          ? {
              ...draft,
              include: (nextConflicts.get(id)?.duplicate.length || 0) === 0,
              duplicateOverride: false,
            }
          : draft,
      );
    });
    setNotice('');
    setConfirmOpen(false);
  };

  const remove = (id: string) => {
    setDrafts((current) => current.filter((draft) => draft.id !== id));
    setConfirmOpen(false);
  };

  const requestConfirmation = () => {
    setError('');
    if (!included.length) {
      setError('Complete and include at least one valid row before importing.');
      return;
    }
    setReviewed(false);
    setConfirmOpen(true);
  };

  const commit = () => {
    if (!included.length) return;
    if (hasConflicts && !reviewed) {
      setError('Review the listed duplicates and overlaps before continuing.');
      return;
    }
    included.forEach((draft) => {
      const item = draftToSchedule(draft);
      if (item) addSchedule(item);
    });
    setConfirmOpen(false);
    onClose();
  };

  return (
    <>
      <Modal title="Import timetable" onClose={onClose}>
        <div className="timetable-import">
          <p className="muted">
            PDF, XLSX, XLS, CSV, PNG, JPG, and JPEG · up to 10 MB. Extraction happens locally; no
            file is uploaded or automatically sent to Google Calendar.
          </p>
          <label className="timetable-import-picker" htmlFor="timetable-import-input">
            {busy ? <LoaderCircle className="spin" size={22} /> : <Upload size={22} />}
            <span>
              <b>{busy ? 'Reading timetable…' : 'Choose a timetable file'}</b>
              <small>{sourceName || 'Your file stays private and is not saved by this import.'}</small>
            </span>
            <span className="btn btn-soft">Choose file</span>
          </label>
          <input
            ref={inputRef}
            id="timetable-import-input"
            className="file-picker-input"
            type="file"
            accept={timetableFileAccept()}
            disabled={busy}
            onChange={(event) => void pick(event.target.files?.[0] || null)}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          {notice && <p className="form-status" role="status">{notice}</p>}

          {drafts.length > 0 && (
            <section className="timetable-import-preview" aria-labelledby="import-preview-title">
              <div className="timetable-import-preview-heading">
                <div>
                  <span className="eyebrow">EDITABLE EXTRACTION PREVIEW</span>
                  <h3 id="import-preview-title">Review every session</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-soft"
                  onClick={() =>
                    setDrafts((current) => [
                      ...current,
                      blankDraft(sourceName || 'Manual entry', current.length),
                    ])
                  }
                >
                  <Plus size={16} /> Add row
                </button>
              </div>
              <p className="muted tiny">
                Blank fields are never guessed. Rows with issues cannot be added until you complete
                them. Possible duplicates are excluded unless you explicitly include them.
              </p>
              <div className="timetable-import-rows">
                {drafts.map((draft, index) => {
                  const conflict = conflicts.get(draft.id);
                  const summary = conflictSummary(conflict);
                  return (
                    <article className="timetable-import-row" key={draft.id}>
                      <div className="timetable-import-row-heading">
                        <b>Row {index + 1} · {draft.subject || 'Needs a subject'}</b>
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={draft.include}
                            onChange={(event) =>
                              setDrafts((current) =>
                                current.map((item) =>
                                  item.id === draft.id
                                    ? { ...item, include: event.target.checked, duplicateOverride: event.target.checked }
                                    : item,
                                ),
                              )
                            }
                          />
                          Include
                        </label>
                        <button
                          type="button"
                          className="icon-button danger"
                          aria-label={`Delete import row ${index + 1}`}
                          onClick={() => remove(draft.id)}
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                      <div className="timetable-import-fields">
                        <label>
                          Subject
                          <input className="input" value={draft.subject} onChange={(event) => update(draft.id, { subject: event.target.value })} />
                        </label>
                        <label>
                          Recurrence
                          <select className="input" value={draft.recurrence} onChange={(event) => update(draft.id, { recurrence: event.target.value as 'weekly' | 'once' })}>
                            <option value="weekly">Weekly class</option>
                            <option value="once">One-off event</option>
                          </select>
                        </label>
                        {draft.recurrence === 'weekly' ? (
                          <label>
                            Weekday
                            <select className="input" value={draft.day ?? ''} onChange={(event) => update(draft.id, { day: event.target.value === '' ? null : Number(event.target.value) })}>
                              <option value="">Choose weekday</option>
                              {WEEKDAY_NAMES.map((name, day) => <option key={name} value={day}>{name}</option>)}
                            </select>
                          </label>
                        ) : (
                          <label>
                            Event date
                            <input className="input" type="date" value={draft.date} onChange={(event) => update(draft.id, { date: event.target.value })} />
                          </label>
                        )}
                        <label>
                          Start time
                          <input className="input" type="time" value={draft.start} onChange={(event) => update(draft.id, { start: event.target.value })} />
                        </label>
                        <label>
                          End time
                          <input className="input" type="time" value={draft.end} onChange={(event) => update(draft.id, { end: event.target.value })} />
                        </label>
                        <label>
                          Location
                          <input className="input" value={draft.location} onChange={(event) => update(draft.id, { location: event.target.value })} />
                        </label>
                        <label>
                          Teacher
                          <input className="input" value={draft.teacher} onChange={(event) => update(draft.id, { teacher: event.target.value })} />
                        </label>
                        <label>
                          Semester
                          <input className="input" value={draft.semester} onChange={(event) => update(draft.id, { semester: event.target.value })} />
                        </label>
                        {draft.recurrence === 'weekly' && (
                          <>
                            <label>
                              Recurrence start (optional)
                              <input className="input" type="date" value={draft.recurrenceStart} onChange={(event) => update(draft.id, { recurrenceStart: event.target.value })} />
                            </label>
                            <label>
                              Recurrence end (optional)
                              <input className="input" type="date" value={draft.recurrenceEnd} onChange={(event) => update(draft.id, { recurrenceEnd: event.target.value })} />
                            </label>
                          </>
                        )}
                      </div>
                      {draft.issues.length > 0 && (
                        <p className="timetable-import-issues" role="alert">
                          <AlertCircle size={15} /> {draft.issues.join(' ')}
                        </p>
                      )}
                      {summary && (
                        <p className="timetable-import-conflict">
                          <AlertCircle size={15} /> {summary}
                          {conflict?.duplicate.length ? <small> {conflict.duplicate.join(', ')}</small> : null}
                          {conflict?.overlaps.length ? <small> {conflict.overlaps.join(', ')}</small> : null}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
              <div className="button-row timetable-import-actions">
                <button type="button" className="btn btn-soft" onClick={onClose}>Cancel</button>
                <button type="button" className="btn btn-primary btn-add" onClick={requestConfirmation} disabled={busy || !included.length}>
                  <FileText size={16} /> Review import
                </button>
              </div>
            </section>
          )}
        </div>
      </Modal>

      {confirmOpen && (
        <Modal title="Confirm timetable import" onClose={() => setConfirmOpen(false)}>
          <div className="stack-form">
            <p>
              Add <b>{included.length}</b> reviewed session{included.length === 1 ? '' : 's'} to
              Trackly’s local calendar? Nothing will be sent to Google Calendar automatically.
            </p>
            {hasConflicts && (
              <div className="inline-error" role="alert">
                <b>Review needed</b>
                <p>{duplicateCount ? `${duplicateCount} row(s) may duplicate existing sessions.` : ''}</p>
                <p>{overlapCount ? `${overlapCount} row(s) overlap another session.` : ''}</p>
                <p className="muted tiny">Duplicates are excluded by default. Overlaps are shown, not silently resolved.</p>
              </div>
            )}
            {hasConflicts && (
              <label className="checkbox-label">
                <input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
                I reviewed the duplicates and overlaps above.
              </label>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="button-row">
              <button type="button" className="btn btn-soft" onClick={() => setConfirmOpen(false)}>Back to preview</button>
              <button type="button" className="btn btn-primary btn-add" onClick={commit} disabled={hasConflicts && !reviewed}>
                Add to Trackly calendar
              </button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}

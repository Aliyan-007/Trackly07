import { Modal } from './Modal';
import { Trash2 } from '../shared/Icons';

export function ConfirmDialog({
  title,
  description,
  onCancel,
  onConfirm,
  confirmLabel = 'Delete forever',
  cancelLabel = 'Keep it',
}: {
  title: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  cancelLabel?: string;
}) {
  return (
    <Modal title={title} onClose={onCancel}>
      <div className="confirm-dialog">
        <span className="confirm-icon" aria-hidden="true">
          <Trash2 size={21} />
        </span>
        <p>{description}</p>
        <div className="confirm-actions">
          <button type="button" className="btn btn-soft" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="button" className="btn confirm-delete" onClick={onConfirm}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}

import { Modal } from './Modal';
import { Trash2 } from '../shared/Icons';

export function ConfirmDialog({
  title,
  description,
  onCancel,
  onConfirm,
}: {
  title: string;
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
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
            Keep it
          </button>
          <button type="button" className="btn confirm-delete" onClick={onConfirm}>
            Delete forever
          </button>
        </div>
      </div>
    </Modal>
  );
}

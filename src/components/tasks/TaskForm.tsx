import { useState } from 'react';
import { Modal } from '../ui/Modal';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { localDate } from '../../utils/date';
import type { Priority } from '../../types';

/** Shared by the Tasks page and Dashboard so Add always opens the real form. */
export function TaskForm({ onClose }: { onClose: () => void }) {
  const add = useTracklyStore((state) => state.addTask);
  const [title, setTitle] = useState('');
  const [subject, setSubject] = useState('');
  const [due, setDue] = useState(localDate());
  const [priority, setPriority] = useState<Priority>('medium');

  return (
    <Modal title="Add a task" onClose={onClose}>
      <form
        className="stack-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (!title.trim()) return;
          add({
            title: title.trim(),
            subject: subject.trim() || 'General',
            due,
            priority,
            status: 'todo',
            tags: [],
          });
          onClose();
        }}
      >
        <label>
          Task title
          <input
            autoFocus
            className="input"
            required
            placeholder="What needs doing?"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        <label>
          Subject or category
          <input
            className="input"
            placeholder="Subject or category"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
          />
        </label>
        <div className="form-row task-date-priority">
          <label>
            Due date
            <input
              className="input"
              type="date"
              value={due}
              onChange={(event) => setDue(event.target.value)}
            />
          </label>
          <label>
            Priority
            <select
              className="input"
              value={priority}
              onChange={(event) => setPriority(event.target.value as Priority)}
            >
              <option value="high">High priority</option>
              <option value="medium">Medium priority</option>
              <option value="low">Low priority</option>
            </select>
          </label>
        </div>
        <button className="btn btn-primary btn-add" type="submit">
          Add task
        </button>
      </form>
    </Modal>
  );
}

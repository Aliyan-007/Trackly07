import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { ContextualAI } from '../components/shared/ContextualAI';
import { ActionMenu } from '../components/shared/ActionMenu';
import { TaskForm } from '../components/tasks/TaskForm';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { useCloudSync } from '../contexts/CloudSync';
import { Modal } from '../components/ui/Modal';
import { ConfirmDialog } from '../components/ui/ConfirmDialog';
import { EmptyState } from '../components/shared/Feedback';
import { Plus, Search, Trash2, PanelRight, Sparkles } from '../components/shared/Icons';
import type { Priority, Task } from '../types';
import { localDate } from '../utils/date';

const priorityClass: Record<Priority, string> = {
  high: 'task-priority-high',
  medium: 'task-priority-medium',
  low: 'task-priority-low',
};

export function Tasks() {
  const { tasks, updateTask, deleteTask } = useTracklyStore();
  const { status: cloudStatus } = useCloudSync();
  const [, navigate] = useLocation();
  const search = useSearch();
  const handledWidgetSearch = useRef('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all');
  const [add, setAdd] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [selected, setSelected] = useState<Task | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  // Consume credential-free widget navigation once. Quick add uses the same
  // TaskForm as the in-app Add action; task taps open the existing detail modal.
  useEffect(() => {
    if (!search || handledWidgetSearch.current === search) return;
    const params = new URLSearchParams(search);
    const addTask = params.get('add') === '1';
    const taskId = params.get('task');
    if (!addTask && !taskId) return;
    if (taskId && (cloudStatus === 'idle' || cloudStatus === 'loading')) return;
    handledWidgetSearch.current = search;
    if (addTask) setAdd(true);
    if (taskId) {
      const task = tasks.find((item) => item.id === taskId);
      if (task && params.get('action') === 'toggle') {
        updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' });
      } else if (task) {
        setSelected(task);
      }
    }
    navigate('/tasks', { replace: true });
  }, [search, tasks, updateTask, cloudStatus, navigate]);

  const list = tasks.filter((task) => {
    if (task.archived || !task.title.toLowerCase().includes(query.toLowerCase())) return false;
    if (filter === 'done') return task.status === 'done';
    if (filter === 'open') return task.status !== 'done';
    return true;
  });

  const updateSelected = (patch: Partial<Task>) => {
    if (!selected) return;
    updateTask(selected.id, patch);
    setSelected({ ...selected, ...patch });
  };

  return (
    <Page
      title="Tasks"
      eyebrow="Keep the next thing clear"
      actions={
        <>
          <ContextualAI
            feature="tasks"
            defaultPrompt="Help me prioritize and break down my current tasks."
            open={aiOpen}
            onOpenChange={setAiOpen}
            hideTrigger
          />
          <ActionMenu
            label="Task actions: ask AI or add"
            actions={[
              {
                id: 'ask-ai',
                label: 'Ask AI',
                icon: <Sparkles size={17} />,
                onSelect: () => setAiOpen(true),
              },
              {
                id: 'add',
                label: 'Add',
                icon: <Plus size={17} />,
                onSelect: () => setAdd(true),
              },
            ]}
          />
        </>
      }
    >
      <div className="card task-workspace">
        <div className="task-tools">
          <div className="search-field">
            <Search size={18} aria-hidden="true" />
            <input
              className="input"
              aria-label="Search tasks"
              placeholder="Search your tasks"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <label className="filter-field">
            <span className="sr-only">Filter tasks</span>
            <select
              className="input"
              aria-label="Filter tasks"
              value={filter}
              onChange={(event) => setFilter(event.target.value as typeof filter)}
            >
              <option value="all">All work</option>
              <option value="open">Open tasks</option>
              <option value="done">Completed</option>
            </select>
          </label>
        </div>

        {!list.length && (
          <EmptyState
            title={tasks.length ? 'No tasks match this view.' : 'A clear list starts here.'}
            description={
              tasks.length
                ? 'Try another search or clear the filter to see your work.'
                : 'Add the next thing that matters and Trackly will keep it in one place.'
            }
            action={tasks.length ? 'Clear filters' : 'Add your first task'}
            actionClassName={tasks.length ? '' : 'btn-add'}
            onAction={() => {
              if (tasks.length) {
                setQuery('');
                setFilter('all');
              } else {
                setAdd(true);
              }
            }}
          />
        )}

        {list.length > 0 &&
          (['doing', 'todo', 'done'] as const).map((status) => {
            const rows = list.filter((task) => task.status === status);
            return (
              <section key={status} className="task-group" aria-labelledby={`task-group-${status}`}>
                <h2 className="task-group-heading" id={`task-group-${status}`}>
                  {status === 'doing' ? 'In progress' : status === 'todo' ? 'Up next' : 'Completed'}{' '}
                  <span>({rows.length})</span>
                </h2>
                {rows.map((task) => (
                  <div
                    key={task.id}
                    className={`task-row${task.due < localDate() && task.status !== 'done' ? ' overdue' : ''}`}
                    data-status={task.status}
                    data-overdue={task.due < localDate() && task.status !== 'done' ? 'true' : undefined}
                  >
                    <button
                      aria-label={`${task.status === 'done' ? 'Reopen' : 'Complete'} ${task.title}`}
                      aria-pressed={task.status === 'done'}
                      className={'task-toggle' + (task.status === 'done' ? ' completed' : '')}
                      onClick={() =>
                        updateTask(task.id, { status: task.status === 'done' ? 'todo' : 'done' })
                      }
                    >
                      {task.status === 'done' ? '✓' : ''}
                    </button>
                    <button
                      type="button"
                      className="task-info"
                      aria-label={`Edit task: ${task.title}`}
                      onClick={() => setSelected(task)}
                    >
                      <span className="task-title">{task.title}</span>
                      <span className="muted task-meta">
                        {task.subject} · due {task.due}
                      </span>
                    </button>
                    <span className={`pill task-priority ${priorityClass[task.priority]}`}>
                      {task.priority}
                    </span>
                    <button
                      onClick={() => setSelected(task)}
                      aria-label={`Open ${task.title}`}
                      className="task-open"
                    >
                      <PanelRight size={19} />
                    </button>
                  </div>
                ))}
                {!rows.length && (
                  <p className="task-empty muted">
                    {query || filter !== 'all'
                      ? 'No tasks match this view. Try clearing the filter.'
                      : 'Nothing here yet.'}
                  </p>
                )}
              </section>
            );
          })}
      </div>

      {add && <TaskForm onClose={() => setAdd(false)} />}

      {selected && (
        <Modal title="Task details" onClose={() => setSelected(null)}>
          <div className="stack-form">
            <label>
              Task title
              <input
                className="input"
                value={selected.title}
                onChange={(event) => updateSelected({ title: event.target.value })}
              />
            </label>
            <label>
              Subject or category
              <input
                className="input"
                value={selected.subject}
                onChange={(event) => updateSelected({ subject: event.target.value })}
              />
            </label>
            <div className="form-row">
              <label>
                Due date
                <input
                  className="input"
                  type="date"
                  value={selected.due}
                  onChange={(event) => updateSelected({ due: event.target.value })}
                />
              </label>
              <label>
                Priority
                <select
                  className="input"
                  value={selected.priority}
                  onChange={(event) => updateSelected({ priority: event.target.value as Priority })}
                >
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </label>
            </div>
            <div className="button-row">
              <button
                className="btn btn-soft"
                onClick={() =>
                  updateSelected({ status: selected.status === 'done' ? 'todo' : 'done' })
                }
              >
                {selected.status === 'done' ? 'Reopen task' : 'Mark complete'}
              </button>
              <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
                <Trash2 size={17} /> Delete
              </button>
            </div>
          </div>
        </Modal>
      )}

      {confirmDelete && selected && (
        <ConfirmDialog
          title="Delete this task?"
          description={`“${selected.title}” will be removed from your workspace. You cannot undo this action.`}
          onCancel={() => setConfirmDelete(false)}
          onConfirm={() => {
            deleteTask(selected.id);
            setConfirmDelete(false);
            setSelected(null);
          }}
        />
      )}
    </Page>
  );
}

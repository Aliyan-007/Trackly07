import { useState } from 'react';
import { addDays, friendlyDate, localDate, sameEvent, weekStart } from '../utils/date';
import { quoteOfTheDay } from '../utils/quotes';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSync';
import { RealtimeSchedule } from '../components/timetable/RealtimeSchedule';
import { ContextualAI } from '../components/shared/ContextualAI';
import { ActionMenu } from '../components/shared/ActionMenu';
import { ProgressBar } from '../components/shared/ProgressBar';
import { DashboardSkeleton } from '../components/shared/Feedback';
import { DashboardWidget } from '../components/dashboard/DashboardWidget';
import { TaskForm } from '../components/tasks/TaskForm';
import { paletteColor } from '../utils/palette';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import {
  BookHeart,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  CheckSquare,
  Plus,
  Sparkles,
} from '../components/shared/Icons';

const activityStreak = (dates: string[]) => {
  const set = new Set(dates);
  let count = 0;
  const cursor = new Date();
  while (set.has(localDate(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
};

export function Dashboard() {
  const quote = quoteOfTheDay();
  const { user, configured } = useAuth();
  const { status } = useCloudSync();
  const [aiOpen, setAiOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const firstName =
    user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there';
  const { tasks, habits, schedule, journalEntries, preferences, toggleHabit } = useTracklyStore();
  const today = localDate();
  const now = new Date();
  const pending = tasks.filter((task) => task.status !== 'done' && !task.archived);
  const todayTasks = tasks.filter((task) => !task.archived && task.due === today);
  const doneToday = todayTasks.filter((task) => task.status === 'done').length;
  const pendingToday = todayTasks.filter((task) => task.status !== 'done');
  const completedToday = habits.filter((habit) => habit.completed.includes(today)).length;
  const remainingHabits = habits.length - completedToday;
  const todayEvents = schedule
    .filter((item) => sameEvent(item, now))
    .sort((a, b) => a.start.localeCompare(b.start));
  const recentThought = journalEntries[0];
  const doneTasks = tasks.filter((task) => task.status === 'done' && !task.archived).length;
  const checkins = habits.reduce((total, habit) => total + habit.completed.length, 0);
  const hasInsights = tasks.length > 0 || habits.length > 0 || schedule.length > 0;
  const streak = activityStreak(habits.flatMap((habit) => habit.completed));
  const weekStartDate = weekStart(now, preferences.weekStartsMonday);
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStartDate, index);
    const key = localDate(date);
    return {
      key,
      label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date),
      value:
        schedule.filter((item) => sameEvent(item, date)).length +
        tasks.filter((task) => !task.archived && task.due === key).length,
    };
  });
  const maxWeek = Math.max(1, ...week.map((day) => day.value));
  const todayLabel = new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  }).format(now);
  const reminderItems = [
    ...(preferences.reminders.classes && todayEvents[0]
      ? [`Class today: ${todayEvents[0].title} at ${todayEvents[0].start}`]
      : []),
    ...(preferences.reminders.tasks
      ? pending
          .filter((task) => task.due === today)
          .slice(0, 2)
          .map((task) => `Due today: ${task.title}`)
      : []),
    ...(preferences.reminders.overdue
      ? pending
          .filter((task) => task.due < today)
          .slice(0, 2)
          .map((task) => `Overdue: ${task.title}`)
      : []),
    ...(preferences.reminders.habits
      ? habits
          .filter((habit) => !habit.completed.includes(today))
          .slice(0, 2)
          .map((habit) => `Check in: ${habit.name}`)
      : []),
  ];
  const title = `Good ${now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening'}, ${firstName}.`;
  const actions = (
    <>
      <ContextualAI
        feature="your overview"
        defaultPrompt="Prioritize my work today and suggest a realistic plan."
        open={aiOpen}
        onOpenChange={setAiOpen}
        hideTrigger
      />
      <ActionMenu
        label="Dashboard actions: ask AI or add"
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
            onSelect: () => setAddOpen(true),
          },
        ]}
      />
    </>
  );

  return (
    <Page title={title} eyebrow={friendlyDate()} actions={actions}>
      {configured && user && status === 'loading' ? (
        <DashboardSkeleton />
      ) : (
        <>
          <RealtimeSchedule />
          {reminderItems.length > 0 && (
            <section className="card reminder-center" aria-label="Gentle reminders">
              <div className="card-heading">
                <div>
                  <h2>Gentle reminders</h2>
                  <p className="muted">A few prompts based on your reminder settings.</p>
                </div>
              </div>
              <ul>
                {reminderItems.map((item, index) => (
                  <li key={`${index}-${item}`}>{item}</li>
                ))}
              </ul>
            </section>
          )}

          <div className="dashboard-widget-grid" aria-label="Today widgets">
            <DashboardWidget
              widget="calendar"
              href="/timetable"
              openLabel="Open Calendar"
              icon={<CalendarDays size={19} />}
              eyebrow="Calendar"
              title="Today’s schedule"
              footer={`${todayEvents.length} ${todayEvents.length === 1 ? 'session' : 'sessions'} today`}
            >
              <div className="widget-date">{todayLabel}</div>
              {todayEvents.length ? (
                <div className="widget-list">
                  {todayEvents.slice(0, 2).map((item) => (
                    <div className="widget-list-row" key={item.id}>
                      <time>{item.start}</time>
                      <span
                        className="schedule-color"
                        style={{ background: paletteColor(item.color) }}
                      />
                      <span>
                        <b>{item.title}</b>
                        <small>
                          {item.end} · {item.location || 'Focus block'}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="widget-empty muted">
                  No sessions today. Open Calendar to plan your week.
                </p>
              )}
            </DashboardWidget>

            <DashboardWidget
              widget="tasks"
              href="/tasks"
              openLabel="Open Tasks"
              icon={<CheckSquare size={19} />}
              eyebrow="Tasks"
              title="Today’s focus"
              footer={`${doneToday} complete`}
            >
              <div className="widget-metric">
                <strong>
                  {doneToday}
                  <span> / {todayTasks.length}</span>
                </strong>
                <span>{pendingToday.length} remaining</span>
              </div>
              <ProgressBar
                value={doneToday}
                max={todayTasks.length}
                label="Today’s task progress"
              />
              {pendingToday.length ? (
                <div className="widget-list compact">
                  {pendingToday.slice(0, 2).map((task) => (
                    <div className="widget-list-row simple" key={task.id}>
                      <span>
                        <b>{task.title}</b>
                        <small>
                          {task.subject} · due {task.due === today ? 'today' : task.due}
                        </small>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="widget-empty muted">No pending tasks due today.</p>
              )}
            </DashboardWidget>

            <DashboardWidget
              widget="habits"
              href="/habits"
              openLabel="Open Habits"
              icon={<BookOpen size={19} />}
              eyebrow="Habits"
              title="Small promises"
              footer={`${streak} day activity streak`}
            >
              <div className="widget-metric">
                <strong>
                  {completedToday}
                  <span> / {habits.length}</span>
                </strong>
                <span>{remainingHabits} remaining</span>
              </div>
              <ProgressBar
                value={completedToday}
                max={habits.length}
                label="Today’s habit progress"
              />
              {habits.length ? (
                <div className="widget-list compact dashboard-habits">
                  {habits.slice(0, 3).map((habit) => {
                    const yes = habit.completed.includes(today);
                    return (
                      <button
                        type="button"
                        onClick={() => toggleHabit(habit.id)}
                        key={habit.id}
                        className={'habit-toggle' + (yes ? ' completed' : '')}
                        aria-pressed={yes}
                      >
                        <span className="habit-check" aria-hidden="true">
                          {yes ? '✓' : ''}
                        </span>
                        <span>{habit.name}</span>
                        <small>
                          {habit.completed.length}/{habit.target}
                        </small>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <p className="widget-empty muted">No habits yet. Open Habits to choose one.</p>
              )}
            </DashboardWidget>

            <DashboardWidget
              widget="insights"
              href="/analytics"
              openLabel="Open Insights"
              icon={<ChartNoAxesCombined size={19} />}
              eyebrow="Insights"
              title="Your progress"
              footer="Built from your activity"
            >
              {hasInsights ? (
                <>
                  <div className="widget-stats">
                    <span>
                      <strong>{doneTasks}</strong> tasks completed
                    </span>
                    <span>
                      <strong>{checkins}</strong> habit check-ins
                    </span>
                    <span>
                      <strong>{schedule.length}</strong> planned sessions
                    </span>
                  </div>
                  <ProgressBar
                    value={doneTasks}
                    max={tasks.filter((task) => !task.archived).length}
                    label="Overall task completion"
                  />
                  <p className="widget-empty muted">
                    {streak
                      ? `${streak} day activity streak from your habit check-ins.`
                      : 'Your insights will grow with each check-in.'}
                  </p>
                </>
              ) : (
                <p className="widget-empty muted">
                  Complete a task, check in with a habit, or plan a session to begin your insights.
                </p>
              )}
            </DashboardWidget>

            <DashboardWidget
              widget="thoughts"
              href="/journal"
              openLabel="Open Journal"
              icon={<BookHeart size={19} />}
              eyebrow="Thoughts"
              title="Recent reflection"
              footer="Your private journal"
              className="thoughts-widget"
            >
              {recentThought ? (
                <div className="thought-preview">
                  <span className="pill">{recentThought.mood}</span>
                  <h3>{recentThought.title || 'Today’s entry'}</h3>
                  <p className="muted">
                    {recentThought.content
                      ? recentThought.content.length > 150
                        ? `${recentThought.content.slice(0, 150)}…`
                        : recentThought.content
                      : 'No writing yet. Return to this entry when you are ready.'}
                  </p>
                </div>
              ) : (
                <p className="widget-empty muted">
                  No thoughts yet. Open Journal to write your first reflection.
                </p>
              )}
            </DashboardWidget>
          </div>

          <section className="card quote-card">
            <span className="eyebrow">A thought for today</span>
            <blockquote className="serif">“{quote[0]}”</blockquote>
            <div className="muted tiny">— {quote[1]}</div>
          </section>

          <section className="card week-glance">
            <div className="card-heading">
              <div>
                <h2>This week, in a glance</h2>
                <p className="muted">
                  {doneTasks} tasks complete · {week.reduce((sum, day) => sum + day.value, 0)} plans
                  and deadlines
                </p>
              </div>
            </div>
            <div
              className="week-bars"
              aria-label="Scheduled sessions and task deadlines for each day this week"
            >
              {week.map((day) => (
                <div key={day.key} className="week-bar" title={`${day.label}: ${day.value}`}>
                  <span className="week-bar-value">{day.value}</span>
                  <span
                    className="week-bar-track"
                    style={{ height: `${Math.max(12, (day.value / maxWeek) * 100)}%` }}
                  />
                  <small>{day.label}</small>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      {addOpen && <TaskForm onClose={() => setAddOpen(false)} />}
    </Page>
  );
}

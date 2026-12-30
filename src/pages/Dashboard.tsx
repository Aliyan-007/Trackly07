import { addDays, friendlyDate, localDate, sameEvent, weekStart } from '../utils/date';
import { quoteOfTheDay } from '../utils/quotes';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSync';
import { RealtimeSchedule } from '../components/timetable/RealtimeSchedule';
import { ContextualAI } from '../components/shared/ContextualAI';
import { DashboardSkeleton } from '../components/shared/Feedback';
import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import { CalendarDays, Flame, Plus, ChevronRight, ArrowUpRight } from '../components/shared/Icons';
import { Link } from 'wouter';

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
  const firstName =
    user?.user_metadata?.full_name?.split(' ')[0] || user?.email?.split('@')[0] || 'there';
  const { tasks, habits, schedule, preferences, toggleHabit } = useTracklyStore();
  const today = localDate();
  const now = new Date();
  const pending = tasks.filter((task) => task.status !== 'done' && !task.archived);
  const done = tasks.filter((task) => task.status === 'done').length;
  const streak = activityStreak(habits.flatMap((habit) => habit.completed));
  const classes = schedule
    .filter((item) => sameEvent(item, now))
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 3);
  const completedToday = habits.filter((habit) => habit.completed.includes(today)).length;
  const weekStartDate = weekStart(now, preferences.weekStartsMonday);
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = addDays(weekStartDate, index);
    const key = localDate(date);
    return {
      key,
      label: new Intl.DateTimeFormat(undefined, { weekday: 'short' }).format(date),
      value:
        schedule.filter((item) => sameEvent(item, date)).length +
        tasks.filter((task) => task.due === key).length,
    };
  });
  const maxWeek = Math.max(1, ...week.map((day) => day.value));
  const reminderItems = [
    ...(preferences.reminders.classes && classes[0]
      ? [`Class today: ${classes[0].title} at ${classes[0].start}`]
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
  const title = `Good ${new Date().getHours() < 12 ? 'morning' : new Date().getHours() < 17 ? 'afternoon' : 'evening'}, ${firstName}.`;
  const actions = (
    <>
      <ContextualAI
        feature="your overview"
        defaultPrompt="Prioritize my work today and suggest a realistic plan."
      />
      <Link href="/tasks" className="btn btn-primary">
        <Plus size={17} /> Add task
      </Link>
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
          <div className="dashboard-grid">
            <section className="card dash-card today-rhythm">
              <div className="card-heading">
                <div>
                  <h2>Today’s rhythm</h2>
                  <p className="muted">A few things worth your attention.</p>
                </div>
                <CalendarDays size={20} aria-hidden="true" />
              </div>
              <div className="dashboard-schedule">
                {classes.length ? (
                  classes.map((item) => (
                    <div className="schedule-preview" key={item.id}>
                      <time>{item.start}</time>
                      <span className="schedule-color" style={{ background: item.color }} />
                      <div>
                        <b>{item.title}</b>
                        <small>
                          {item.end} · {item.location || 'Focus block'}
                        </small>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="muted">No classes scheduled today. A good day for focused work.</p>
                )}
              </div>
              <Link href="/timetable" className="text-link">
                View week <ChevronRight size={16} />
              </Link>
            </section>

            <Link href="/analytics" className="card dash-card streak-card">
              <span className="eyebrow">Study streak</span>
              <div className="streak-value serif">
                <Flame size={28} fill="currentColor" aria-hidden="true" />
                {streak} {streak === 1 ? 'day' : 'days'}
              </div>
              <p>
                {streak
                  ? 'You’re building a rhythm. One small check-in today keeps it going.'
                  : 'Your streak starts with one small check-in today.'}
              </p>
              <span className="text-link">
                See insights <ArrowUpRight size={16} />
              </span>
            </Link>

            <section className="card dash-card">
              <div className="card-heading">
                <div>
                  <h2>In focus</h2>
                  <p className="muted">Next up, not everything.</p>
                </div>
                <span className="pill">{pending.length} open</span>
              </div>
              <div className="dashboard-tasks">
                {pending.slice(0, 3).map((task) => (
                  <Link href="/tasks" className="task-preview" key={task.id}>
                    <span
                      className={`priority-dot ${task.priority}`}
                      aria-label={`${task.priority} priority`}
                    />
                    <span>
                      <b>{task.title}</b>
                      <small>
                        {task.subject} · due {task.due === today ? 'today' : task.due}
                      </small>
                    </span>
                    <ArrowUpRight size={17} aria-hidden="true" />
                  </Link>
                ))}
                {!pending.length && (
                  <p className="muted">Everything is complete. Enjoy the clear space.</p>
                )}
              </div>
              <Link href="/tasks" className="text-link">
                Open tasks <ChevronRight size={16} />
              </Link>
            </section>

            <section className="card dash-card">
              <div className="card-heading">
                <div>
                  <h2>Small promises</h2>
                  <p className="muted">Your habits for today.</p>
                </div>
                <span className="habit-count">
                  {completedToday}/{habits.length}
                </span>
              </div>
              <div className="dashboard-habits">
                {habits.map((habit) => {
                  const yes = habit.completed.includes(today);
                  return (
                    <button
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
                {!habits.length && <p className="muted">Add a small habit to begin.</p>}
              </div>
              <Link href="/habits" className="text-link">
                Manage habits <ChevronRight size={16} />
              </Link>
            </section>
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
                  {done} tasks complete · {week.reduce((sum, day) => sum + day.value, 0)} plans and
                  deadlines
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
    </Page>
  );
}

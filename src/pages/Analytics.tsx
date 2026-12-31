import { Page } from '../layouts/AppLayout';
import { useTracklyStore } from '../stores/useTracklyStore';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';

export function Analytics() {
  const { tasks, habits, schedule } = useTracklyStore();
  const done = tasks.filter((task) => task.status === 'done').length;
  const open = tasks.filter((task) => task.status !== 'done').length;
  const checkins = habits.reduce((total, habit) => total + habit.completed.length, 0);

  if (!tasks.length && !habits.length && !schedule.length)
    return (
      <Page title="Insights" eyebrow="Built from your activity">
        <section className="card empty-state" role="status">
          <h2 className="serif">Your story starts here.</h2>
          <p>
            Complete a task, check in with a habit, or schedule a study session. Your private
            insights will grow from your own data.
          </p>
        </section>
      </Page>
    );

  const weekly = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day, index) => ({
    day,
    value: tasks.filter(
      (task) =>
        task.status === 'done' &&
        new Date(task.completedAt || task.createdAt).getDay() === (index + 1) % 7,
    ).length,
  }));
  const status = [
    { name: 'Done', value: done, color: 'var(--t-graphic-5)' },
    { name: 'Open', value: open, color: 'var(--t-graphic-2)' },
  ];
  const stats = [
    ['Completed tasks', String(done), 'recorded'],
    ['Habit check-ins', String(checkins), 'recorded'],
    ['Planned sessions', String(schedule.length), 'on your timetable'],
  ];

  return (
    <Page title="Insights" eyebrow="Built from your activity">
      <div className="analytics-grid">
        <section className="card chart-card">
          <h2>Weekly momentum</h2>
          <p className="muted">Completed tasks by the day they were recorded.</p>
          <div className="chart-frame chart-frame-wide">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={weekly} margin={{ top: 12, right: 8, left: -20, bottom: 0 }}>
                <XAxis dataKey="day" />
                <YAxis hide allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="value" fill="var(--t-primary)" radius={[5, 5, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <ul className="sr-only">
            {weekly.map((day) => (
              <li key={day.day}>
                {day.day}: {day.value} completed tasks
              </li>
            ))}
          </ul>
        </section>
        <section className="card chart-card">
          <h2>Task balance</h2>
          <p className="muted">A simple view of your current workload.</p>
          <div className="chart-frame">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={status} dataKey="value" innerRadius={50} outerRadius={70}>
                  {status.map((item) => (
                    <Cell key={item.name} fill={item.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="chart-legend">
            {status.map((item) => (
              <span key={item.name}>
                <i style={{ background: item.color }} /> {item.name}: {item.value}
              </span>
            ))}
          </div>
        </section>
      </div>
      <section className="stats-grid" aria-label="Workspace totals">
        {stats.map(([label, value, note]) => (
          <div className="card stat-card" key={label}>
            <div className="muted">{label}</div>
            <div className="serif stat-value">{value}</div>
            <div className="muted tiny">{note}</div>
          </div>
        ))}
      </section>
    </Page>
  );
}

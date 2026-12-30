import { useEffect, useMemo, useState } from 'react';
import { useTracklyStore } from '../../stores/useTracklyStore';
import { sameEvent } from '../../utils/date';
const minutes = (v: string) => {
  const [a, b] = v.split(':').map(Number);
  return a * 60 + b;
};
export function RealtimeSchedule() {
  const schedule = useTracklyStore((s) => s.schedule);
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const i = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(i);
  }, []);
  const day = now.getDay(),
    current = now.getHours() * 60 + now.getMinutes();
  const today = useMemo(
    () =>
      schedule.filter((x) => sameEvent(x, now)).sort((a, b) => minutes(a.start) - minutes(b.start)),
    [schedule, day],
  );
  const active = today.find((x) => minutes(x.start) <= current && minutes(x.end) > current),
    next = today.find((x) => minutes(x.start) > current);
  const target = active ? minutes(active.end) : next ? minutes(next.start) : 0;
  const diff = Math.max(0, target - current);
  return (
    <section className="card realtime-schedule">
      <div>
        <span className="eyebrow">LIVE SCHEDULE</span>
        <h2>{active ? active.title : next ? `Next: ${next.title}` : 'Your day is clear.'}</h2>
        <p className="muted">
          {active
            ? `${diff} min remaining · ${active.end}`
            : next
              ? `Starts in ${diff} min · ${next.start}`
              : 'No more sessions today.'}
        </p>
      </div>
      <div className={'schedule-pulse ' + (active ? 'active' : '')}>{active ? 'Now' : 'Next'}</div>
    </section>
  );
}

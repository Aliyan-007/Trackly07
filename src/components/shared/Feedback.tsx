import logo from '../../assets/trackly-logo.png';
import { RefreshCw, WifiOff } from './Icons';
import { CircularIndicator } from './CircularIndicator';

export function StartupScreen({
  stage,
  error,
  onRetry,
}: {
  stage: string;
  error?: string;
  onRetry?: () => void;
}) {
  return (
    <main className={`startup-screen${error ? ' has-error' : ''}`}>
      <section className="startup-card" aria-labelledby="startup-title">
        <img src={logo} className="startup-logo" alt="" />
        <span className="eyebrow">TRACKLY</span>
        <h1 id="startup-title" className="serif">
          {error ? 'We couldn’t restore Trackly.' : 'Your workspace is getting ready.'}
        </h1>
        {error ? (
          <>
            <p role="alert">{error}</p>
            {onRetry && (
              <button type="button" className="btn btn-primary" onClick={onRetry}>
                <RefreshCw size={18} /> Try again
              </button>
            )}
          </>
        ) : (
          <p role="status">
            {stage}
            <CircularIndicator className="startup-spinner" />
          </p>
        )}
      </section>
    </main>
  );
}

export function SkeletonBlock({ className = '' }: { className?: string }) {
  return <span className={`skeleton ${className}`} aria-hidden="true" />;
}

export function LoadingState({ label = 'Loading this section…' }: { label?: string }) {
  return (
    <div className="loading-state" role="status">
      <CircularIndicator />
      <h2 className="serif">{label}</h2>
      <p>Your workspace will be ready in a moment.</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
  onAction,
}: {
  title: string;
  description: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <div className="empty-state" role="status">
      <h2 className="serif">{title}</h2>
      <p>{description}</p>
      {action && onAction && (
        <button type="button" className="btn btn-primary" onClick={onAction}>
          {action}
        </button>
      )}
    </div>
  );
}

export function DashboardSkeleton() {
  return (
    <div className="skeleton-page" role="status" aria-label="Loading dashboard">
      <SkeletonBlock className="skeleton-heading" />
      <SkeletonBlock className="skeleton-banner" />
      <div className="skeleton-grid">
        {[0, 1, 2, 3].map((item) => (
          <div className="card skeleton-card" key={item}>
            <SkeletonBlock className="skeleton-title" />
            <SkeletonBlock />
            <SkeletonBlock />
            <SkeletonBlock className="skeleton-short" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading your dashboard…</span>
    </div>
  );
}

export function TimetableSkeleton() {
  return (
    <div className="skeleton-page" role="status" aria-label="Loading timetable">
      <SkeletonBlock className="skeleton-tabs" />
      <div className="card skeleton-calendar">
        {[0, 1, 2, 3].map((item) => (
          <div key={item}>
            <SkeletonBlock className="skeleton-title" />
            <SkeletonBlock />
            <SkeletonBlock className="skeleton-short" />
          </div>
        ))}
      </div>
      <span className="sr-only">Loading your timetable…</span>
    </div>
  );
}

export function ProfileSkeleton() {
  return (
    <div className="settings-stack" role="status" aria-label="Loading profile settings">
      {[0, 1, 2].map((item) => (
        <div className="card skeleton-card" key={item}>
          <SkeletonBlock className="skeleton-title" />
          <SkeletonBlock />
          <SkeletonBlock className="skeleton-short" />
        </div>
      ))}
      <span className="sr-only">Loading your profile settings…</span>
    </div>
  );
}

export function MaterialSkeleton() {
  return (
    <div className="skeleton-list" role="status" aria-label="Loading study materials">
      {[0, 1, 2].map((item) => (
        <div className="card material-item" key={item}>
          <div>
            <SkeletonBlock className="skeleton-title" />
            <SkeletonBlock className="skeleton-short" />
          </div>
          <SkeletonBlock className="skeleton-action" />
        </div>
      ))}
      <span className="sr-only">Loading your study materials…</span>
    </div>
  );
}

export function CloudNotice({
  message,
  offline,
  onRetry,
  busy,
}: {
  message: string;
  offline?: boolean;
  onRetry: () => void;
  busy: boolean;
}) {
  return (
    <aside
      className={`cloud-notice${offline ? ' offline' : ''}`}
      role={offline ? 'status' : 'alert'}
    >
      <div className="cloud-notice-copy">
        {offline && <WifiOff size={19} aria-hidden="true" />}
        <div>
          <b>{offline ? 'You’re offline' : 'Cloud sync needs attention'}</b>
          <p>{message}</p>
        </div>
      </div>
      <button type="button" className="btn btn-soft" disabled={busy} onClick={onRetry}>
        <RefreshCw size={17} className={busy ? 'spin' : ''} />
        {busy ? 'Retrying…' : 'Retry sync'}
      </button>
    </aside>
  );
}

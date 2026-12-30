import logo from '../assets/trackly-logo.png';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../contexts/AuthContext';
import { useCloudSync } from '../contexts/CloudSync';
import { CloudNotice } from '../components/shared/Feedback';
import { Link, useLocation } from 'wouter';
import {
  LayoutDashboard,
  CalendarDays,
  CheckSquare,
  ChartNoAxesCombined,
  Settings,
  BookOpen,
  StickyNote,
  BookHeart,
  Files,
  Sparkles,
  MoreHorizontal,
  LogOut,
  ChevronLeft,
} from '../components/shared/Icons';
import { Modal } from '../components/ui/Modal';

const nav = [
  { href: '/app', label: 'Overview', Icon: LayoutDashboard },
  { href: '/timetable', label: 'Timetable', Icon: CalendarDays },
  { href: '/tasks', label: 'Tasks', Icon: CheckSquare },
  { href: '/habits', label: 'Habits', Icon: BookOpen },
  { href: '/analytics', label: 'Insights', Icon: ChartNoAxesCombined },
  { href: '/notes', label: 'Notes', Icon: StickyNote },
  { href: '/journal', label: 'Journal', Icon: BookHeart },
  { href: '/study-files', label: 'Study Files', Icon: Files },
  { href: '/assistant', label: 'AI companion', Icon: Sparkles },
] as const;
const settingsNav = { href: '/settings', label: 'Settings', Icon: Settings } as const;
const primaryNav = [nav[0], nav[1], nav[2]];
const moreNav = [...nav.slice(3), settingsNav];

export function AppLayout({ children }: { children: ReactNode }) {
  const [location, navigate] = useLocation();
  const [moreOpen, setMoreOpen] = useState(false);
  const navigationStack = useRef<string[]>([location]);
  const { user, signOut } = useAuth();
  const { error: cloudError, online, status: cloudStatus, retry } = useCloudSync();
  const displayName =
    user?.user_metadata?.full_name || user?.email?.split('@')[0] || 'Demo student';

  useEffect(() => setMoreOpen(false), [location]);

  useEffect(() => {
    const stack = navigationStack.current;
    if (stack[stack.length - 1] !== location) stack.push(location);
  }, [location]);

  const goBack = () => {
    const stack = navigationStack.current;
    if (stack.length > 1) {
      stack.pop();
      navigate(stack[stack.length - 1] || '/app');
    } else {
      navigationStack.current = ['/app'];
      navigate('/app');
    }
  };

  return (
    <div className="app-shell">
      <header className="mobile-app-header">
        {location === '/app' ? (
          <span className="mobile-header-spacer" aria-hidden="true" />
        ) : (
          <button
            type="button"
            className="icon-button mobile-back-button"
            aria-label="Back"
            onClick={goBack}
          >
            <ChevronLeft size={23} aria-hidden="true" />
          </button>
        )}
        <Link href="/app" className="mobile-header-brand" aria-label="Trackly dashboard">
          <img src={logo} className="brand-logo" alt="" />
          <b>Trackly</b>
        </Link>
        <Link
          href="/settings"
          className="icon-button mobile-settings-button"
          aria-label="Settings"
        >
          <Settings size={21} aria-hidden="true" />
        </Link>
      </header>

      <aside className="desktop-sidebar">
        <Link href="/app" className="sidebar-brand">
          <img src={logo} className="brand-logo" alt="Trackly logo" />
          <b className="trackly-word">Trackly</b>
        </Link>
        <nav className="sidebar-nav" aria-label="Workspace">
          {nav.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className={'nav-link ' + (location === href ? 'active' : '')}
            >
              <Icon size={17} />
              {label}
            </Link>
          ))}
        </nav>
        <div className="sidebar-settings">
          <Link
            href="/settings"
            className={'nav-link ' + (location === '/settings' ? 'active' : '')}
          >
            <Settings size={17} />
            Settings
          </Link>
        </div>
        <div className="sidebar-account">
          <b>{displayName}</b>
          <button type="button" onClick={() => void signOut()}>
            Log out
          </button>
        </div>
      </aside>

      <main className={`app-main${location === '/assistant' ? ' ai-main' : ''}`}>
        {(cloudError || !online) && (
          <CloudNotice
            message={
              cloudError ||
              'Reconnect to sync your workspace. Your device copy remains available offline.'
            }
            offline={!online}
            onRetry={retry}
            busy={cloudStatus === 'loading'}
          />
        )}
        {children}
      </main>

      <nav className="mobile-nav" aria-label="Primary navigation">
        {primaryNav.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={'mobile-nav-link ' + (location === href ? 'active' : '')}
            aria-current={location === href ? 'page' : undefined}
          >
            <Icon size={20} />
            <span>{label === 'Timetable' ? 'Calendar' : label}</span>
          </Link>
        ))}
        <button
          type="button"
          className={'mobile-nav-link mobile-more-button ' + (moreOpen ? 'active' : '')}
          aria-label="Open more destinations"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen(true)}
        >
          <MoreHorizontal size={20} />
          <span>More</span>
        </button>
      </nav>

      {moreOpen && (
        <Modal title="More" onClose={() => setMoreOpen(false)}>
          <nav className="mobile-more-nav" aria-label="More destinations">
            {moreNav.map(({ href, label, Icon }) => (
              <Link
                key={href}
                href={href}
                className={'nav-link ' + (location === href ? 'active' : '')}
                onClick={() => setMoreOpen(false)}
              >
                <Icon size={19} />
                {label}
              </Link>
            ))}
          </nav>
          <div className="mobile-more-account">
            <div>
              <span className="eyebrow">SIGNED IN AS</span>
              <b>{displayName}</b>
            </div>
            <button type="button" className="btn btn-soft" onClick={() => void signOut()}>
              <LogOut size={16} /> Log out
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function Page({
  title,
  eyebrow,
  actions,
  children,
  className,
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`page-content fade-in${className ? ` ${className}` : ''}`}>
      <header className="page-header">
        <div className="page-heading">
          {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
          <h1 className="serif">{title}</h1>
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </header>
      {children}
    </div>
  );
}

import type { ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { ArrowUpRight } from '../shared/Icons';

export type DashboardWidgetName = 'calendar' | 'tasks' | 'habits' | 'insights' | 'thoughts';

const isInteractiveTarget = (target: EventTarget | null) =>
  target instanceof Element && Boolean(target.closest('button, a, input, textarea, select'));

export function DashboardWidget({
  widget,
  href,
  openLabel,
  icon,
  eyebrow,
  title,
  footer,
  children,
  className = '',
}: {
  widget: DashboardWidgetName;
  href: string;
  openLabel: string;
  icon: ReactNode;
  eyebrow: string;
  title: string;
  footer: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  const [, navigate] = useLocation();
  const open = () => navigate(href);

  return (
    <article
      className={`card dashboard-widget ${className}`.trim()}
      data-widget={widget}
      aria-label={`${title} widget`}
      role="link"
      tabIndex={0}
      onClick={(event) => {
        // Habit check-ins and the explicit footer link keep their own behavior.
        if (!isInteractiveTarget(event.target)) open();
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          open();
        }
      }}
    >
      <div className="widget-heading">
        <span className="widget-icon" aria-hidden="true">
          {icon}
        </span>
        <div>
          <span className="eyebrow">{eyebrow}</span>
          <h2>{title}</h2>
        </div>
        <ArrowUpRight size={18} aria-hidden="true" />
      </div>
      <div className="widget-body">{children}</div>
      <div className="widget-footer">
        <span>{footer}</span>
        <Link href={href} className="widget-open" aria-label={`${openLabel} from ${title}`}>
          {openLabel} <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}

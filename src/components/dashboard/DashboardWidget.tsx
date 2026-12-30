import type { ReactNode } from 'react';
import { Link } from 'wouter';
import { ArrowUpRight } from '../shared/Icons';

export type DashboardWidgetName = 'calendar' | 'tasks' | 'habits' | 'insights' | 'thoughts';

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
  return (
    <article
      className={`card dashboard-widget ${className}`.trim()}
      data-widget={widget}
      aria-label={`${title} widget`}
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

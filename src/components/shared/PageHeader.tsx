import type { ReactNode } from 'react';

/** Shared page-heading action slot used by every standalone workspace page. */
export function PageActions({ children }: { children: ReactNode }) {
  return <div className="page-actions">{children}</div>;
}

export function PageHeader({
  title,
  eyebrow,
  actions,
  className = '',
}: {
  title: string;
  eyebrow?: string;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`page-header${className ? ` ${className}` : ''}`}>
      <div className="page-heading">
        {eyebrow && <div className="page-eyebrow">{eyebrow}</div>}
        <h1 className="serif">{title}</h1>
      </div>
      {actions && <PageActions>{actions}</PageActions>}
    </header>
  );
}

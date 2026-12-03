import type { ReactNode } from 'react';
import { Breadcrumbs, type Crumb } from './Breadcrumbs.tsx';

interface PageHeaderProps {
  /** Where the page sits; replaces the eyebrow when given. */
  breadcrumbs?: readonly Crumb[];
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
}

export function PageHeader({ breadcrumbs, eyebrow, title, description, actions }: PageHeaderProps) {
  return (
    <header className="page-header">
      <div>
        {breadcrumbs ? (
          <Breadcrumbs items={breadcrumbs} />
        ) : eyebrow ? (
          <div className="eyebrow">{eyebrow}</div>
        ) : null}
        <h1>{title}</h1>
        {description ? <p>{description}</p> : null}
      </div>
      {actions ? <div className="row">{actions}</div> : null}
    </header>
  );
}

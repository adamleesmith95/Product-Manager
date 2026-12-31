// src/components/Breadcrumbs.tsx
import { useMemo } from 'react';
import { routes } from '../routes';

export default function Breadcrumbs({ pathname }: { pathname: string }) {
  const current = useMemo(
    () => routes.find((r) => r.path === pathname),
    [pathname]
  );

  return (
    <div className="px-4 py-3 flex items-baseline gap-2 text-mtn-gray-500">
      <span className="text-xs uppercase underline">Product Manager</span>
      <span>/</span>
      <span className="font-header font-light text-lg uppercase text-mtn-dark-blue">
        {current?.section ?? '—'}
        {current?.title && ` / ${current.title}`}
      </span>
      <span>/</span>
    </div>
  );
}

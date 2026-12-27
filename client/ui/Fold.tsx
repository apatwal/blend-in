import { useSyncExternalStore, type ReactNode } from 'react';

/** Phones, either way up. The stylesheet uses the same limits. */
const phone = matchMedia('(max-width: 700px), (max-height: 500px)');
const subscribe = (changed: () => void) => {
  phone.addEventListener('change', changed);
  return () => phone.removeEventListener('change', changed);
};
export const useSmall = () => useSyncExternalStore(subscribe, () => phone.matches);

/** A section that small screens keep folded up until somebody taps its title. */
export function Fold({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  if (!useSmall()) return <div><h2>{title}</h2>{children}</div>;
  return (
    <details className="fold">
      <summary><h2>{title}</h2>{note && <small>{note}</small>}</summary>
      {children}
    </details>
  );
}

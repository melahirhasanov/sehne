import type { ReactNode } from 'react';

export function Table({ label, head, children, className = 'min-w-[40rem]' }: { label: string; head: string[]; children: ReactNode; className?: string }) {
  return (
    <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={label}>
      <table className={`w-full text-left ${className}`}>
        <thead><tr className="border-b-2 border-line">{head.map((name) => <th key={name} scope="col" className="py-3 pr-4 font-semibold">{name}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return <div className="border border-dashed border-line p-8 text-center"><p className="text-lg font-semibold">{title}</p><p className="mt-1 text-muted">{text}</p></div>;
}

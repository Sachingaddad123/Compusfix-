import { PRIORITY_STYLES, STATUS_STYLES } from '../../lib/constants.ts';

export function StatusLabel({ status }: { status: string }) {
  const cls = STATUS_STYLES[status] || 'text-slate-700 bg-slate-100';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap shrink-0 ${cls}`}
    >
      {status}
    </span>
  );
}

export function PriorityLabel({ priority }: { priority: string }) {
  const cls = PRIORITY_STYLES[priority] || 'text-slate-700 bg-slate-100';
  return (
    <span
      className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium whitespace-nowrap shrink-0 ${cls}`}
    >
      {priority}
    </span>
  );
}

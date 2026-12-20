export const COMPLAINT_CATEGORIES = [
  'Classroom',
  'Laboratory',
  'Computer Systems',
  'Wi-Fi and Internet',
  'Electricity',
  'Water Supply',
  'Washroom',
  'Library',
  'Hostel',
  'Furniture',
  'Cleaning',
  'Infrastructure',
  'Other',
] as const;

export const COMPLAINT_PRIORITIES = ['Low', 'Medium', 'High', 'Urgent'] as const;

export const COMPLAINT_STATUSES = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
  'Rejected',
] as const;

export const TRACKING_STAGES = [
  'Submitted',
  'Under Review',
  'Assigned',
  'In Progress',
  'Resolved',
] as const;

export const SATISFACTION_LEVELS = [
  'Very Satisfied',
  'Satisfied',
  'Neutral',
  'Dissatisfied',
  'Very Dissatisfied',
] as const;

export const DEFAULT_DEPARTMENTS = [
  { name: 'Computer Science', code: 'CSE' },
  { name: 'Electronics & Communication', code: 'ECE' },
  { name: 'Mechanical Engineering', code: 'ME' },
  { name: 'Civil Engineering', code: 'CE' },
  { name: 'Information Science', code: 'ISE' },
  { name: 'Electrical Engineering', code: 'EE' },
  { name: 'Campus Facilities', code: 'FAC' },
  { name: 'Library & Learning', code: 'LIB' },
  { name: 'Hostel Administration', code: 'HST' },
  { name: 'IT & Networking', code: 'ITN' },
  { name: 'General Administration', code: 'ADM' },
] as const;

export const PRIORITY_STYLES: Record<string, string> = {
  Low: 'text-slate-600 bg-slate-100',
  Medium: 'text-sky-700 bg-sky-50',
  High: 'text-amber-800 bg-amber-50',
  Urgent: 'text-red-700 bg-red-50',
};

export const STATUS_STYLES: Record<string, string> = {
  Submitted: 'text-slate-700 bg-slate-100',
  'Under Review': 'text-sky-800 bg-sky-50',
  Assigned: 'text-indigo-800 bg-indigo-50',
  'In Progress': 'text-amber-800 bg-amber-50',
  Resolved: 'text-emerald-800 bg-emerald-50',
  Rejected: 'text-red-800 bg-red-50',
};

export function formatDateTime(value?: string | Date | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function formatDate(value?: string | Date | null): string {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

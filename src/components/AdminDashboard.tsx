import { useEffect, useState, type FormEvent } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  Activity,
  BarChart3,
  Bell,
  ClipboardList,
  Copy,
  Download,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageSquareHeart,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { apiFetch, getSessionToken } from '../lib/api.ts';
import {
  COMPLAINT_CATEGORIES,
  COMPLAINT_PRIORITIES,
  COMPLAINT_STATUSES,
  DEFAULT_DEPARTMENTS,
  formatDate,
  formatDateTime,
} from '../lib/constants.ts';
import type {
  AdminInvitationItem,
  AdminReportsData,
  AuditLogItem,
  ComplaintItem,
  EmailDeliveryLog,
  FeedbackItem,
  NotificationItem,
  UserProfile,
} from '../types.ts';
import { ComplaintDetailModal } from './ComplaintDetailModal.tsx';
import { NotificationBell } from './ui/NotificationBell.tsx';
import { PriorityLabel, StatusLabel } from './ui/StatusText.tsx';

type AdminTab =
  | 'dashboard'
  | 'all-complaints'
  | 'student-complaints'
  | 'staff-complaints'
  | 'manage-students'
  | 'manage-staff'
  | 'manage-admins'
  | 'assign'
  | 'feedback'
  | 'notifications'
  | 'reports'
  | 'audit-logs'
  | 'settings';

const CHART_COLORS = ['#101B35', '#0099B8', '#00D9FF', '#475569', '#D97706', '#DC2626'];

export function AdminDashboard({
  user,
  notifications,
  unreadCount,
  refreshSignal,
  initialComplaintRef,
  onMarkRead,
  onMarkAllRead,
  onLogout,
  onToast,
}: {
  user: UserProfile;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshSignal: number;
  initialComplaintRef?: string | null;
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onLogout: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [tab, setTab] = useState<AdminTab>('dashboard');
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [reports, setReports] = useState<AdminReportsData | null>(null);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [staffList, setStaffList] = useState<UserProfile[]>([]);
  const [usersDir, setUsersDir] = useState<UserProfile[]>([]);
  const [invitations, setInvitations] = useState<AdminInvitationItem[]>([]);
  const [feedbackList, setFeedbackList] = useState<FeedbackItem[]>([]);
  const [emailLogs, setEmailLogs] = useState<EmailDeliveryLog[]>([]);
  const [auditList, setAuditList] = useState<AuditLogItem[]>([]);
  const [settings, setSettings] = useState<{
    staffRegistrationEnabled: boolean;
    adminNotificationEmail: string;
    resendConfigured: boolean;
    geminiConfigured: boolean;
  } | null>(null);

  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null);
  const [filters, setFilters] = useState({
    search: '',
    status: '',
    category: '',
    priority: '',
    department: '',
  });
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [aiBriefing, setAiBriefing] = useState<string | null>(null);
  const [aiLoading, setAiLoading] = useState(false);

  const [inviteForm, setInviteForm] = useState({ fullName: '', email: '' });
  const [issuedInviteToken, setIssuedInviteToken] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);

  const [notifSubTab, setNotifSubTab] = useState<'in-app' | 'email-logs'>('in-app');

  const loadCore = async () => {
    try {
      const [repRes, cmpRes, stfRes] = await Promise.all([
        apiFetch<AdminReportsData>(
          `/api/admin/reports${
            dateFrom || dateTo
              ? `?from=${encodeURIComponent(dateFrom)}&to=${encodeURIComponent(dateTo)}`
              : ''
          }`,
        ),
        apiFetch<{ complaints: ComplaintItem[] }>('/api/complaints'),
        apiFetch<{ staff: UserProfile[] }>('/api/admin/staff-list'),
      ]);
      setReports(repRes);
      setComplaints(cmpRes.complaints);
      setStaffList(stfRes.staff);

      if (initialComplaintRef) {
        const match = cmpRes.complaints.find(
          (c) => c.referenceId.toUpperCase() === initialComplaintRef.toUpperCase(),
        );
        if (match) setSelectedComplaintId(match.id);
      }
    } catch (err) {
      onToast('error', 'Dashboard load error', err instanceof Error ? err.message : undefined);
    }
  };

  const loadTabData = async (currentTab: AdminTab) => {
    try {
      if (
        currentTab === 'manage-students' ||
        currentTab === 'manage-staff' ||
        currentTab === 'manage-admins'
      ) {
        const uRes = await apiFetch<{ users: UserProfile[] }>('/api/admin/users');
        setUsersDir(uRes.users);
        if (currentTab === 'manage-admins') {
          const iRes = await apiFetch<{ invitations: AdminInvitationItem[] }>(
            '/api/admin/invitations',
          );
          setInvitations(iRes.invitations);
        }
      } else if (currentTab === 'feedback') {
        const fRes = await apiFetch<{ feedback: FeedbackItem[] }>('/api/admin/feedback');
        setFeedbackList(fRes.feedback);
      } else if (currentTab === 'notifications') {
        const eRes = await apiFetch<{ logs: EmailDeliveryLog[] }>('/api/admin/email-logs');
        setEmailLogs(eRes.logs);
      } else if (currentTab === 'audit-logs') {
        const aRes = await apiFetch<{ logs: AuditLogItem[] }>('/api/admin/audit-logs');
        setAuditList(aRes.logs);
      } else if (currentTab === 'settings') {
        const sRes = await apiFetch<NonNullable<typeof settings>>('/api/admin/settings');
        setSettings(sRes);
      }
    } catch (err) {
      onToast('error', 'Failed to load section', err instanceof Error ? err.message : undefined);
    }
  };

  useEffect(() => {
    loadCore();
  }, [refreshSignal, dateFrom, dateTo]);

  useEffect(() => {
    loadTabData(tab);
  }, [tab, refreshSignal]);

  const handleGenerateInsights = async () => {
    setAiLoading(true);
    try {
      const res = await apiFetch<{ insights: string }>('/api/ai/admin-insights', {
        method: 'POST',
      });
      setAiBriefing(res.insights);
    } catch (err) {
      onToast('error', 'AI briefing unavailable', err instanceof Error ? err.message : undefined);
    } finally {
      setAiLoading(false);
    }
  };

  const handleToggleUserStatus = async (target: UserProfile) => {
    try {
      await apiFetch(`/api/admin/users/${target.id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ isActive: !target.isActive }),
      });
      onToast(
        'success',
        `${target.fullName} ${target.isActive ? 'deactivated' : 'activated'}`,
      );
      await loadTabData(tab);
      await loadCore();
    } catch (err) {
      onToast('error', 'Action blocked', err instanceof Error ? err.message : undefined);
    }
  };

  const handleInviteAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setInviting(true);
    setIssuedInviteToken(null);
    try {
      const res = await apiFetch<{
        invitation: AdminInvitationItem;
        inviteToken: string;
      }>('/api/admin/invitations', {
        method: 'POST',
        body: JSON.stringify(inviteForm),
      });
      setIssuedInviteToken(res.inviteToken);
      setInviteForm({ fullName: '', email: '' });
      onToast(
        'success',
        'Admin invitation created',
        'Copy the single-use invitation token below to share securely.',
      );
      await loadTabData('manage-admins');
    } catch (err) {
      onToast('error', 'Invitation failed', err instanceof Error ? err.message : undefined);
    } finally {
      setInviting(false);
    }
  };

  const handleRevokeInvite = async (id: number) => {
    try {
      await apiFetch(`/api/admin/invitations/${id}`, { method: 'DELETE' });
      onToast('info', 'Invitation revoked');
      await loadTabData('manage-admins');
    } catch (err) {
      onToast('error', 'Revoke failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleToggleStaffReg = async () => {
    if (!settings) return;
    try {
      const next = !settings.staffRegistrationEnabled;
      await apiFetch('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({ staffRegistrationEnabled: next }),
      });
      setSettings((p) => (p ? { ...p, staffRegistrationEnabled: next } : p));
      onToast(
        'success',
        `Staff registration ${next ? 'enabled' : 'disabled'}`,
      );
    } catch (err) {
      onToast('error', 'Setting update failed', err instanceof Error ? err.message : undefined);
    }
  };

  const handleExportCsv = async () => {
    try {
      const token = getSessionToken();
      const params = new URLSearchParams();
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      const res = await fetch(`/api/admin/reports/csv?${params.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Unable to export CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'campusfix-complaints-report.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('success', 'CSV report downloaded');
    } catch (err) {
      onToast('error', 'Export failed', err instanceof Error ? err.message : undefined);
    }
  };

  const navItems: Array<{ id: AdminTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'all-complaints', label: 'All Complaints', icon: ClipboardList },
    { id: 'student-complaints', label: 'Student Complaints', icon: GraduationCap },
    { id: 'staff-complaints', label: 'Staff Complaints', icon: Users },
    { id: 'manage-students', label: 'Manage Students', icon: GraduationCap },
    { id: 'manage-staff', label: 'Manage Staff', icon: Users },
    { id: 'manage-admins', label: 'Manage Admins', icon: ShieldCheck },
    { id: 'assign', label: 'Assign Complaints', icon: UserCheck },
    { id: 'feedback', label: 'Feedback', icon: MessageSquareHeart },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'reports', label: 'Reports', icon: BarChart3 },
    { id: 'audit-logs', label: 'Audit Logs', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const getFilteredComplaints = (roleScope?: 'student' | 'staff' | 'unassigned') =>
    complaints.filter((c) => {
      if (roleScope === 'student' && c.reporterRole !== 'student') return false;
      if (roleScope === 'staff' && c.reporterRole !== 'staff') return false;
      if (roleScope === 'unassigned' && (c.assignedStaffId !== null || c.status === 'Resolved' || c.status === 'Rejected')) {
        return false;
      }
      if (filters.search) {
        const q = filters.search.trim().toLowerCase();
        if (
          !c.referenceId.toLowerCase().includes(q) &&
          !c.title.toLowerCase().includes(q) &&
          !c.reporterName.toLowerCase().includes(q)
        ) {
          return false;
        }
      }
      if (filters.status && c.status !== filters.status) return false;
      if (filters.category && c.category !== filters.category) return false;
      if (filters.priority && c.priority !== filters.priority) return false;
      if (filters.department && c.department !== filters.department) return false;
      return true;
    });

  const renderComplaintTable = (rows: ComplaintItem[], emptyText: string) => (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 grid sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={filters.search}
            onChange={(e) => setFilters((p) => ({ ...p, search: e.target.value }))}
            placeholder="Ref ID, title, reporter"
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-xs focus:border-[#0099B8] focus:outline-none"
          />
        </div>
        <select
          value={filters.status}
          onChange={(e) => setFilters((p) => ({ ...p, status: e.target.value }))}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="">All Statuses</option>
          {COMPLAINT_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filters.category}
          onChange={(e) => setFilters((p) => ({ ...p, category: e.target.value }))}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="">All Categories</option>
          {COMPLAINT_CATEGORIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filters.priority}
          onChange={(e) => setFilters((p) => ({ ...p, priority: e.target.value }))}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="">All Priorities</option>
          {COMPLAINT_PRIORITIES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        <select
          value={filters.department}
          onChange={(e) => setFilters((p) => ({ ...p, department: e.target.value }))}
          className="px-3 py-2 rounded-lg border border-slate-300 text-xs bg-white"
        >
          <option value="">All Departments</option>
          {DEFAULT_DEPARTMENTS.map((d) => (
            <option key={d.code} value={d.name}>
              {d.name}
            </option>
          ))}
        </select>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[820px]">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Reference</th>
                <th className="py-3 px-4">Title</th>
                <th className="py-3 px-4">Reporter</th>
                <th className="py-3 px-4">Category</th>
                <th className="py-3 px-4">Priority</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Assigned</th>
                <th className="py-3 px-4 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 px-4 text-center text-slate-500">
                    {emptyText}
                  </td>
                </tr>
              ) : (
                rows.map((c) => (
                  <tr
                    key={c.id}
                    onClick={() => setSelectedComplaintId(c.id)}
                    className="hover:bg-[#F4F7FB]/70 cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-[#101B35] whitespace-nowrap tabular-nums">
                      {c.referenceId}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#101B35] max-w-[210px] truncate">
                      {c.title}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {c.reporterName} · {c.reporterRole}
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{c.category}</td>
                    <td className="py-3 px-4">
                      <PriorityLabel priority={c.priority} />
                    </td>
                    <td className="py-3 px-4">
                      <StatusLabel status={c.status} />
                    </td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">
                      {c.assignedStaffName || 'Unassigned'}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-500 text-right whitespace-nowrap tabular-nums">
                      {formatDate(c.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderUserTable = (role: 'student' | 'staff' | 'admin') => {
    const rows = usersDir.filter((u) => u.role === role);
    return (
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
                <th className="py-3 px-4">Name</th>
                <th className="py-3 px-4">Email</th>
                <th className="py-3 px-4">ID</th>
                <th className="py-3 px-4">Department</th>
                <th className="py-3 px-4">Account</th>
                <th className="py-3 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-slate-500">
                    No {role} accounts registered yet.
                  </td>
                </tr>
              ) : (
                rows.map((u) => (
                  <tr key={u.id}>
                    <td className="py-3 px-4 font-semibold text-[#101B35]">{u.fullName}</td>
                    <td className="py-3 px-4 text-slate-600">{u.email}</td>
                    <td className="py-3 px-4 font-mono text-slate-600 tabular-nums">{u.memberId}</td>
                    <td className="py-3 px-4 text-slate-600">{u.department}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          u.isActive
                            ? 'bg-emerald-50 text-emerald-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {u.isActive ? 'Active' : 'Inactive'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleToggleUserStatus(u)}
                        className="text-xs font-semibold text-[#0099B8] hover:text-[#101B35]"
                      >
                        {u.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1328]/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* 14-item Admin Sidebar */}
      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#101B35] text-slate-200 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10">
          <span className="text-lg font-bold text-white tracking-tight">CampusFix</span>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
            className="lg:hidden p-1.5 text-slate-300 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-5 py-3.5 border-b border-white/10">
          <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
          <p className="text-[11px] text-[#00D9FF] mt-0.5">Administrator</p>
        </div>

        <nav className="flex-1 p-2.5 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setTab(item.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-[#17274A] text-[#00D9FF]'
                    : 'text-slate-300 hover:bg-white/5 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-2.5 border-t border-white/10">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium text-slate-300 hover:bg-white/5 hover:text-white"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main workspace */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-[#101B35]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-[#101B35] truncate">
              {navItems.find((n) => n.id === tab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <NotificationBell
              notifications={notifications}
              unreadCount={unreadCount}
              onMarkRead={onMarkRead}
              onMarkAllRead={onMarkAllRead}
              onOpenComplaint={(id) => setSelectedComplaintId(id)}
              onViewAll={() => setTab('notifications')}
            />
            <button
              type="button"
              onClick={handleExportCsv}
              className="hidden sm:inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 text-[#101B35] text-xs font-semibold hover:bg-slate-50 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto space-y-6">
          {/* ADMIN DASHBOARD OVERVIEW */}
          {tab === 'dashboard' && reports && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {[
                  { label: 'Total', value: reports.summary.total },
                  { label: 'Submitted', value: reports.summary.submitted },
                  { label: 'Under Review', value: reports.summary.underReview },
                  { label: 'Assigned', value: reports.summary.assigned },
                  { label: 'In Progress', value: reports.summary.inProgress },
                  { label: 'Resolved', value: reports.summary.resolved },
                  { label: 'Rejected', value: reports.summary.rejected },
                  { label: 'Urgent', value: reports.summary.urgent },
                  { label: 'Students', value: reports.summary.students },
                  { label: 'Staff', value: reports.summary.staff },
                  { label: 'Admins', value: reports.summary.admins },
                  {
                    label: 'Avg Rating',
                    value: reports.summary.feedbackCount
                      ? `${reports.summary.averageRating}/5`
                      : '—',
                  },
                ].map((kpi) => (
                  <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
                    <p className="text-[11px] font-medium text-slate-500">{kpi.label}</p>
                    <p className="text-xl font-bold text-[#101B35] font-mono mt-1.5 tabular-nums">
                      {kpi.value}
                    </p>
                  </div>
                ))}
              </div>

              {/* AI Dashboard Insights Panel */}
              <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                <div className="flex-1">
                  <h2 className="text-sm font-bold text-[#101B35] flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#0099B8]" />
                    AI Operations Briefing
                  </h2>
                  {aiBriefing ? (
                    <div className="mt-2.5 text-xs text-slate-700 whitespace-pre-line leading-relaxed">
                      {aiBriefing}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs text-slate-500">
                      Generate a concise executive briefing strictly from your live PostgreSQL
                      complaint metrics.
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleGenerateInsights}
                  disabled={aiLoading}
                  className="px-4 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] disabled:opacity-60 whitespace-nowrap shrink-0"
                >
                  {aiLoading ? 'Generating...' : 'Generate Insights'}
                </button>
              </div>

              {/* Charts Grid */}
              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">
                    Department-wise Complaints
                  </h3>
                  <div className="h-64">
                    {reports.byDepartment.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No complaints recorded yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={reports.byDepartment.slice(0, 7)}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Bar dataKey="count" name="Total" fill="#101B35" radius={[4, 4, 0, 0]} />
                          <Bar dataKey="resolved" name="Resolved" fill="#0099B8" radius={[4, 4, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">
                    Monthly Complaint Trends
                  </h3>
                  <div className="h-64">
                    {reports.byMonth.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        Trend data appears once complaints are submitted.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart data={reports.byMonth}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                          <Line type="monotone" dataKey="total" name="Submitted" stroke="#101B35" strokeWidth={2} />
                          <Line type="monotone" dataKey="resolved" name="Resolved" stroke="#0099B8" strokeWidth={2} />
                        </LineChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">Priority Distribution</h3>
                  <div className="h-60">
                    {reports.summary.total === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No priority data yet.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={reports.byPriority}
                            dataKey="count"
                            nameKey="name"
                            innerRadius={50}
                            outerRadius={80}
                            paddingAngle={3}
                          >
                            {reports.byPriority.map((entry, idx) => (
                              <Cell key={entry.name} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip />
                          <Legend wrapperStyle={{ fontSize: 11 }} />
                        </PieChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">Staff Workload</h3>
                  {reports.staffWorkload.length === 0 ? (
                    <p className="text-xs text-slate-500 py-8 text-center">
                      No staff members registered yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-slate-100 text-xs">
                      {reports.staffWorkload.map((sw) => (
                        <div key={sw.id} className="py-2.5 flex items-center justify-between">
                          <div>
                            <p className="font-semibold text-[#101B35]">{sw.name}</p>
                            <p className="text-slate-500">{sw.department}</p>
                          </div>
                          <div className="font-mono text-right tabular-nums">
                            <span className="text-[#101B35] font-semibold">{sw.assigned} active</span>
                            <span className="text-slate-400 mx-1.5">·</span>
                            <span className="text-emerald-700">{sw.resolved} resolved</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Recent complaints */}
              <div>
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-bold text-[#101B35]">Recent Complaints</h3>
                  <button
                    type="button"
                    onClick={() => setTab('all-complaints')}
                    className="text-xs font-semibold text-[#0099B8] hover:underline"
                  >
                    Manage all
                  </button>
                </div>
                {renderComplaintTable(complaints.slice(0, 5), 'No complaints submitted yet.')}
              </div>
            </>
          )}

          {tab === 'all-complaints' &&
            renderComplaintTable(getFilteredComplaints(), 'No complaints match your filters.')}

          {tab === 'student-complaints' &&
            renderComplaintTable(
              getFilteredComplaints('student'),
              'No student complaints found.',
            )}

          {tab === 'staff-complaints' &&
            renderComplaintTable(getFilteredComplaints('staff'), 'No staff complaints found.')}

          {tab === 'assign' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Showing open unassigned complaints. Select a row to assign it to an active staff
                member.
              </p>
              {renderComplaintTable(
                getFilteredComplaints('unassigned'),
                'All open complaints are currently assigned.',
              )}
            </div>
          )}

          {tab === 'manage-students' && renderUserTable('student')}
          {tab === 'manage-staff' && renderUserTable('staff')}

          {tab === 'manage-admins' && (
            <div className="space-y-6">
              {renderUserTable('admin')}

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                <div>
                  <h3 className="text-base font-bold text-[#101B35]">Invite Another Administrator</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Only existing authorized Admins can issue invitations. The last active Admin
                    account is protected against accidental deactivation.
                  </p>
                </div>
                <form onSubmit={handleInviteAdmin} className="grid sm:grid-cols-3 gap-3">
                  <input
                    type="text"
                    required
                    placeholder="Full name"
                    value={inviteForm.fullName}
                    onChange={(e) => setInviteForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <input
                    type="email"
                    required
                    placeholder="new.admin@college.edu"
                    value={inviteForm.email}
                    onChange={(e) => setInviteForm((p) => ({ ...p, email: e.target.value }))}
                    className="px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={inviting}
                    className="px-5 py-2 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60"
                  >
                    {inviting ? 'Issuing Invite...' : 'Send Secure Invitation'}
                  </button>
                </form>

                {issuedInviteToken && (
                  <div className="p-4 rounded-lg bg-[#F4F7FB] border border-slate-200 space-y-2">
                    <p className="text-xs font-semibold text-[#101B35]">
                      Single-use invitation token (expires in 72 hours — shown once):
                    </p>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 text-xs font-mono bg-white border border-slate-200 rounded px-3 py-2 break-all">
                        {issuedInviteToken}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(issuedInviteToken);
                          onToast('success', 'Invitation token copied');
                        }}
                        className="p-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50"
                        aria-label="Copy invitation token"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="pt-2 divide-y divide-slate-100 text-xs">
                  {invitations.length === 0 ? (
                    <p className="text-slate-500 py-3">No invitations sent yet.</p>
                  ) : (
                    invitations.map((inv) => (
                      <div key={inv.id} className="py-3 flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[#101B35]">
                            {inv.fullName} · {inv.email}
                          </p>
                          <p className="text-slate-500">
                            Expires {formatDateTime(inv.expiresAt)}
                          </p>
                        </div>
                        <div className="flex items-center gap-3">
                          <span className="font-medium text-slate-600">
                            {inv.acceptedAt
                              ? 'Accepted'
                              : inv.revokedAt
                                ? 'Revoked'
                                : 'Pending'}
                          </span>
                          {!inv.acceptedAt && !inv.revokedAt && (
                            <button
                              type="button"
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-red-600 hover:underline font-semibold"
                            >
                              Revoke
                            </button>
                          )}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'feedback' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[680px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Complaint</th>
                      <th className="py-3 px-4">Reporter</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Satisfaction</th>
                      <th className="py-3 px-4">Comments</th>
                      <th className="py-3 px-4 text-right">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {feedbackList.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-10 text-center text-slate-500">
                          No resolution feedback submitted yet.
                        </td>
                      </tr>
                    ) : (
                      feedbackList.map((f) => (
                        <tr key={f.id}>
                          <td className="py-3 px-4 font-mono font-semibold text-[#101B35]">
                            {f.complaintRef}
                          </td>
                          <td className="py-3 px-4 text-slate-700">{f.reporterName}</td>
                          <td className="py-3 px-4 font-mono font-semibold tabular-nums">
                            {f.rating}/5
                          </td>
                          <td className="py-3 px-4 text-slate-600">{f.satisfactionLevel}</td>
                          <td className="py-3 px-4 text-slate-700 max-w-xs">{f.comments}</td>
                          <td className="py-3 px-4 font-mono text-slate-500 text-right tabular-nums">
                            {formatDate(f.createdAt)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'notifications' && (
            <div className="space-y-4">
              <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg w-fit">
                <button
                  type="button"
                  onClick={() => setNotifSubTab('in-app')}
                  className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
                    notifSubTab === 'in-app' ? 'bg-white text-[#101B35] shadow-sm' : 'text-slate-600'
                  }`}
                >
                  In-App Alerts ({notifications.length})
                </button>
                <button
                  type="button"
                  onClick={() => setNotifSubTab('email-logs')}
                  className={`px-4 py-1.5 rounded-md text-xs font-semibold ${
                    notifSubTab === 'email-logs'
                      ? 'bg-white text-[#101B35] shadow-sm'
                      : 'text-slate-600'
                  }`}
                >
                  Email Delivery Logs ({emailLogs.length})
                </button>
              </div>

              {notifSubTab === 'in-app' ? (
                <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
                  {notifications.length === 0 ? (
                    <p className="p-8 text-center text-xs text-slate-500">No notifications yet.</p>
                  ) : (
                    notifications.map((n) => (
                      <button
                        key={n.id}
                        type="button"
                        onClick={() => {
                          if (!n.isRead) onMarkRead(n.id);
                          if (n.complaintId) setSelectedComplaintId(n.complaintId);
                        }}
                        className={`w-full text-left px-5 py-3.5 hover:bg-slate-50 ${
                          n.isRead ? 'bg-white' : 'bg-[#F4F7FB]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-[#101B35]">{n.title}</span>
                          <span className="text-[11px] font-mono text-slate-400">
                            {formatDateTime(n.createdAt)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                      </button>
                    ))
                  )}
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse min-w-[700px]">
                      <thead>
                        <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
                          <th className="py-3 px-4">Subject</th>
                          <th className="py-3 px-4">Recipient</th>
                          <th className="py-3 px-4">Delivery</th>
                          <th className="py-3 px-4">Attempts</th>
                          <th className="py-3 px-4 text-right">Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-xs">
                        {emailLogs.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="py-10 text-center text-slate-500">
                              No email dispatches logged yet.
                            </td>
                          </tr>
                        ) : (
                          emailLogs.map((log) => (
                            <tr key={log.id}>
                              <td className="py-3 px-4 font-medium text-[#101B35]">
                                {log.subject}
                                {log.errorMessage && (
                                  <span className="block text-[11px] text-slate-500 mt-0.5">
                                    {log.errorMessage}
                                  </span>
                                )}
                              </td>
                              <td className="py-3 px-4 text-slate-600">{log.recipientEmail}</td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2 py-0.5 rounded font-medium ${
                                    log.status === 'sent'
                                      ? 'bg-emerald-50 text-emerald-800'
                                      : log.status === 'skipped_no_key'
                                        ? 'bg-amber-50 text-amber-800'
                                        : 'bg-red-50 text-red-700'
                                  }`}
                                >
                                  {log.status}
                                </span>
                              </td>
                              <td className="py-3 px-4 font-mono tabular-nums">{log.attempts}</td>
                              <td className="py-3 px-4 font-mono text-slate-500 text-right tabular-nums">
                                {formatDateTime(log.createdAt)}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'reports' && reports && (
            <div className="space-y-6">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-end justify-between gap-4">
                <div className="flex flex-wrap items-end gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      From Date
                    </label>
                    <input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setDateFrom(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      To Date
                    </label>
                    <input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setDateTo(e.target.value)}
                      className="px-3 py-2 rounded-lg border border-slate-300 text-xs"
                    />
                  </div>
                  {(dateFrom || dateTo) && (
                    <button
                      type="button"
                      onClick={() => {
                        setDateFrom('');
                        setDateTo('');
                      }}
                      className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-[#101B35]"
                    >
                      Clear dates
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleExportCsv}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A]"
                >
                  <Download className="w-4 h-4" />
                  Download CSV Report
                </button>
              </div>

              <div className="grid lg:grid-cols-2 gap-6">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">Category Breakdown</h3>
                  <div className="h-64">
                    {reports.byCategory.length === 0 ? (
                      <div className="h-full flex items-center justify-center text-xs text-slate-500">
                        No records in selected date range.
                      </div>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={reports.byCategory} layout="vertical">
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis type="number" allowDecimals={false} tick={{ fontSize: 11 }} />
                          <YAxis type="category" dataKey="name" width={120} tick={{ fontSize: 10 }} />
                          <Tooltip />
                          <Bar dataKey="count" name="Complaints" fill="#101B35" radius={[0, 4, 4, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <h3 className="text-sm font-bold text-[#101B35] mb-4">Feedback Rating Spread</h3>
                  <div className="h-64">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={reports.ratingDistribution}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                        <XAxis dataKey="rating" tickFormatter={(v) => `${v} Star`} tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip />
                        <Bar dataKey="count" name="Submissions" fill="#0099B8" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'audit-logs' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse min-w-[740px]">
                  <thead>
                    <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4">Actor</th>
                      <th className="py-3 px-4">Details</th>
                      <th className="py-3 px-4 text-right">IP</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {auditList.map((a) => (
                      <tr key={a.id}>
                        <td className="py-2.5 px-4 font-mono text-slate-500 whitespace-nowrap tabular-nums">
                          {formatDateTime(a.createdAt)}
                        </td>
                        <td className="py-2.5 px-4 font-semibold text-[#101B35] whitespace-nowrap">
                          {a.action}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">
                          {a.actorEmail || '—'} {a.actorRole ? `(${a.actorRole})` : ''}
                        </td>
                        <td className="py-2.5 px-4 text-slate-600 max-w-sm truncate">
                          {a.details || '—'}
                        </td>
                        <td className="py-2.5 px-4 font-mono text-slate-400 text-right tabular-nums">
                          {a.ipAddress || '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'settings' && settings && (
            <div className="max-w-2xl space-y-5">
              <div className="bg-white border border-slate-200 rounded-xl p-6 flex items-center justify-between gap-4">
                <div>
                  <h3 className="text-sm font-bold text-[#101B35]">Staff Self-Registration</h3>
                  <p className="text-xs text-slate-500 mt-1">
                    Allow college staff members to create accounts from the public registration page.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleStaffReg}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.staffRegistrationEnabled
                      ? 'bg-[#101B35] text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {settings.staffRegistrationEnabled ? 'Enabled' : 'Disabled'}
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 text-xs">
                <h3 className="text-sm font-bold text-[#101B35]">Alert Routing & Services</h3>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-600">New Complaint Email Destination</span>
                  <span className="font-mono font-semibold text-[#101B35]">
                    {settings.adminNotificationEmail}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2 border-b border-slate-100">
                  <span className="text-slate-600">Resend Email Service</span>
                  <span className="font-medium text-[#101B35]">
                    {settings.resendConfigured ? 'Configured' : 'Not configured (logging to Email Logs)'}
                  </span>
                </div>
                <div className="flex items-center justify-between py-2">
                  <span className="text-slate-600">Gemini AI Triage</span>
                  <span className="font-medium text-[#101B35]">
                    {settings.geminiConfigured ? 'Ready' : 'Unavailable'}
                  </span>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {selectedComplaintId !== null && (
        <ComplaintDetailModal
          complaintId={selectedComplaintId}
          user={user}
          staffList={staffList}
          onClose={() => setSelectedComplaintId(null)}
          onUpdated={() => {
            loadCore();
            loadTabData(tab);
          }}
          onToast={onToast}
        />
      )}
    </div>
  );
}

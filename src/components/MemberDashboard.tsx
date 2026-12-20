import { useEffect, useState, type FormEvent } from 'react';
import {
  Bell,
  ClipboardList,
  FilePlus2,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  User,
  Wrench,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { DEFAULT_DEPARTMENTS, formatDate } from '../lib/constants.ts';
import type { ComplaintItem, NotificationItem, UserProfile } from '../types.ts';
import { ComplaintForm } from './ComplaintForm.tsx';
import { ComplaintDetailModal } from './ComplaintDetailModal.tsx';
import { NotificationBell } from './ui/NotificationBell.tsx';
import { PriorityLabel, StatusLabel } from './ui/StatusText.tsx';

type MemberTab =
  | 'overview'
  | 'submit'
  | 'my-complaints'
  | 'assigned'
  | 'track'
  | 'notifications'
  | 'profile';

export function MemberDashboard({
  user,
  notifications,
  unreadCount,
  refreshSignal,
  onMarkRead,
  onMarkAllRead,
  onUserUpdated,
  onLogout,
  onToast,
}: {
  user: UserProfile;
  notifications: NotificationItem[];
  unreadCount: number;
  refreshSignal: number;
  onMarkRead: (id: number) => void;
  onMarkAllRead: () => void;
  onUserUpdated: (u: UserProfile) => void;
  onLogout: () => void;
  onToast: (type: 'success' | 'error' | 'info', title: string, message?: string) => void;
}) {
  const [tab, setTab] = useState<MemberTab>('overview');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [complaints, setComplaints] = useState<ComplaintItem[]>([]);
  const [assignedWork, setAssignedWork] = useState<ComplaintItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedComplaintId, setSelectedComplaintId] = useState<number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [trackRef, setTrackRef] = useState('');
  const [trackError, setTrackError] = useState<string | null>(null);

  const [profileForm, setProfileForm] = useState({
    fullName: user.fullName,
    department: user.department,
    phone: user.phone || '',
  });
  const [savingProfile, setSavingProfile] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const ownRes = await apiFetch<{ complaints: ComplaintItem[] }>('/api/complaints?scope=own');
      setComplaints(ownRes.complaints);
      if (user.role === 'staff') {
        const assignedRes = await apiFetch<{ complaints: ComplaintItem[] }>(
          '/api/complaints?scope=assigned',
        );
        setAssignedWork(assignedRes.complaints);
      }
    } catch (err) {
      onToast('error', 'Failed to load records', err instanceof Error ? err.message : undefined);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [refreshSignal, user.role]);

  const handleTrackLookup = async (e: FormEvent) => {
    e.preventDefault();
    setTrackError(null);
    const q = trackRef.trim();
    if (!q) return;
    try {
      const res = await apiFetch<{ complaint: ComplaintItem }>(
        `/api/complaints/${encodeURIComponent(q)}`,
      );
      setSelectedComplaintId(res.complaint.id);
    } catch (err) {
      setTrackError(
        err instanceof Error ? err.message : 'Complaint not found or not authorized.',
      );
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await apiFetch<{ user: UserProfile }>('/api/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify(profileForm),
      });
      onUserUpdated(res.user);
      onToast('success', 'Profile saved');
    } catch (err) {
      onToast('error', 'Profile update failed', err instanceof Error ? err.message : undefined);
    } finally {
      setSavingProfile(false);
    }
  };

  const pendingCount = complaints.filter(
    (c) => c.status !== 'Resolved' && c.status !== 'Rejected',
  ).length;
  const resolvedCount = complaints.filter((c) => c.status === 'Resolved').length;

  const filteredOwn = complaints.filter((c) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      c.referenceId.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.category.toLowerCase().includes(q)
    );
  });

  const navItems: Array<{ id: MemberTab; label: string; icon: typeof LayoutDashboard }> = [
    { id: 'overview', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'submit', label: 'Submit Complaint', icon: FilePlus2 },
    { id: 'my-complaints', label: 'My Complaints', icon: ClipboardList },
    ...(user.role === 'staff'
      ? [{ id: 'assigned' as MemberTab, label: 'Assigned Work', icon: Wrench }]
      : []),
    { id: 'track', label: 'Track Complaint', icon: Search },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'profile', label: 'Profile', icon: User },
  ];

  const renderTable = (rows: ComplaintItem[], emptyLabel: string) => (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse min-w-[680px]">
          <thead>
            <tr className="border-b border-slate-200 bg-[#F4F7FB]/70 text-xs font-semibold text-slate-600">
              <th className="py-3 px-4">Reference</th>
              <th className="py-3 px-4">Title</th>
              <th className="py-3 px-4">Category</th>
              <th className="py-3 px-4">Priority</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4 text-right">Submitted</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-10 px-4 text-center text-xs text-slate-500">
                  {emptyLabel}
                </td>
              </tr>
            ) : (
              rows.map((c) => (
                <tr
                  key={c.id}
                  onClick={() => setSelectedComplaintId(c.id)}
                  className="hover:bg-[#F4F7FB]/70 cursor-pointer transition-colors"
                >
                  <td className="py-3 px-4 font-mono text-xs font-semibold text-[#101B35] whitespace-nowrap tabular-nums">
                    {c.referenceId}
                  </td>
                  <td className="py-3 px-4 font-medium text-[#101B35] max-w-[260px] truncate">
                    {c.title}
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                    {c.category}
                  </td>
                  <td className="py-3 px-4">
                    <PriorityLabel priority={c.priority} />
                  </td>
                  <td className="py-3 px-4">
                    <StatusLabel status={c.status} />
                  </td>
                  <td className="py-3 px-4 text-xs font-mono text-slate-500 text-right whitespace-nowrap tabular-nums">
                    {formatDate(c.createdAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F4F7FB] flex">
      {/* Mobile sidebar backdrop */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0B1328]/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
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

        <div className="px-5 py-4 border-b border-white/10">
          <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
          <p className="text-[11px] text-[#00D9FF] mt-0.5">
            {user.role === 'staff' ? 'Staff Member' : 'Student'} · {user.memberId}
          </p>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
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
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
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

        <div className="p-3 border-t border-white/10">
          <button
            type="button"
            onClick={onLogout}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:bg-white/5 hover:text-white transition-colors"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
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
              onClick={() => setTab('submit')}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              New Complaint
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto space-y-6">
          {tab === 'overview' && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">My Complaints</p>
                  <p className="text-2xl font-bold text-[#101B35] font-mono mt-2 tabular-nums">
                    {complaints.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Active / Pending</p>
                  <p className="text-2xl font-bold text-[#101B35] font-mono mt-2 tabular-nums">
                    {pendingCount}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Resolved</p>
                  <p className="text-2xl font-bold text-emerald-700 font-mono mt-2 tabular-nums">
                    {resolvedCount}
                  </p>
                </div>
                {user.role === 'staff' ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Assigned Tasks</p>
                    <p className="text-2xl font-bold text-[#0099B8] font-mono mt-2 tabular-nums">
                      {assignedWork.length}
                    </p>
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl p-5">
                    <p className="text-xs text-slate-500">Unread Alerts</p>
                    <p className="text-2xl font-bold text-[#0099B8] font-mono mt-2 tabular-nums">
                      {unreadCount}
                    </p>
                  </div>
                )}
              </div>

              <div>
                <div className="flex items-center justify-between mb-3">
                  <h2 className="text-base font-bold text-[#101B35]">Recent Complaints</h2>
                  <button
                    type="button"
                    onClick={() => setTab('my-complaints')}
                    className="text-xs font-semibold text-[#0099B8] hover:underline"
                  >
                    View all
                  </button>
                </div>
                {loading ? (
                  <div className="h-40 bg-white border border-slate-200 rounded-xl animate-pulse" />
                ) : (
                  renderTable(
                    complaints.slice(0, 6),
                    'No complaints submitted yet. Click "New Complaint" to report an issue.',
                  )
                )}
              </div>
            </>
          )}

          {tab === 'submit' && (
            <ComplaintForm
              user={user}
              onToast={onToast}
              onSubmitted={() => {
                loadData();
                setTab('my-complaints');
              }}
            />
          )}

          {tab === 'my-complaints' && (
            <div className="space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="relative flex-1 max-w-sm">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search reference ID, title, or category"
                    className="w-full pl-9 pr-3.5 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:border-[#0099B8] focus:outline-none"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => setTab('submit')}
                  className="px-4 py-2 rounded-lg bg-[#101B35] text-white text-xs font-semibold hover:bg-[#17274A] whitespace-nowrap"
                >
                  Submit New Complaint
                </button>
              </div>
              {renderTable(filteredOwn, 'No matching complaints found.')}
            </div>
          )}

          {tab === 'assigned' && user.role === 'staff' && (
            <div className="space-y-4">
              <p className="text-sm text-slate-600">
                Select an assigned complaint to review evidence, update progress remarks, and submit
                resolution details for Administrator approval.
              </p>
              {renderTable(assignedWork, 'No complaints are currently assigned to you.')}
            </div>
          )}

          {tab === 'track' && (
            <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#101B35]">Track Complaint Status</h2>
              <p className="text-xs text-slate-600">
                Enter your Complaint Reference ID (e.g., CFX-2026-0001-ABC) to view its live
                progress timeline and remarks.
              </p>
              <form onSubmit={handleTrackLookup} className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  required
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="CFX-2026-0001-..."
                  className="flex-1 px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm font-mono focus:border-[#0099B8] focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] whitespace-nowrap"
                >
                  Track
                </button>
              </form>
              {trackError && <p className="text-xs font-medium text-red-600">{trackError}</p>}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#101B35]">Notification History</h2>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    onClick={onMarkAllRead}
                    className="text-xs font-semibold text-[#0099B8] hover:underline"
                  >
                    Mark all as read
                  </button>
                )}
              </div>
              <div className="divide-y divide-slate-100">
                {notifications.length === 0 ? (
                  <div className="p-8 text-center text-xs text-slate-500">
                    No notifications yet.
                  </div>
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
                          {formatDate(n.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{n.message}</p>
                    </button>
                  ))
                )}
              </div>
            </div>
          )}

          {tab === 'profile' && (
            <div className="max-w-xl bg-white border border-slate-200 rounded-xl p-6">
              <h2 className="text-lg font-bold text-[#101B35] mb-1">Account Profile</h2>
              <p className="text-xs text-slate-500 mb-6">
                {user.email} · {user.memberId} · {user.role}
              </p>
              <form onSubmit={handleSaveProfile} className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#101B35] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={profileForm.fullName}
                    onChange={(e) => setProfileForm((p) => ({ ...p, fullName: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#101B35] mb-1">
                    Department
                  </label>
                  <select
                    value={profileForm.department}
                    onChange={(e) => setProfileForm((p) => ({ ...p, department: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {DEFAULT_DEPARTMENTS.map((d) => (
                      <option key={d.code} value={d.name}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#101B35] mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={profileForm.phone}
                    onChange={(e) => setProfileForm((p) => ({ ...p, phone: e.target.value }))}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="px-5 py-2.5 rounded-lg bg-[#101B35] text-white text-sm font-semibold hover:bg-[#17274A] disabled:opacity-60"
                >
                  {savingProfile ? 'Saving...' : 'Save Changes'}
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {selectedComplaintId !== null && (
        <ComplaintDetailModal
          complaintId={selectedComplaintId}
          user={user}
          onClose={() => setSelectedComplaintId(null)}
          onUpdated={loadData}
          onToast={onToast}
        />
      )}
    </div>
  );
}

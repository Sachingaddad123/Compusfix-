import { useCallback, useEffect, useState } from 'react';
import { apiFetch, setSessionToken } from './lib/api.ts';
import { signOutFirebase } from './lib/firebase.ts';
import type { NotificationItem, PublicStats, UserProfile } from './types.ts';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthPage, type AuthMode } from './components/AuthPage.tsx';
import { MemberDashboard } from './components/MemberDashboard.tsx';
import { AdminDashboard } from './components/AdminDashboard.tsx';
import { ToastStack, type ToastMessage } from './components/ui/Toast.tsx';

export default function App() {
  const [view, setView] = useState<'landing' | 'auth'>('landing');
  const [authMode, setAuthMode] = useState<AuthMode>('login');
  const [inviteTokenInitial, setInviteTokenInitial] = useState<string>('');
  const [initialComplaintRef, setInitialComplaintRef] = useState<string | null>(null);

  const [stats, setStats] = useState<PublicStats | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionToken, setTokenState] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: 'success' | 'error' | 'info', title: string, message?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, message }]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 4500);
    },
    [],
  );

  const loadPublicStats = useCallback(async () => {
    try {
      const data = await apiFetch<PublicStats>('/api/public/stats');
      setStats(data);
    } catch {
      // Quiet retry on next view
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    if (!sessionToken) return;
    try {
      const data = await apiFetch<{
        notifications: NotificationItem[];
        unreadCount: number;
      }>('/api/notifications');
      setNotifications(data.notifications);
      setUnreadCount(data.unreadCount);
    } catch {
      // Ignore transient poll error
    }
  }, [sessionToken]);

  useEffect(() => {
    loadPublicStats();
    const params = new URLSearchParams(window.location.search);
    const inv = params.get('invite');
    const ref = params.get('ref');
    const viewParam = params.get('view');
    if (inv) {
      setInviteTokenInitial(inv);
      setAuthMode('accept-invite');
      setView('auth');
    } else if (viewParam === 'admin') {
      setAuthMode('admin-login');
      setView('auth');
    }
    if (ref) setInitialComplaintRef(ref);
  }, [loadPublicStats]);

  // Authenticated fetch-based SSE stream (keeps bearer token out of URL query strings)
  useEffect(() => {
    if (!user || !sessionToken) return;
    loadNotifications();

    const controller = new AbortController();
    let active = true;

    const connectSse = async () => {
      try {
        const res = await fetch('/api/events', {
          headers: { Authorization: `Bearer ${sessionToken}` },
          signal: controller.signal,
        });
        if (!res.ok || !res.body) return;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (active) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';

          for (const block of blocks) {
            const eventLine = block.split('\n').find((l) => l.startsWith('event:'));
            const dataLine = block.split('\n').find((l) => l.startsWith('data:'));
            if (!eventLine || !dataLine) continue;
            const eventName = eventLine.replace('event:', '').trim();
            if (eventName === 'notification') {
              loadNotifications();
              try {
                const payload = JSON.parse(dataLine.replace('data:', '').trim()) as NotificationItem;
                pushToast('info', payload.title, payload.message);
              } catch {
                // Ignore parse glitch
              }
            } else if (eventName === 'complaint_updated') {
              setRefreshSignal((s) => s + 1);
            }
          }
        }
      } catch {
        // Stream aborted on unmount/logout
      }
    };

    connectSse();
    return () => {
      active = false;
      controller.abort();
    };
  }, [user, sessionToken, loadNotifications, pushToast]);

  const handleMarkRead = async (id: number) => {
    try {
      await apiFetch(`/api/notifications/${id}/read`, { method: 'PATCH' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)),
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Ignore
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiFetch('/api/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
    } catch {
      // Ignore
    }
  };

  const handleLogout = async () => {
    setSessionToken(null);
    setTokenState(null);
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
    setView('landing');
    try {
      await signOutFirebase();
    } catch {
      // Ignore if not signed in via Firebase
    }
    loadPublicStats();
    pushToast('info', 'Signed out securely');
  };

  return (
    <>
      {user ? (
        user.role === 'admin' ? (
          <AdminDashboard
            user={user}
            notifications={notifications}
            unreadCount={unreadCount}
            refreshSignal={refreshSignal}
            initialComplaintRef={initialComplaintRef}
            onMarkRead={handleMarkRead}
            onMarkAllRead={handleMarkAllRead}
            onLogout={handleLogout}
            onToast={pushToast}
          />
        ) : (
          <MemberDashboard
            user={user}
            notifications={notifications}
            unreadCount={unreadCount}
            refreshSignal={refreshSignal}
            onMarkRead={handleMarkRead}
            onMarkAllRead={handleMarkAllRead}
            onUserUpdated={setUser}
            onLogout={handleLogout}
            onToast={pushToast}
          />
        )
      ) : view === 'auth' ? (
        <AuthPage
          mode={authMode}
          stats={stats}
          inviteTokenInitial={inviteTokenInitial}
          onChangeMode={setAuthMode}
          onBackHome={() => {
            setView('landing');
            loadPublicStats();
          }}
          onAuthenticated={(profile, token) => {
            setSessionToken(token);
            setTokenState(token);
            setUser(profile);
            pushToast('success', `Welcome, ${profile.fullName}`);
          }}
        />
      ) : (
        <LandingPage
          stats={stats}
          onNavigateAuth={(mode) => {
            setAuthMode(mode);
            setView('auth');
            window.scrollTo({ top: 0 });
          }}
        />
      )}

      <ToastStack
        toasts={toasts}
        onDismiss={(id) => setToasts((prev) => prev.filter((t) => t.id !== id))}
      />
    </>
  );
}

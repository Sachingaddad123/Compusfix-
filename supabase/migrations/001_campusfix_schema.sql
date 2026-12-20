-- CampusFix — Smart College Complaint Management System
-- Standalone Supabase PostgreSQL migration with Row Level Security (RLS)

create extension if not exists "pgcrypto";

create table if not exists public.departments (
  id serial primary key,
  name text not null unique,
  code text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null check (role in ('student', 'staff', 'admin')),
  member_id text not null,
  department text not null,
  phone text,
  is_active boolean not null default true,
  is_primary_admin boolean not null default false,
  failed_login_attempts integer not null default 0,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.complaints (
  id serial primary key,
  reference_id text not null unique,
  reporter_id uuid not null references public.profiles(id),
  reporter_name text not null,
  reporter_member_id text not null,
  reporter_role text not null check (reporter_role in ('student', 'staff')),
  title text not null,
  description text not null,
  category text not null,
  department text not null,
  location text not null,
  priority text not null check (priority in ('Low', 'Medium', 'High', 'Urgent')),
  status text not null default 'Submitted' check (status in ('Submitted', 'Under Review', 'Assigned', 'In Progress', 'Resolved', 'Rejected')),
  assigned_staff_id uuid references public.profiles(id),
  admin_remarks text,
  staff_progress_remarks text,
  proposed_resolution text,
  resolution_details text,
  rejection_reason text,
  image_path text,
  ai_category text,
  ai_priority text,
  ai_department text,
  ai_summary text,
  ai_duplicate_ref text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table if not exists public.complaint_history (
  id serial primary key,
  complaint_id integer not null references public.complaints(id) on delete cascade,
  previous_status text,
  new_status text not null,
  updated_by_id uuid not null references public.profiles(id),
  updated_by_name text not null,
  updated_by_role text not null,
  remarks text,
  created_at timestamptz not null default now()
);

create table if not exists public.feedback (
  id serial primary key,
  complaint_id integer not null unique references public.complaints(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id),
  rating integer not null check (rating between 1 and 5),
  satisfaction_level text not null,
  comments text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.notifications (
  id serial primary key,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  complaint_id integer references public.complaints(id) on delete set null,
  complaint_ref text,
  title text not null,
  message text not null,
  type text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.email_delivery_logs (
  id serial primary key,
  complaint_id integer references public.complaints(id) on delete set null,
  recipient_email text not null,
  subject text not null,
  status text not null,
  dedupe_key text not null unique,
  attempts integer not null default 1,
  provider_message_id text,
  error_message text,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id serial primary key,
  actor_id uuid references public.profiles(id) on delete set null,
  actor_email text,
  actor_role text,
  action text not null,
  entity_type text not null,
  entity_id text,
  details text,
  ip_address text,
  created_at timestamptz not null default now()
);

create index if not exists idx_complaints_reporter on public.complaints(reporter_id);
create index if not exists idx_complaints_assigned_staff on public.complaints(assigned_staff_id);
create index if not exists idx_complaints_status on public.complaints(status);
create index if not exists idx_notifications_recipient on public.notifications(recipient_id, is_read);

-- Helper role check function
create or replace function public.is_admin()
returns boolean language sql stable security definer as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and role = 'admin' and is_active = true
  );
$$;

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_history enable row level security;
alter table public.feedback enable row level security;
alter table public.notifications enable row level security;
alter table public.email_delivery_logs enable row level security;
alter table public.audit_logs enable row level security;

-- Profiles RLS (prevent self role escalation)
create policy "Users view own profile or admin views all"
  on public.profiles for select
  using (id = auth.uid() or public.is_admin());

create policy "Users update own profile without changing role"
  on public.profiles for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select p.role from public.profiles p where p.id = auth.uid()));

-- Complaints RLS
create policy "View authorized complaints"
  on public.complaints for select
  using (
    public.is_admin()
    or reporter_id = auth.uid()
    or assigned_staff_id = auth.uid()
  );

create policy "Students and staff submit own complaints"
  on public.complaints for insert
  with check (
    reporter_id = auth.uid()
    and reporter_role in ('student', 'staff')
  );

create policy "Admin updates complaints"
  on public.complaints for update
  using (public.is_admin());

-- Feedback RLS (original reporter only, resolved only)
create policy "Reporter submits feedback after resolution"
  on public.feedback for insert
  with check (
    reporter_id = auth.uid()
    and exists (
      select 1 from public.complaints c
      where c.id = complaint_id and c.reporter_id = auth.uid() and c.status = 'Resolved'
    )
  );

create policy "View own feedback or admin views all"
  on public.feedback for select
  using (reporter_id = auth.uid() or public.is_admin());

-- Notifications RLS
create policy "Users read own notifications"
  on public.notifications for select
  using (recipient_id = auth.uid());

create policy "Users mark own notifications read"
  on public.notifications for update
  using (recipient_id = auth.uid())
  with check (recipient_id = auth.uid());

-- Admin-only logs
create policy "Only admins view email logs"
  on public.email_delivery_logs for select
  using (public.is_admin());

create policy "Only admins view audit logs"
  on public.audit_logs for select
  using (public.is_admin());

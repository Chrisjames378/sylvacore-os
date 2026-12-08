-- SylvaCore workspace event store
-- Apply only to the Supabase project explicitly selected for SylvaCore.
create table if not exists public.sylvacore_workspace_events (
  id uuid primary key default gen_random_uuid(),
  user_id text not null,
  event_type text not null check (
    event_type in ('integration_test', 'workspace_snapshot', 'scenario_saved', 'scan_completed')
  ),
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists sylvacore_workspace_events_user_created_idx
  on public.sylvacore_workspace_events (user_id, created_at desc);

alter table public.sylvacore_workspace_events enable row level security;
revoke all on public.sylvacore_workspace_events from anon, authenticated;
grant select, insert on public.sylvacore_workspace_events to service_role;

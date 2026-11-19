-- Restrict outbound caller IDs to explicitly assigned agents.
create table public.outbound_did_agents (
  did_id uuid not null references public.outbound_dids(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (did_id, user_id)
);
grant select on public.outbound_did_agents to authenticated;
grant all on public.outbound_did_agents to service_role;
alter table public.outbound_did_agents enable row level security;

create policy "agents read own outbound DID assignments"
  on public.outbound_did_agents for select to authenticated
  using (user_id = auth.uid());
create policy "admins read all outbound DID assignments"
  on public.outbound_did_agents for select to authenticated
  using (public.has_role(auth.uid(), 'admin'));
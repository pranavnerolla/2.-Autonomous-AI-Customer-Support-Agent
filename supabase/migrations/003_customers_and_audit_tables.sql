-- Incremental migration for existing databases: adds customers, ticket_assignments, and ticket_escalations.

create table if not exists public.customers (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    name text not null,
    email text not null,
    company text not null default '',
    notes text not null default '',
    metadata jsonb not null default '{}'::jsonb,
    is_demo boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (workspace_id, email)
);

create index if not exists idx_customers_workspace_email on public.customers(workspace_id, email);

alter table public.tickets
    add column if not exists customer_id uuid references public.customers(id) on delete set null;

create table if not exists public.ticket_assignments (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.tickets(id) on delete cascade,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    assigned_to text not null,
    assigned_by text not null,
    notes text not null default '',
    created_at timestamptz not null default now()
);

create index if not exists idx_ticket_assignments_ticket on public.ticket_assignments(ticket_id, created_at desc);

create table if not exists public.ticket_escalations (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.tickets(id) on delete cascade,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    reason text not null,
    triggered_by text not null,
    ai_confidence double precision,
    status text not null default 'open' check (status in ('open', 'acknowledged', 'resolved')),
    acknowledged_by text,
    acknowledged_at timestamptz,
    resolved_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists idx_ticket_escalations_workspace_status on public.ticket_escalations(workspace_id, status, created_at desc);
create index if not exists idx_ticket_escalations_ticket on public.ticket_escalations(ticket_id, created_at desc);

alter table public.customers enable row level security;
alter table public.ticket_assignments enable row level security;
alter table public.ticket_escalations enable row level security;

drop policy if exists "customers_owner_all" on public.customers;
create policy "customers_owner_all" on public.customers
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "ticket_assignments_owner_all" on public.ticket_assignments;
create policy "ticket_assignments_owner_all" on public.ticket_assignments
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "ticket_escalations_owner_all" on public.ticket_escalations;
create policy "ticket_escalations_owner_all" on public.ticket_escalations
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

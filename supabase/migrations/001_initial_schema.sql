-- ResolveAI – Autonomous Customer Support Agent
-- Initial PostgreSQL + pgvector Schema for Supabase

-- Extensions
create extension if not exists "pgcrypto";
create extension if not exists "vector";

-- Workspaces (one per business account)
create table if not exists public.workspaces (
    id uuid primary key default gen_random_uuid(),
    owner_user_id uuid not null,
    name text not null,
    slug text not null unique,
    support_email text not null default '',
    company_description text not null default '',
    welcome_message text not null default 'Hi! Ask our AI support assistant a question, or request a human agent anytime.',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_workspaces_owner on public.workspaces(owner_user_id);
create index if not exists idx_workspaces_slug on public.workspaces(slug);

-- Workspace AI & Handoff Settings
create table if not exists public.workspace_settings (
    workspace_id uuid primary key references public.workspaces(id) on delete cascade,
    ai_provider text not null default 'openai' check (ai_provider in ('openai', 'gemini', 'openai_compatible')),
    ai_model text not null default 'gpt-4o-mini',
    embedding_model text not null default 'text-embedding-3-small',
    system_prompt text not null default 'You are a helpful, accurate enterprise customer support assistant. Answer strictly based on the provided knowledge base excerpts. Never invent policies, pricing, or guarantees.',
    temperature double precision not null default 0.1 check (temperature >= 0.0 and temperature <= 1.0),
    confidence_threshold double precision not null default 0.65 check (confidence_threshold >= 0.0 and confidence_threshold <= 1.0),
    top_k integer not null default 5 check (top_k >= 1 and top_k <= 20),
    auto_escalate_low_confidence boolean not null default true,
    escalation_keywords text[] not null default array['refund dispute', 'legal', 'lawsuit', 'security breach', 'cancel contract', 'speak to human', 'talk to a person'],
    handoff_message text not null default 'I could not verify a complete answer from our documentation, so I have escalated your request to a human support specialist who will follow up shortly.',
    escalation_sla_minutes integer not null default 30 check (escalation_sla_minutes >= 1),
    default_assignee_email text not null default '',
    updated_at timestamptz not null default now()
);

-- Support Categories
create table if not exists public.support_categories (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    name text not null,
    description text not null default '',
    default_priority text not null default 'medium' check (default_priority in ('low', 'medium', 'high', 'urgent')),
    is_active boolean not null default true,
    created_at timestamptz not null default now(),
    unique (workspace_id, name)
);

create index if not exists idx_categories_workspace on public.support_categories(workspace_id);

-- Knowledge Base Documents
create table if not exists public.documents (
    id uuid primary key default gen_random_uuid(),
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    title text not null,
    filename text not null,
    file_type text not null check (file_type in ('pdf', 'txt', 'md')),
    file_size bigint not null default 0,
    raw_text text not null default '',
    status text not null default 'pending' check (status in ('pending', 'processing', 'indexed', 'failed')),
    error_message text,
    chunk_count integer not null default 0,
    is_demo boolean not null default false,
    uploaded_by uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    indexed_at timestamptz
);

create index if not exists idx_documents_workspace_status on public.documents(workspace_id, status);

-- Knowledge Base Document Chunks with pgvector embeddings (1536 dimensions)
create table if not exists public.document_chunks (
    id uuid primary key default gen_random_uuid(),
    document_id uuid not null references public.documents(id) on delete cascade,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    chunk_index integer not null,
    content text not null,
    token_count integer not null default 0,
    metadata jsonb not null default '{}'::jsonb,
    embedding vector(1536) not null,
    created_at timestamptz not null default now()
);

create index if not exists idx_chunks_document on public.document_chunks(document_id);
create index if not exists idx_chunks_workspace on public.document_chunks(workspace_id);
create index if not exists idx_chunks_embedding_hnsw
    on public.document_chunks using hnsw (embedding vector_cosine_ops);

-- Customer Records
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

-- Support Tickets
create table if not exists public.tickets (
    id uuid primary key default gen_random_uuid(),
    ticket_number integer generated by default as identity,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    customer_id uuid references public.customers(id) on delete set null,
    customer_name text not null,
    customer_email text not null,
    subject text not null,
    status text not null default 'open' check (status in ('open', 'in_progress', 'escalated', 'resolved', 'closed')),
    priority text not null default 'medium' check (priority in ('low', 'medium', 'high', 'urgent')),
    category text not null default 'General',
    handled_by text not null default 'ai' check (handled_by in ('ai', 'human', 'unassigned')),
    requires_human boolean not null default false,
    escalation_reason text,
    escalated_at timestamptz,
    assigned_to text,
    ai_confidence double precision,
    first_response_at timestamptz,
    resolved_at timestamptz,
    is_demo boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists idx_tickets_workspace_created on public.tickets(workspace_id, created_at desc);
create index if not exists idx_tickets_workspace_status on public.tickets(workspace_id, status);
create index if not exists idx_tickets_workspace_requires_human on public.tickets(workspace_id, requires_human) where requires_human = true;

-- Conversation Messages
create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    ticket_id uuid not null references public.tickets(id) on delete cascade,
    workspace_id uuid not null references public.workspaces(id) on delete cascade,
    sender_type text not null check (sender_type in ('customer', 'ai', 'agent', 'system')),
    sender_name text not null,
    content text not null,
    sources jsonb not null default '[]'::jsonb,
    confidence double precision,
    is_grounded boolean,
    created_at timestamptz not null default now()
);

create index if not exists idx_messages_ticket_created on public.messages(ticket_id, created_at asc);

-- Ticket Assignment Audit Records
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

-- Ticket Escalation Audit Records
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

-- Vector similarity search helper function
create or replace function public.match_document_chunks(
    p_workspace_id uuid,
    p_query_embedding vector(1536),
    p_match_count integer default 5
)
returns table (
    chunk_id uuid,
    document_id uuid,
    document_title text,
    filename text,
    chunk_index integer,
    content text,
    metadata jsonb,
    similarity double precision
)
language sql
stable
as $$
    select
        dc.id as chunk_id,
        dc.document_id,
        d.title as document_title,
        d.filename,
        dc.chunk_index,
        dc.content,
        dc.metadata,
        1 - (dc.embedding <=> p_query_embedding) as similarity
    from public.document_chunks dc
    inner join public.documents d on d.id = dc.document_id
    where dc.workspace_id = p_workspace_id
      and d.status = 'indexed'
    order by dc.embedding <=> p_query_embedding asc
    limit p_match_count;
$$;

-- Enable Row Level Security (Supabase best practice)
alter table public.workspaces enable row level security;
alter table public.workspace_settings enable row level security;
alter table public.support_categories enable row level security;
alter table public.documents enable row level security;
alter table public.document_chunks enable row level security;
alter table public.customers enable row level security;
alter table public.tickets enable row level security;
alter table public.messages enable row level security;
alter table public.ticket_assignments enable row level security;
alter table public.ticket_escalations enable row level security;

-- Workspace owner policies for Supabase client access
drop policy if exists "workspaces_owner_all" on public.workspaces;
create policy "workspaces_owner_all" on public.workspaces
    for all using (auth.uid() = owner_user_id)
    with check (auth.uid() = owner_user_id);

drop policy if exists "workspace_settings_owner_all" on public.workspace_settings;
create policy "workspace_settings_owner_all" on public.workspace_settings
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "categories_owner_all" on public.support_categories;
create policy "categories_owner_all" on public.support_categories
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "documents_owner_all" on public.documents;
create policy "documents_owner_all" on public.documents
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "chunks_owner_all" on public.document_chunks;
create policy "chunks_owner_all" on public.document_chunks
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "tickets_owner_all" on public.tickets;
create policy "tickets_owner_all" on public.tickets
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

drop policy if exists "messages_owner_all" on public.messages;
create policy "messages_owner_all" on public.messages
    for all using (
        exists (select 1 from public.workspaces w where w.id = workspace_id and w.owner_user_id = auth.uid())
    );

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

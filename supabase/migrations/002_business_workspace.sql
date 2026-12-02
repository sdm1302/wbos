begin;
create table public.crm_contacts (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses on delete cascade,
 name text not null, phone text not null check(phone ~ '^[1-9][0-9]{6,14}$'),
 stage text not null default 'New' check(stage in ('New','Qualified','Won','Lost')),
 consent boolean not null default false, notes text not null default '', owner_name text not null default '',
 created_at timestamptz not null default now(), unique(business_id,phone), unique(business_id,id)
);
create table public.crm_campaigns (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses on delete cascade,
 name text not null, template text not null, language text not null, segment text not null,
 created_at timestamptz not null default now(),unique(business_id,id)
);
create table public.crm_messages (
 id uuid primary key default gen_random_uuid(),business_id uuid not null,contact_id uuid not null,campaign_id uuid,
 direction text not null check(direction in ('incoming','outgoing','note')), body text not null,
 provider_id text unique,status text not null default 'received',created_at timestamptz not null default now(),
 foreign key(business_id,contact_id) references public.crm_contacts(business_id,id) on delete cascade,
 foreign key(business_id,campaign_id) references public.crm_campaigns(business_id,id) on delete cascade,
 unique(campaign_id,contact_id)
);
create table public.crm_tasks (
 id uuid primary key default gen_random_uuid(),business_id uuid not null,contact_id uuid not null,title text not null,
 due date not null,done boolean not null default false, created_at timestamptz not null default now(),
 foreign key(business_id,contact_id) references public.crm_contacts(business_id,id) on delete cascade
);
create index crm_messages_contact_time on public.crm_messages(business_id,contact_id,created_at desc);
create index crm_tasks_due on public.crm_tasks(business_id,due);
alter table public.crm_contacts enable row level security;
alter table public.crm_messages enable row level security;
alter table public.crm_campaigns enable row level security;
alter table public.crm_tasks enable row level security;
revoke all on public.crm_contacts,public.crm_messages,public.crm_campaigns,public.crm_tasks from public,anon,authenticated;
grant select,insert,update,delete on public.crm_contacts,public.crm_messages,public.crm_campaigns,public.crm_tasks to service_role;
commit;

begin;
create table public.crm_products (
 id uuid primary key default gen_random_uuid(), business_id uuid not null references public.businesses on delete cascade,
 name text not null check(length(name) between 1 and 140), description text not null default '',
 currency text not null check(currency in ('USD','INR','EUR','GBP')), price_minor bigint not null check(price_minor between 0 and 999999999),
 created_at timestamptz not null default now(), unique(business_id,id)
);
create table public.crm_deals (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, contact_id uuid not null,
 title text not null check(length(title) between 1 and 140), currency text not null check(currency in ('USD','INR','EUR','GBP')),
 value_minor bigint not null check(value_minor between 0 and 999999999),close_date date not null,
 stage text not null check(stage in ('Discovery','Proposal','Negotiation','Won','Lost')),
 created_at timestamptz not null default now(),
 foreign key(business_id,contact_id) references public.crm_contacts(business_id,id) on delete cascade
);
create table public.crm_quotes (
 id uuid primary key default gen_random_uuid(), business_id uuid not null, contact_id uuid not null,
 customer_name text not null, currency text not null check(currency in ('USD','INR','EUR','GBP')),
 items jsonb not null check(jsonb_typeof(items)='array' and jsonb_array_length(items) between 1 and 30),
 total_minor bigint not null check(total_minor>=0),valid_until date not null,
 status text not null default 'Draft' check(status in ('Draft','Shared','Accepted','Declined')),
 created_at timestamptz not null default now(),
 foreign key(business_id,contact_id) references public.crm_contacts(business_id,id) on delete cascade
);
create table public.crm_snippets (
 id uuid primary key default gen_random_uuid(),business_id uuid not null references public.businesses on delete cascade,
 title text not null check(length(title) between 1 and 140),body text not null check(length(body) between 1 and 4000),
 created_at timestamptz not null default now()
);
create index crm_deals_business_stage on public.crm_deals(business_id,stage);
create index crm_quotes_contact on public.crm_quotes(business_id,contact_id);
create index crm_snippets_business on public.crm_snippets(business_id);
alter table public.crm_products enable row level security;
alter table public.crm_deals enable row level security;
alter table public.crm_quotes enable row level security;
alter table public.crm_snippets enable row level security;
revoke all on public.crm_products,public.crm_deals,public.crm_quotes,public.crm_snippets from public,anon,authenticated;
grant select,insert,update,delete on public.crm_products,public.crm_deals,public.crm_quotes,public.crm_snippets to service_role;
commit;

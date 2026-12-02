begin;
alter table public.crm_campaigns
 add column state text not null default 'Ready' check(state in ('Draft','Ready','Paused','Archived')),
 add column owner_filter text not null default '',
 add column recipient_limit integer check(recipient_limit between 1 and 100000),
 add column batch_size integer not null default 25 check(batch_size between 1 and 100),
 add column message_body text not null default '',
 add column parameters jsonb not null default '[]' check(jsonb_typeof(parameters)='array');
alter table public.crm_campaigns alter column state set default 'Draft';
create index crm_campaign_submissions on public.crm_messages(business_id,campaign_id) where campaign_id is not null;
alter table public.businesses add column public_name text not null default '', add column website text not null default '', add column contact_email text not null default '', add column description text not null default '';
create table public.crm_lists(id uuid primary key default gen_random_uuid(),business_id uuid not null references public.businesses on delete cascade,name text not null,created_at timestamptz not null default now(),unique(business_id,id));
create table public.crm_list_contacts(id uuid primary key default gen_random_uuid(),business_id uuid not null,list_id uuid not null,contact_id uuid not null,created_at timestamptz not null default now(),
 foreign key(business_id,list_id) references public.crm_lists(business_id,id) on delete cascade,
 foreign key(business_id,contact_id) references public.crm_contacts(business_id,id) on delete cascade,unique(list_id,contact_id));
alter table public.crm_lists enable row level security;
alter table public.crm_list_contacts enable row level security;
revoke all on public.crm_lists,public.crm_list_contacts from public,anon,authenticated;
grant select,insert,update,delete on public.crm_lists,public.crm_list_contacts to service_role;
alter table public.crm_campaigns add column list_id uuid,add foreign key(business_id,list_id) references public.crm_lists(business_id,id);
create function public.import_lead_list(tenant uuid,request_id uuid,list_name text,records jsonb) returns uuid language plpgsql set search_path='' as $import$
declare r record; cid uuid;
begin
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 5000 or length(trim(list_name)) not between 1 and 100 then raise exception 'Invalid list'; end if;
 insert into public.crm_lists(id,business_id,name) values(request_id,tenant,list_name) on conflict(id) do nothing;
 if not found then
   if exists(select from public.crm_lists where id=request_id and business_id=tenant) then return request_id; end if;
   raise exception 'Invalid import identifier';
 end if;
 for r in select distinct on (phone) * from jsonb_to_recordset(records) as x(name text,phone text,stage text,consent boolean,owner_name text) order by phone, name loop
   insert into public.crm_contacts(business_id,name,phone,stage,consent,owner_name) values(tenant,r.name,r.phone,r.stage,coalesce(r.consent,false),coalesce(r.owner_name,'')) on conflict(business_id,phone) do nothing;
   select id into strict cid from public.crm_contacts where business_id=tenant and phone=r.phone;
   insert into public.crm_list_contacts(business_id,list_id,contact_id) values(tenant,request_id,cid);
 end loop;
 return request_id;
end $import$;
revoke all on function public.import_lead_list(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.import_lead_list(uuid,uuid,text,jsonb) to service_role;
create function public.guard_campaign_submission() returns trigger language plpgsql set search_path='' as $$
declare campaign public.crm_campaigns; customer public.crm_contacts;
begin
 if new.campaign_id is null then return new; end if;
 select * into strict campaign from public.crm_campaigns where business_id=new.business_id and id=new.campaign_id for update;
 select * into strict customer from public.crm_contacts where business_id=new.business_id and id=new.contact_id for share;
 if campaign.list_id is not null and not exists(select from public.crm_list_contacts where business_id=new.business_id and list_id=campaign.list_id and contact_id=new.contact_id) then raise exception 'Contact outside selected list'; end if;
 if campaign.state<>'Ready' or not customer.consent or (campaign.segment<>'All' and campaign.segment<>customer.stage)
    or (campaign.owner_filter<>'' and campaign.owner_filter<>customer.owner_name) then
   raise exception 'Campaign paused or recipient ineligible';
 end if;
 if campaign.recipient_limit is not null and (select count(*) from public.crm_messages where business_id=new.business_id and campaign_id=new.campaign_id)>=campaign.recipient_limit then
   raise exception 'Campaign recipient limit reached';
 end if;
 return new;
end $$;
create trigger validate_campaign_send before insert on public.crm_messages for each row when(new.campaign_id is not null) execute function public.guard_campaign_submission();
commit;

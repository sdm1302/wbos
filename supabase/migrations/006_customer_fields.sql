begin;
alter table public.crm_contacts add column field_values jsonb not null default '{}' check(jsonb_typeof(field_values)='object');
create table public.crm_field_definitions (
 id uuid primary key default gen_random_uuid(),business_id uuid not null references public.businesses on delete cascade,
 field_key text not null check(field_key ~ '^[a-z][a-z0-9_]{0,39}$' and field_key not in ('product','scheme','service','constructor','prototype')),
 label text not null check(length(label) between 1 and 60),
 created_at timestamptz not null default now(), unique(business_id,field_key)
);
alter table public.crm_field_definitions enable row level security;
revoke all on public.crm_field_definitions from public,anon,authenticated;
grant select,insert on public.crm_field_definitions to service_role;
create function public.campaign_fields_ready(params jsonb, vals jsonb) returns boolean language sql immutable set search_path='' as $fn$
 select not exists(select from jsonb_array_elements_text(params) p where left(p,7)='@field:' and coalesce(trim(vals->>substr(p,8)),'')='');
$fn$;
create function public.check_recipient_fields() returns trigger language plpgsql set search_path='' as $fn$
declare params jsonb; vals jsonb;
begin
 select parameters into strict params from public.crm_campaigns where business_id=new.business_id and id=new.campaign_id for update;
 select field_values into strict vals from public.crm_contacts where business_id=new.business_id and id=new.contact_id for share;
 if not public.campaign_fields_ready(params,vals) then raise exception 'Missing recipient field';end if;
 return new;
end $fn$;
create trigger check_recipient_fields before insert on public.crm_messages for each row when(new.campaign_id is not null) execute function public.check_recipient_fields();
create or replace function public.import_lead_list(tenant uuid,request_id uuid,list_name text,records jsonb) returns uuid language plpgsql set search_path='' as $import$
declare r record; cid uuid;
begin
 if jsonb_typeof(records)<>'array' or jsonb_array_length(records) not between 1 and 5000 or length(trim(list_name)) not between 1 and 100 then raise exception 'Invalid list'; end if;
 insert into public.crm_lists(id,business_id,name) values(request_id,tenant,list_name) on conflict(id) do nothing;
 if not found then
   if exists(select from public.crm_lists where id=request_id and business_id=tenant) then return request_id; end if;
   raise exception 'Invalid import identifier';
 end if;
 for r in select distinct on (phone) * from jsonb_to_recordset(records) as x(name text,phone text,stage text,consent boolean,owner_name text,field_values jsonb) order by phone, name loop
   insert into public.crm_contacts(business_id,name,phone,stage,consent,owner_name) values(tenant,r.name,r.phone,r.stage,coalesce(r.consent,false),coalesce(r.owner_name,'')) on conflict(business_id,phone) do nothing;
   select id into strict cid from public.crm_contacts where business_id=tenant and phone=r.phone;
   if coalesce(r.field_values,'{}'::jsonb)<>'{}'::jsonb then
     update public.crm_contacts set field_values=r.field_values||field_values where business_id=tenant and id=cid;
   end if;
   insert into public.crm_list_contacts(business_id,list_id,contact_id) values(tenant,request_id,cid);
 end loop;
 return request_id;
end $import$;

drop function public.reserve_campaign_recipient(uuid);
create function public.reserve_campaign_recipient(cid uuid) returns table(message_id uuid,phone text,customer_name text,customer_fields jsonb) language plpgsql set search_path='' as $fn$
declare c public.crm_campaigns; p public.crm_contacts; mid uuid;
begin
 select * into strict c from public.crm_campaigns where id=cid for update;
 if c.schedule_local is null or c.state<>'Ready' or not public.campaign_time_open(c,clock_timestamp()) then return; end if;
 select * into p from public.crm_contacts x where x.business_id=c.business_id and x.consent and public.campaign_fields_ready(c.parameters,x.field_values)
 and x.created_at <= (c.schedule_local at time zone c.schedule_zone)
 and (c.segment='All' or c.segment=x.stage) and (c.owner_filter='' or c.owner_filter=x.owner_name)
 and (c.list_id is null or exists(select from public.crm_list_contacts l where l.business_id=c.business_id and l.list_id=c.list_id and l.contact_id=x.id))
 and not exists(select from public.crm_messages m where m.campaign_id=c.id and m.contact_id=x.id)
 order by x.created_at,x.id limit 1 for share;
 if p.id is null or (c.recipient_limit is not null and (select count(*) from public.crm_messages m where m.campaign_id=c.id)>=c.recipient_limit) then
 update public.crm_campaigns set finished_at=clock_timestamp() where id=c.id; return; end if;
 insert into public.crm_messages(business_id,contact_id,campaign_id,direction,body,status) values(c.business_id,p.id,c.id,'outgoing',c.message_body,'submitting') returning id into mid;
 return query select mid,p.phone,p.name,p.field_values;
end $fn$;

revoke all on function public.reserve_campaign_recipient(uuid) from public,anon,authenticated;
grant execute on function public.reserve_campaign_recipient(uuid) to service_role;
commit;

begin;
alter table public.crm_campaigns
 add column custom_copy boolean not null default false,
 add column link_url text not null default '',
 add column link_label text not null default '',
 add column schedule_local timestamp,
 add column schedule_zone text not null default 'UTC',
 add column window_start time not null default '00:00',
 add column window_end time not null default '24:00',
 add column send_days smallint[] not null default array[1,2,3,4,5,6,7]::smallint[],
 add column worker_after timestamptz not null default '-infinity',
 add column finished_at timestamptz,
 add constraint campaign_window check(window_start<window_end and cardinality(send_days)>0 and send_days <@ array[1,2,3,4,5,6,7]::smallint[]);
create function public.check_campaign_start() returns trigger language plpgsql set search_path='' as $fn$
begin
 if new.schedule_local is not null then
   if (new.schedule_local at time zone new.schedule_zone) <= clock_timestamp() then raise exception 'Choose a future campaign start'; end if;
   if ((new.schedule_local at time zone new.schedule_zone) at time zone new.schedule_zone) <> new.schedule_local then raise exception 'Local time does not exist in this time zone'; end if;
 end if;
 return new;
end $fn$;
create trigger future_campaign before insert or update of schedule_local,schedule_zone on public.crm_campaigns for each row execute function public.check_campaign_start();
create index crm_due_campaigns on public.crm_campaigns(worker_after) where state='Ready' and schedule_local is not null and finished_at is null;
create function public.campaign_time_open(c public.crm_campaigns, at_time timestamptz) returns boolean language sql stable set search_path='' as $fn$
 select c.schedule_local is null or (c.finished_at is null and at_time >= (c.schedule_local at time zone c.schedule_zone)
 and extract(isodow from at_time at time zone c.schedule_zone)::int=any(c.send_days)
 and (at_time at time zone c.schedule_zone)::time>=c.window_start and (at_time at time zone c.schedule_zone)::time<c.window_end)
$fn$;
create function public.check_campaign_clock() returns trigger language plpgsql set search_path='' as $fn$
declare c public.crm_campaigns;
begin
 select * into strict c from public.crm_campaigns where id=new.campaign_id and business_id=new.business_id for update;
 if not public.campaign_time_open(c,clock_timestamp()) then raise exception 'Outside delivery schedule'; end if;
 return new;
end $fn$;
create trigger campaign_clock before insert on public.crm_messages for each row when(new.campaign_id is not null) execute function public.check_campaign_clock();
create function public.claim_due_campaigns() returns setof public.crm_campaigns language sql set search_path='' as $fn$
 update public.crm_campaigns set worker_after=now()+interval '2 minutes'
 where id in(select c.id from public.crm_campaigns c where c.schedule_local is not null and c.state='Ready' and c.finished_at is null and c.worker_after<=now() and public.campaign_time_open(c,now())
 order by c.worker_after,c.created_at limit 3 for update skip locked) returning *
$fn$;
create function public.reserve_campaign_recipient(cid uuid) returns table(message_id uuid,phone text,customer_name text) language plpgsql set search_path='' as $fn$
declare c public.crm_campaigns; p public.crm_contacts; mid uuid;
begin
 select * into strict c from public.crm_campaigns where id=cid for update;
 if c.schedule_local is null or c.state<>'Ready' or not public.campaign_time_open(c,clock_timestamp()) then return; end if;
 select * into p from public.crm_contacts x where x.business_id=c.business_id and x.consent
 and x.created_at <= (c.schedule_local at time zone c.schedule_zone)
 and (c.segment='All' or c.segment=x.stage) and (c.owner_filter='' or c.owner_filter=x.owner_name)
 and (c.list_id is null or exists(select from public.crm_list_contacts l where l.business_id=c.business_id and l.list_id=c.list_id and l.contact_id=x.id))
 and not exists(select from public.crm_messages m where m.campaign_id=c.id and m.contact_id=x.id)
 order by x.created_at,x.id limit 1 for share;
 if p.id is null or (c.recipient_limit is not null and (select count(*) from public.crm_messages m where m.campaign_id=c.id)>=c.recipient_limit) then
 update public.crm_campaigns set finished_at=clock_timestamp() where id=c.id; return; end if;
 insert into public.crm_messages(business_id,contact_id,campaign_id,direction,body,status) values(c.business_id,p.id,c.id,'outgoing',c.message_body,'submitting') returning id into mid;
 return query select mid,p.phone,p.name;
end $fn$;
revoke all on function public.claim_due_campaigns(),public.reserve_campaign_recipient(uuid) from public,anon,authenticated;
grant execute on function public.claim_due_campaigns(),public.reserve_campaign_recipient(uuid) to service_role;
commit;

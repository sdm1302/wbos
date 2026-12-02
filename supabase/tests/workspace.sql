begin;
insert into businesses values ('00000000-0000-4000-8000-000000000001'),('00000000-0000-4000-8000-000000000002');
set local role service_role;
insert into crm_contacts(id,business_id,name,phone) values ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000001','Test contact','12025550101');
insert into crm_tasks(business_id,contact_id,title,due) select business_id,id,'Call customer',current_date from crm_contacts;
insert into crm_messages(business_id,contact_id,body,direction,provider_id) select business_id,id,'Hello','incoming','test-provider' from crm_contacts;
do $$ begin
  begin
    insert into crm_tasks(business_id,contact_id,title,due) select '00000000-0000-4000-8000-000000000002',id,'Cross tenant',current_date from crm_contacts;
    raise exception 'Foreign tenant reference accepted';
  exception when foreign_key_violation then null; end;
  if exists(select from crm_contacts where consent) then raise exception 'Unexpected consent'; end if;
  if has_table_privilege('authenticated','crm_messages','select') or has_table_privilege('anon','crm_contacts','insert') then raise exception 'Unexpected direct client access'; end if;
end $$;
insert into crm_products(business_id,name,price_minor,currency) select business_id,'Consultation',12000,'INR' from crm_contacts;
insert into crm_deals(business_id,contact_id,title,value_minor,currency,stage,close_date) select business_id,id,'New deal',24000,'INR','Proposal',current_date from crm_contacts;
insert into crm_quotes(business_id,contact_id,customer_name,items,total_minor,currency,valid_until)
 select c.business_id,c.id,c.name,jsonb_build_array(jsonb_build_object('name',p.name,'product_id',p.id,'unit_minor',p.price_minor,'quantity',2)),p.price_minor*2,p.currency,current_date
 from crm_contacts c join crm_products p on p.business_id=c.business_id;
update crm_products set price_minor=16000;
insert into crm_snippets(business_id,title,body) select business_id,'Welcome','How can we help?' from crm_contacts;
do $$ begin
 if (select total_minor from crm_quotes)<>24000 or (select (items->0->>'unit_minor')::bigint from crm_quotes)<>12000 then raise exception 'Quote snapshot changed'; end if;
 if has_table_privilege('authenticated','crm_deals','insert') or has_table_privilege('anon','crm_quotes','select') then raise exception 'Unexpected sales table access'; end if;
 begin
 insert into crm_deals(business_id,contact_id,title,value_minor,currency,stage,close_date) select '00000000-0000-4000-8000-000000000002',id,'Wrong tenant',0,'USD','Discovery',current_date from crm_contacts;
 raise exception 'Deal accepted foreign contact';
 exception when foreign_key_violation then null; end;
end $$;
do $test$
declare tenant uuid:='00000000-0000-4000-8000-000000000001'; list uuid:=gen_random_uuid(); campaign uuid; customer uuid; payload jsonb;
begin
 payload:='[{"name":"Existing","phone":"12025550101","stage":"Won","consent":true,"owner_name":""},{"name":"New customer","phone":"12025550102","stage":"New","consent":true,"owner_name":"Alex"},{"name":"Second","phone":"12025550103","stage":"New","consent":true,"owner_name":"Alex"}]';
 perform public.import_lead_list(tenant,list,'Event leads',payload);
 perform public.import_lead_list(tenant,list,'Event leads',payload);
 if (select count(*) from crm_list_contacts where list_id=list)<>3 or (select consent from crm_contacts where business_id=tenant and phone='12025550101') then raise exception 'Import replay or consent preservation failed'; end if;
 insert into crm_campaigns(business_id,name,template,language,segment,list_id,state,owner_filter,recipient_limit) values(tenant,'Event','event','en_US','New',list,'Paused','Alex',1) returning id into campaign;
 select id into customer from crm_contacts where business_id=tenant and phone='12025550102';
 begin
   insert into crm_messages(business_id,contact_id,campaign_id,body,direction) values(tenant,customer,campaign,'Hello','outgoing');
   raise exception 'Pause failed';
 exception when raise_exception then if sqlerrm<>'Campaign paused or recipient ineligible' then raise; end if; end;
 update crm_campaigns set state='Ready' where id=campaign;
 insert into crm_messages(business_id,contact_id,campaign_id,body,direction) values(tenant,customer,campaign,'Hello','outgoing');
 begin
   insert into crm_messages(business_id,contact_id,campaign_id,body,direction) select tenant,id,campaign,'Hello','outgoing' from crm_contacts where phone='12025550103';
   raise exception 'Cap failed';
 exception when raise_exception then if sqlerrm<>'Campaign recipient limit reached' then raise; end if; end;
end $test$;
reset role;
do $schedule$
declare c crm_campaigns; cid uuid; mid uuid;
begin
 select * into c from crm_campaigns limit 1;
 c.schedule_local='2030-01-07 10:00';c.schedule_zone='Asia/Kolkata';c.window_start='09:00';c.window_end='18:00';c.send_days=array[1,2,3,4,5];
 if public.campaign_time_open(c,'2030-01-07 04:29+00') or not public.campaign_time_open(c,'2030-01-07 04:30+00') or public.campaign_time_open(c,'2030-01-07 12:30+00') or public.campaign_time_open(c,'2030-01-12 06:30+00') then raise exception 'Schedule boundary failed'; end if;
 alter table crm_campaigns disable trigger future_campaign;
 insert into crm_campaigns(business_id,name,template,language,segment,state,schedule_local,schedule_zone,recipient_limit)
 values(c.business_id,'Scheduled','example','en_US','New','Ready',now() at time zone 'UTC','UTC',1) returning id into cid;
 alter table crm_campaigns enable trigger future_campaign;
 if not exists(select from public.claim_due_campaigns() d where d.id=cid) then raise exception 'Campaign not claimed'; end if;
 select message_id into mid from public.reserve_campaign_recipient(cid);
 if mid is null or exists(select from public.reserve_campaign_recipient(cid)) then raise exception 'Reservation cap failed'; end if;
 if has_function_privilege('anon','public.reserve_campaign_recipient(uuid)','execute') then raise exception 'Public worker access'; end if;
end $schedule$;
do $fields$
declare tenant uuid:='00000000-0000-4000-8000-000000000001'; campaign uuid; rec record;
begin
 update crm_contacts set field_values='{"product":"Retail kit"}' where business_id=tenant and phone='12025550103';
 perform public.import_lead_list(tenant,gen_random_uuid(),'Catalogue updates','[{"name":"Example","phone":"12025550103","stage":"New","consent":false,"owner_name":"","field_values":{"product":"Other","scheme":"Launch"}}]');
 if (select field_values from crm_contacts where business_id=tenant and phone='12025550103') <> '{"product":"Retail kit","scheme":"Launch"}'::jsonb then raise exception 'Import overwrote saved product';end if;
 insert into crm_campaigns(business_id,name,template,language,segment,state,parameters) values(tenant,'Personal offers','offer','en_US','All','Ready','["@field:product","@field:scheme"]') returning id into campaign;
 begin
  insert into crm_messages(business_id,contact_id,campaign_id,body,direction) select tenant,id,campaign,'Example','outgoing' from crm_contacts where phone='12025550102' and business_id=tenant;
  raise exception 'Missing values accepted';
 exception when raise_exception then if sqlerrm<>'Missing recipient field' then raise;end if;end;
 alter table crm_campaigns disable trigger future_campaign;
 update crm_campaigns set schedule_local=now() at time zone 'UTC' where id=campaign;
 alter table crm_campaigns enable trigger future_campaign;
 select * into rec from public.reserve_campaign_recipient(campaign);
 if rec.phone is distinct from '12025550103' or rec.customer_fields->>'product' is distinct from 'Retail kit' then raise exception 'Incorrect recipient merge values';end if;
 if exists(select from public.reserve_campaign_recipient(campaign)) then raise exception 'Unexpected eligible customer';end if;
end $fields$;
rollback;

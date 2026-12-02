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
rollback;

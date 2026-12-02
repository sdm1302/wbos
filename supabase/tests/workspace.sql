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
rollback;

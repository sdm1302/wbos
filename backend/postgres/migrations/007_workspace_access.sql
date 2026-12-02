-- Only trusted backend sessions may assume this group. Set both values locally
-- inside a transaction after checking the signed-in user and WhatsApp connection.
do $policies$
declare tab text;
begin
  foreach tab in array array['crm_contacts','crm_campaigns','crm_messages','crm_tasks','crm_products','crm_deals','crm_quotes','crm_snippets','crm_lists','crm_list_contacts','crm_field_definitions']
  loop
    execute format('create policy member_access on public.%I for all to wbos_runtime using (
      business_id = nullif(current_setting(''wbos.business_id'',true),'''')::uuid
      and exists (select from public."BusinessMembers" member
        where member."BusinessId" = business_id and member."UserId" = current_setting(''wbos.user_id'',true))
    )', tab);
  end loop;
end $policies$;

grant usage on schema public to wbos_runtime;
grant select, insert, update, delete on "AspNetUsers", "AspNetRoles", "AspNetUserRoles", "AspNetUserClaims",
  "AspNetRoleClaims", "AspNetUserLogins", "AspNetUserTokens", "Businesses", "BusinessMembers", "WhatsAppConnections" to wbos_runtime;
grant usage, select on sequence "AspNetUserClaims_Id_seq", "AspNetRoleClaims_Id_seq" to wbos_runtime;

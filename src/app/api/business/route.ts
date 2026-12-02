import { requireAccount, activeConnection } from '@/lib/access';
import { admin } from '@/lib/supabase/server';
import { graph } from '@/lib/meta';
import { decrypt } from '@/lib/security';

export const dynamic='force-dynamic';
const stages=['New','Qualified','Won','Lost'];
const tables=['crm_contacts','crm_messages','crm_campaigns','crm_tasks'] as const;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function problem(message:string,status=400){return Response.json({error:message},{status});}
async function account(){
  const {businessId}=await requireAccount();
  const phone=await activeConnection(businessId);
  return phone ? {businessId,phone,db:admin()} : null;
}
export async function GET(){
  const a=await account();
  if(!a)return problem('Connect WhatsApp to open your workspace.',403);
  const data=await Promise.all(tables.map(async table=>{
    const rows:Record<string,unknown>[]=[];
    for(let offset=0;;offset+=500){
      const page=await a.db.from(table).select('*').eq('business_id',a.businessId).order('created_at').order('id').range(offset,offset+499);
      if(page.error)throw new Error('Workspace data unavailable');
      rows.push(...page.data);if(page.data.length<500)return rows;
    }
  }));
  return Response.json({contacts:data[0],messages:data[1],campaigns:data[2],tasks:data[3],business:a.phone.verified_name||a.phone.display_phone_number},{headers:{'Cache-Control':'private, no-store'}});
}
export async function POST(req:Request){
  if(req.headers.get('origin')!==new URL(req.url).origin)return problem('Invalid origin.',403);
  const a=await account();if(!a)return problem('Reconnect WhatsApp.',403);
  const {db,businessId}=a;
  const body=await req.json().catch(()=>null);
  if(!body||typeof body!=='object')return problem('Invalid form.');
  const str=(k:string)=>typeof body[k]==='string'?body[k].trim():'';
  const action=str('action'),id=str('id'),contactId=str('contact_id');
  const success=()=>Response.json({ok:true});
  if(action==='contact'){
    const phone=str('phone').replace(/[\s()+-]/g,''),name=str('name'),stage=str('stage');
    if(!name||name.length>100||!/^\d{7,15}$/.test(phone)||!stages.includes(stage)||str('notes').length>2000||str('owner_name').length>100)return problem('Check the contact details.');
    const row={name,phone,stage,notes:str('notes'),owner_name:str('owner_name'),consent:body.consent===true};
    const query=id?db.from('crm_contacts').update(row).eq('business_id',businessId).eq('id',id):db.from('crm_contacts').insert({...row,business_id:businessId});
    const r=await query.select('id').single();return r.error?problem('Unable to save. Check the number and any duplicate contact.',409):success();
  }
  if(action==='complete'){
    const r=await db.from('crm_tasks').update({done:body.done===true}).eq('business_id',businessId).eq('id',id).select('id').single();
    return r.error?problem('Follow-up unavailable.',404):success();
  }
  if(action==='campaign'){
    if(!str('name')||str('name').length>100||!/^[a-z0-9_]{1,128}$/.test(str('template'))||!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(str('language'))||!['All',...stages].includes(str('segment')))return problem('Check the campaign and template.');
    const r=await db.from('crm_campaigns').insert({business_id:businessId,name:str('name'),template:str('template'),language:str('language'),segment:str('segment')});
    return r.error?problem('Could not save campaign.',409):success();
  }
  const contact=await db.from('crm_contacts').select('*').eq('business_id',businessId).eq('id',contactId).maybeSingle();
  if(!contact.data)return problem('Contact unavailable.',404);
  const c=contact.data;
  if(action==='task'){
    if(!str('title')||str('title').length>200||!/^\d{4}-\d{2}-\d{2}$/.test(str('due')))return problem('Enter a follow-up and date.');
    const r=await db.from('crm_tasks').insert({business_id:businessId,contact_id:contactId,title:str('title'),due:str('due')});
    return r.error?problem('Could not save follow-up.'):success();
  }
  let message=str('body'),campaignId:string|null=null;
  let payload:Record<string,unknown>={type:'text',text:{body:message}};
  if(action==='sendCampaign'){
    const campaign=await db.from('crm_campaigns').select('*').eq('business_id',businessId).eq('id',str('campaign_id')).single();
    if(!campaign.data||!c.consent||(campaign.data.segment!=='All'&&campaign.data.segment!==c.stage))return problem('Contact is outside the opted-in audience.',403);
    campaignId=campaign.data.id;message=campaign.data.template;
    payload={type:'template',template:{name:message,language:{code:campaign.data.language}}};
  } else if(!['reply','note'].includes(action)||!message||message.length>4000)return problem('Enter a message of up to 4,000 characters.');
  if(action==='reply'){
    const since=new Date(Date.now()-86400000).toISOString();
    const recent=await db.from('crm_messages').select('id').eq('business_id',businessId).eq('contact_id',contactId).eq('direction','incoming').gte('created_at',since).limit(1);
    if(!recent.data?.length)return problem('The reply window has closed. Use an approved template.',409);
  }
  if(!idPattern.test(id))return problem('Missing request identifier.');
  const insert=await db.from('crm_messages').insert({id,business_id:businessId,contact_id:contactId,campaign_id:campaignId,body:message,direction:action==='note'?'note':'outgoing',status:action==='note'?'internal':'submitting'});
  if(insert.error)return problem('This item could not be added or has already been submitted.',409);
  if(action==='note')return success();
  const creds=await db.from('whatsapp_credentials').select('token_encrypted').eq('business_id',businessId).single();
  try {
    if(!creds.data)throw new Error('No credentials');
    const token=decrypt(creds.data.token_encrypted,process.env.TOKEN_ENCRYPTION_KEY!);
    const sent=await graph<{messages:{id:string}[]}>(a.phone.phone_number_id+'/messages',token,'POST',{messaging_product:'whatsapp',to:c.phone,biz_opaque_callback_data:id,...payload});
    const result=await db.from('crm_messages').update({provider_id:sent.messages[0].id,status:'accepted'}).eq('id',id).eq('business_id',businessId).eq('status','submitting');
    if(result.error)throw new Error('Status unavailable');
    return success();
  }catch{
    await db.from('crm_messages').update({status:'unconfirmed'}).eq('business_id',businessId).eq('id',id).eq('status','submitting');
    return problem('Delivery is unconfirmed. Check the inbox before sending again.',502);
  }
}

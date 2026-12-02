import { requireAccount, activeConnection } from '@/lib/access';
import { admin } from '@/lib/supabase/server';
import { graph } from '@/lib/meta';
import { decrypt } from '@/lib/security';

export const dynamic='force-dynamic';
const stages=['New','Qualified','Won','Lost'];
const tables=['crm_contacts','crm_messages','crm_campaigns','crm_tasks','crm_products','crm_deals','crm_quotes','crm_snippets','crm_lists','crm_list_contacts','crm_field_definitions'] as const;
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function problem(message:string,status=400){return Response.json({error:message},{status});}
async function account(){
  const {businessId,role}=await requireAccount();
  const phone=await activeConnection(businessId);
  return phone ? {businessId,phone,role,db:admin()} : null;
}
type Template = {name:string;language:string;status:string;parameter_format?:string;components:{type:string;text?:string;buttons?:{type:string;text:string;url?:string}[]}[]};
async function availableTemplates(a:NonNullable<Awaited<ReturnType<typeof account>>>, name=''){
  const {data}=await a.db.from('whatsapp_credentials').select('token_encrypted').eq('business_id',a.businessId).single();
  if(!data)throw new Error('Missing connection');
  const token=decrypt(data.token_encrypted,process.env.TOKEN_ENCRYPTION_KEY!);
  const result:{name:string;language:string;body:string;slots:number;link_url:string;link_label:string}[]=[];
  const base=a.phone.waba_id+'/message_templates?fields=name,language,status,parameter_format,components&limit=100'+(name?'&name='+encodeURIComponent(name):'');
  let after='';
  do {
    const page=await graph<{data:Template[];paging?:{next?:string;cursors?:{after?:string}}}>(base+after,token);
    for(const t of page.data){
      if(t.status!=='APPROVED'||t.parameter_format==='NAMED'||t.components.some(c=>!['BODY','FOOTER','BUTTONS'].includes(c.type)))continue;
      const body=t.components.find(c=>c.type==='BODY')?.text;if(!body)continue;
      const slots=new Set(Array.from(body.matchAll(/\{\{(\d+)\}\}/g),m=>Number(m[1])));
      if(slots.size>10||Array.from(slots).some(n=>n<1||n>slots.size))continue;
      const buttons=t.components.find(c=>c.type==='BUTTONS')?.buttons||[];
      if(buttons.length>1||buttons.some(b=>b.type!=='URL'||!b.url?.startsWith('https://')||b.url.includes('{{')))continue;
      result.push({name:t.name,language:t.language,body,slots:slots.size,link_url:buttons[0]?.url||'',link_label:buttons[0]?.text||''});
    }
    after=page.paging?.next&&page.paging.cursors?.after?'&after='+encodeURIComponent(page.paging.cursors.after):'';
  }while(after);
  return result;
}
export async function GET(req:Request){
  const a=await account();
  if(!a)return problem('Connect WhatsApp to open your workspace.',403);
  if(new URL(req.url).searchParams.get('view')==='templates'){
    try{return Response.json(await availableTemplates(a),{headers:{'Cache-Control':'private, no-store'}})}
    catch{return problem('Could not load approved templates from Meta.',502)}
  }
  const data=await Promise.all(tables.map(async table=>{
    const rows:Record<string,unknown>[]=[];
    for(let offset=0;;offset+=500){
      const page=await a.db.from(table).select('*').eq('business_id',a.businessId).order('created_at').order('id').range(offset,offset+499);
      if(page.error)throw new Error('Workspace data unavailable');
      rows.push(...page.data);if(page.data.length<500)return rows;
    }
  }));
  const profile=await a.db.from('businesses').select('public_name,website,contact_email,description').eq('id',a.businessId).single();
  if(profile.error)throw new Error('Profile unavailable');
  return Response.json({fieldDefinitions:data[10],profile:profile.data,canEditProfile:['owner','admin'].includes(a.role),lists:data[8],listContacts:data[9],contacts:data[0],messages:data[1],campaigns:data[2],tasks:data[3],products:data[4],deals:data[5],quotes:data[6],snippets:data[7],business:profile.data.public_name||a.phone.verified_name||a.phone.display_phone_number},{headers:{'Cache-Control':'private, no-store'}});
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
  if(action==='profile'){
    if(!['owner','admin'].includes(a.role))return problem('Profile updates require a business administrator.',403);
    const name=str('public_name'),website=str('website'),email=str('contact_email'),description=str('description');
    if(!name||name.length>100||website.length>500||(website&&!/^https?:\/\/[^\s]+$/i.test(website))||email.length>254||(email&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||description.length>1200)return problem('Check your profile details.');
    const r=await db.from('businesses').update({public_name:name,website,contact_email:email,description}).eq('id',businessId);
    return r.error?problem('Profile update failed.'):success();
  }
  if(action==='defineField'){
    const label=str('label'),key=str('field_key');
    if(!label||label.length>60||!(/^[a-z][a-z0-9_]{0,39}$/).test(key))return problem('Enter a label and a valid column key.');
    const r=await db.from('crm_field_definitions').insert({business_id:businessId,label,field_key:key});
    return r.error?problem('This column name is reserved or already exists.',409):success();
  }
  const needsFields=['fieldValues','importLeads','campaign'].includes(action);
  const defs=needsFields?await db.from('crm_field_definitions').select('field_key').eq('business_id',businessId):null;
  if(defs?.error)return problem('Field definitions unavailable.',503);
  const knownFields=new Set(['product','scheme','service',...(defs?.data||[]).map(d=>d.field_key)]);
  function fieldValues(value:unknown){
    if(!value||typeof value!=='object'||Array.isArray(value))return null;
    const result:Record<string,string>=Object.create(null);
    for(const [key,v] of Object.entries(value)){
      if(!knownFields.has(key)||typeof v!=='string'||v.length>200||/[\r\n\t]/.test(v))return null;
      if(v.trim())result[key]=v.trim();
    }
    return result;
  }
  if(action==='fieldValues'){
    const values=fieldValues(body.field_values);
    if(!values)return problem('Each customer value must be a single line of up to 200 characters.');
    const r=await db.from('crm_contacts').update({field_values:values}).eq('business_id',businessId).eq('id',id).eq('field_values',JSON.stringify(body.previous||{})).select('id').single();
    return r.error?problem('Contact fields changed. Refresh before saving.',409):success();
  }
  if(action==='importLeads'){
    if(!idPattern.test(id)||!str('name')||str('name').length>100||!Array.isArray(body.records)||!body.records.length||body.records.length>5000)return problem('Import 1–5,000 valid contacts into a named list.');
    const records=[];
    for(const row of body.records){
      if(!row||typeof row.name!=='string'||!row.name.trim()||row.name.length>100||typeof row.phone!=='string'||!/^[1-9]\d{6,14}$/.test(row.phone)||!stages.includes(row.stage)||typeof row.consent!=='boolean'||typeof row.owner_name!=='string'||row.owner_name.length>100)return problem('Invalid import row.');
      const values=fieldValues(row.field_values||{});if(!values)return problem('Invalid customer field in CSV.');
      records.push({field_values:values,name:row.name.trim(),phone:row.phone,stage:row.stage,owner_name:row.owner_name.trim(),consent:row.consent});
    }
    const r=await db.rpc('import_lead_list',{tenant:businessId,request_id:id,list_name:str('name'),records});
    return r.error?problem('Could not import this list.',409):success();
  }
  const currency=str('currency');
  const validCurrency=['USD','INR','EUR','GBP'].includes(currency);
  const amount=str('amount');
  const validAmount=/^\d{1,7}(\.\d{1,2})?$/.test(amount);
  const minor=Math.round(Number(amount)*100);
  const title=str('title');
  if(action==='product'||action==='snippet'||action==='deal'){
    if(!title||title.length>140)return problem('Enter a title of up to 140 characters.');
    if(action!=='snippet'&&(!validCurrency||!validAmount))return problem('Check the amount and currency.');
    if(action==='deal'&&(!idPattern.test(contactId)||!['Discovery','Proposal','Negotiation','Won','Lost'].includes(str('stage'))||!/^\d{4}-\d{2}-\d{2}$/.test(str('close_date'))))return problem('Check the customer, stage and close date.');
    if(action==='snippet'&&(!str('body')||str('body').length>4000))return problem('Enter a reply of up to 4,000 characters.');
    if(str('description').length>2000)return problem('Keep the description under 2,000 characters.');
    const table=action==='product'?'crm_products':action==='deal'?'crm_deals':'crm_snippets';
    const row=action==='product'?{name:title,description:str('description'),currency,price_minor:minor}:
      action==='deal'?{title,contact_id:contactId,stage:str('stage'),close_date:str('close_date'),currency,value_minor:minor}:{title,body:str('body')};
    const result=id?await db.from(table).update(row).eq('business_id',businessId).eq('id',id).select('id').single():
      await db.from(table).insert({...row,business_id:businessId});
    return result.error?problem('Unable to save this record.',409):success();
  }
  if(action==='quoteStatus'){
    const status=str('status');
    if(!['Draft','Shared','Accepted','Declined'].includes(status))return problem('Invalid quote status.');
    const result=await db.from('crm_quotes').update({status}).eq('business_id',businessId).eq('id',id).select('id').single();
    return result.error?problem('Quote unavailable.',404):success();
  }
  if(action==='quote'){
    if(!idPattern.test(id)||!Array.isArray(body.items)||body.items.length<1||body.items.length>30||!/^\d{4}-\d{2}-\d{2}$/.test(str('valid_until')))return problem('Check the items and expiry date.');
    const lines=body.items as {product_id:string;quantity:number}[];
    if(lines.some(l=>!l||!idPattern.test(l.product_id)||!Number.isInteger(l.quantity)||l.quantity<1||l.quantity>999))return problem('Use quantities between 1 and 999.');
    const products=await db.from('crm_products').select('id,name,currency,price_minor').eq('business_id',businessId).in('id',lines.map(l=>l.product_id));
    const customer=await db.from('crm_contacts').select('name').eq('business_id',businessId).eq('id',contactId).single();
    if(products.error||customer.error)return problem('Customer or products unavailable.');
    const items=[];
    for(const line of lines){
      const p=products.data.find(p=>p.id===line.product_id);
      if(!p||p.currency!==products.data[0]?.currency)return problem('Choose items in one currency.');
      items.push({name:p.name,product_id:p.id,unit_minor:p.price_minor,quantity:line.quantity});
    }
    const total=items.reduce((sum,item)=>sum+item.unit_minor*item.quantity,0);
    const result=await db.from('crm_quotes').insert({id,business_id:businessId,contact_id:contactId,customer_name:customer.data.name,currency:products.data[0].currency,valid_until:str('valid_until'),items,total_minor:total});
    return result.error?problem('Quote could not be created. Refresh before retrying.',409):success();
  }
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
    const local=str('schedule_local')||null,zone=str('schedule_zone')||'UTC';
    try{new Intl.DateTimeFormat('en',{timeZone:zone})}catch{return problem('Choose a valid time zone.')}
    const start=str('window_start')||'00:00',end=str('window_end')||'24:00',days=body.send_days??[1,2,3,4,5,6,7];
    if((action==='reschedule'||action==='campaign')&&((local&&!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)||!(end==='24:00'||/^([01]\d|2[0-3]):[0-5]\d$/.test(end))||start>=end||!Array.isArray(days)||!days.length||days.some(d=>!Number.isInteger(d)||d<1||d>7)))return problem('Check your date, days and delivery window.');
  if(action==='reschedule'){
    const result=await db.from('crm_campaigns').update({schedule_local:local,schedule_zone:zone,window_start:start,window_end:end,send_days:days,finished_at:null,worker_after:new Date().toISOString()}).eq('business_id',businessId).eq('id',id).neq('state','Archived').select('id').single();
    return result.error?problem('Check the future start time and campaign status.',409):success();
  }
  if(action==='submitCopy'){
    const {data:c}=await db.from('crm_campaigns').select('*').eq('business_id',businessId).eq('id',id).eq('state','Draft').eq('custom_copy',true).single();
    if(!c)return problem('Save the custom draft first.');
    const creds=await db.from('whatsapp_credentials').select('token_encrypted').eq('business_id',businessId).single();
    if(!creds.data)return problem('Reconnect WhatsApp.',403);
    const components:Record<string,unknown>[]=[{type:'BODY',text:c.message_body,...(c.parameters.length?{example:{body_text:[c.parameters.map((p:string)=>p==='@first_name'?'Alex':p==='@full_name'?'Alex Morgan':p.startsWith('@field:')?'Example '+p.slice(7):p)]}}:{})}];
    if(c.link_url)components.push({type:'BUTTONS',buttons:[{type:'URL',text:c.link_label,url:c.link_url}]});
    try{await graph(a.phone.waba_id+'/message_templates',decrypt(creds.data.token_encrypted,process.env.TOKEN_ENCRYPTION_KEY!),'POST',{name:c.template,language:c.language,category:'MARKETING',components});return success()}
    catch{return problem('Meta could not accept this submission. Check the wording, language and template name in WhatsApp Manager.',409)}
  }
  if(action==='campaignState'){
    if(str('state')==='Ready'){
      const {data:c}=await db.from('crm_campaigns').select('*').eq('business_id',businessId).eq('id',id).single();
      if(!c)return problem('Campaign unavailable.');
      if(c.custom_copy){
        try{const matches=await availableTemplates(a,c.template);
          if(!matches.some(t=>t.language===c.language&&t.name===c.template&&t.body===c.message_body&&t.link_url===c.link_url&&t.link_label===c.link_label))return problem('Meta approval for this exact message and link is required before activation.',409)}
        catch{return problem('Unable to check Meta approval.',502)}
      }
    }
    const allowed:Record<string,string[]>={Ready:['Draft','Paused'],Paused:['Ready'],Archived:['Ready','Draft','Paused']};
    const from=allowed[str('state')];if(!from)return problem('Invalid campaign state.');
    const changed=await db.from('crm_campaigns').update({state:str('state')}).eq('business_id',businessId).eq('id',id).in('state',from).select('id').single();
    return changed.error?problem('Campaign state changed. Refresh to continue.',409):success();
  }
  if(action==='campaign'){
    const cap=body.recipient_limit===''||body.recipient_limit==null?null:Number(body.recipient_limit);
    const batch=Number(body.batch_size??25), parameters=body.parameters??[];
    if(!str('name')||str('name').length>100||!/^[a-z0-9_]{1,128}$/.test(str('template'))||!['All',...stages].includes(str('segment'))||str('owner_filter').length>100||
       (cap!==null&&(!Number.isInteger(cap)||cap<1||cap>100000))||!Number.isInteger(batch)||batch<1||batch>100||!Array.isArray(parameters)||
       parameters.some(p=>typeof p!=='string'||!p.trim()||p.length>200||/[\r\n\t]/.test(p)))return problem('Check the campaign settings.');
    let template;
    if(body.custom_copy===true){
      const copy=str('message_body'),url=str('link_url'),label=str('link_label');
      const tokens=Array.from(copy.matchAll(/\{\{(\d+)\}\}/g),m=>Number(m[1]));
      if(!copy||copy.length>1024||tokens.length>10||!/^([a-z]{2,3})(_[A-Z]{2})?$/.test(str('language'))||
        (copy.replace(/\{\{\d+\}\}/g,'').match(/[{}]/))||tokens.some((v,i)=>v!==i+1)||tokens.length!==parameters.length)return problem('Check the message and its numbered variables.');
      if(url){try{const u=new URL(url);if(u.protocol!=='https:'||u.username||u.password||url.length>2000||!label||label.length>25)throw Error()}catch{return problem('Use an HTTPS link and a button label of 1–25 characters.')}}
      template={name:str('template'),language:str('language'),body:copy,slots:tokens.length,link_url:url,link_label:url?label:''};
    }else{
      try{template=(await availableTemplates(a,str('template'))).find(t=>t.name===str('template')&&t.language===str('language'))}
      catch{return problem('Could not verify the approved template.',502)}
    }
    if(parameters.some(p=>p.startsWith('@field:')&&!knownFields.has(p.slice(7))))return problem('Unknown customer field.');
    if(!template||parameters.length!==template.slots)return problem('Select a template and fill all variables.');
    const row={name:str('name'),template:template.name,language:template.language,message_body:template.body,custom_copy:body.custom_copy===true,link_url:template.link_url,link_label:template.link_label,schedule_local:local,schedule_zone:zone,window_start:start,window_end:end,send_days:days,parameters,segment:str('segment'),owner_filter:str('owner_filter'),list_id:str('list_id')||null,recipient_limit:cap,batch_size:batch};
    const r=id?await db.from('crm_campaigns').update(row).eq('id',id).eq('business_id',businessId).eq('state','Draft').select('id').single():
       await db.from('crm_campaigns').insert({...row,business_id:businessId,state:'Draft'});
    return r.error?problem('Only drafts can be edited.',409):success();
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
    if(!campaign.data||campaign.data.state!=='Ready'||(campaign.data.owner_filter&&campaign.data.owner_filter!==c.owner_name)||!c.consent||(campaign.data.segment!=='All'&&campaign.data.segment!==c.stage))return problem('Contact is outside the opted-in audience.',403);
    campaignId=campaign.data.id;message=campaign.data.template;
    const values=(campaign.data.parameters as string[]).map(p=>p==='@first_name'?c.name.trim().split(/\s+/)[0]:p==='@full_name'?c.name:p.startsWith('@field:')?String(c.field_values?.[p.slice(7)]||''):p);
    if(values.some(v=>!v))return problem('Missing required customer field.',409);
    payload={type:'template',template:{name:message,language:{code:campaign.data.language},...(values.length?{components:[{type:'body',parameters:values.map(text=>({type:'text',text}))}]}:{})}};
    message=(campaign.data.message_body||message).replace(/\{\{(\d+)\}\}/g,(_:string,n:string)=>values[Number(n)-1]??'');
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

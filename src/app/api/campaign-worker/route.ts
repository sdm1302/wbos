import { createHash,timingSafeEqual } from 'node:crypto';
import { activeConnection } from '@/lib/access';
import { admin } from '@/lib/supabase/server';
import { decrypt } from '@/lib/security';
import { graph } from '@/lib/meta';
export const maxDuration=60;
const digest=(value:string)=>createHash('sha256').update(value).digest();
export async function POST(req:Request){
  const secret=process.env.CAMPAIGN_WORKER_SECRET;
  if(!secret||!timingSafeEqual(digest(req.headers.get('authorization')||''),digest('Bearer '+secret)))return new Response(null,{status:403});
  const db=admin(), deadline=Date.now()+35000;
  const {data:campaigns,error}=await db.rpc('claim_due_campaigns');
  if(error)return Response.json({error:'Scheduler unavailable'},{status:503});
  await Promise.all((campaigns||[]).map(async (c:{id:string;business_id:string;template:string;language:string;message_body:string;parameters:string[];batch_size:number})=>{
    const phone=await activeConnection(c.business_id);
    if(!phone)return;
    const credential=await db.from('whatsapp_credentials').select('token_encrypted').eq('business_id',c.business_id).single();
    if(!credential.data)return;
    const token=decrypt(credential.data.token_encrypted,process.env.TOKEN_ENCRYPTION_KEY!);
    for(let i=0;i<c.batch_size&&Date.now()<deadline;i++){
      const {data,error:claimError}=await db.rpc('reserve_campaign_recipient',{cid:c.id});
      if(claimError||!data?.length)break;
      const r=data[0],values=c.parameters.map(v=>v==='@first_name'?r.customer_name.split(/\s+/)[0]:v==='@full_name'?r.customer_name:v.startsWith('@field:')?r.customer_fields[v.slice(7)]:v);
      const text=c.message_body.replace(/\{\{(\d+)\}\}/g,(_,n)=>values[Number(n)-1]||'');
      try{
        const sent=await graph<{messages:{id:string}[]}>(phone.phone_number_id+'/messages',token,'POST',{messaging_product:'whatsapp',to:r.phone,biz_opaque_callback_data:r.message_id,type:'template',template:{name:c.template,language:{code:c.language},...(values.length?{components:[{type:'body',parameters:values.map(text=>({type:'text',text}))}]}:{})}});
        await db.from('crm_messages').update({body:text,status:'accepted',provider_id:sent.messages[0].id}).eq('id',r.message_id).eq('business_id',c.business_id).eq('status','submitting');
      }catch{
        await db.from('crm_messages').update({body:text,status:'unconfirmed'}).eq('id',r.message_id).eq('business_id',c.business_id).eq('status','submitting');
        break;
      }
    }
  }));
  return Response.json({checked:campaigns?.length||0});
}
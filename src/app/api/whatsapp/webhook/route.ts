import { NextRequest,NextResponse } from 'next/server';
import { validSignature } from '@/lib/security';
import { admin } from '@/lib/supabase/server';
export async function GET(req:NextRequest) {
 const p=req.nextUrl.searchParams;
 if(process.env.META_WEBHOOK_VERIFY_TOKEN&&p.get('hub.mode')==='subscribe'&&p.get('hub.verify_token')===process.env.META_WEBHOOK_VERIFY_TOKEN)return new Response(p.get('hub.challenge')||'',{headers:{'Content-Type':'text/plain'}});
 return new Response('Forbidden',{status:403});
}
export async function POST(req:NextRequest) {
 if(!process.env.META_APP_SECRET||!process.env.SUPABASE_SERVICE_ROLE_KEY)return new Response('Not configured',{status:503});
 const body=await req.text();if(!validSignature(body,req.headers.get('x-hub-signature-256'),process.env.META_APP_SECRET))return new Response('Forbidden',{status:403});
 try {
  const payload=JSON.parse(body);
  for(const entry of payload.entry||[]) for(const change of entry.changes||[]) {
   if(change.field==='messages'){
    const v=change.value;
    const db=admin();
    const conn=await db.from('whatsapp_connections').select('business_id').eq('waba_id',String(entry.id)).eq('phone_number_id',String(v.metadata?.phone_number_id)).eq('status','connected').maybeSingle();
    if(conn.error)throw conn.error;
    if(!conn.data)continue;
    const business_id=conn.data.business_id;
    for(const msg of v.messages||[]){
     if(!/^[1-9][0-9]{6,14}$/.test(msg.from)||!msg.id)continue;
     const name=v.contacts?.find((c:{wa_id:string})=>c.wa_id===msg.from)?.profile?.name||msg.from;
     const contact=await db.from('crm_contacts').upsert({business_id,phone:msg.from,name},{onConflict:'business_id,phone',ignoreDuplicates:true});
     if(contact.error)throw contact.error;
     const c=await db.from('crm_contacts').select('id').eq('business_id',business_id).eq('phone',msg.from).single();
     if(c.error)throw c.error;
     const saved=await db.from('crm_messages').upsert({business_id,contact_id:c.data.id,provider_id:msg.id,direction:'incoming',status:'received',body:msg.text?.body||'['+msg.type+']',created_at:new Date(Number(msg.timestamp)*1000).toISOString()},{onConflict:'provider_id',ignoreDuplicates:true});
     if(saved.error)throw saved.error;
    }
    const predecessors:Record<string,string[]>={sent:['submitting','unconfirmed','accepted'],delivered:['submitting','unconfirmed','accepted','sent'],read:['submitting','unconfirmed','accepted','sent','delivered'],failed:['submitting','unconfirmed','accepted','sent']};
    for(const receipt of v.statuses||[]){
     const allowed=predecessors[receipt.status];if(!allowed||!receipt.id)continue;
     let query=db.from('crm_messages').update({status:receipt.status,provider_id:receipt.id}).eq('business_id',business_id).eq('direction','outgoing').in('status',allowed);
     query=/^[a-f0-9-]{36}$/i.test(receipt.biz_opaque_callback_data||'')?query.eq('id',receipt.biz_opaque_callback_data):query.eq('provider_id',receipt.id);
     const result=await query;if(result.error)throw result.error;
    }
   }
   if(change.field==='account_update'&&['PARTNER_REMOVED','ACCOUNT_DELETED','ACCOUNT_DISABLED'].includes(change.value?.event)) {
    const {error}=await admin().from('whatsapp_connections').update({status:'disconnected'}).eq('waba_id',String(entry.id));if(error)throw error;
   }
  }
  return NextResponse.json({received:true});
 }catch{return new Response('Unable to process webhook',{status:500});}
}

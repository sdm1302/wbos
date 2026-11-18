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
   if(change.field==='account_update'&&['PARTNER_REMOVED','ACCOUNT_DELETED','ACCOUNT_DISABLED'].includes(change.value?.event)) {
    const {error}=await admin().from('whatsapp_connections').update({status:'disconnected'}).eq('waba_id',String(entry.id));if(error)throw error;
   }
  }
  return NextResponse.json({received:true});
 }catch{return new Response('Unable to process webhook',{status:500});}
}

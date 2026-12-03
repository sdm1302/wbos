import { NextRequest,NextResponse } from 'next/server';
import { metaConfigured,appUrl } from '@/lib/config';
import { requireAccount } from '@/lib/access';
import { admin } from '@/lib/supabase/server';
import { encrypt } from '@/lib/security';
import { graph,graphBase,type Phone } from '@/lib/meta';
export async function POST(req:NextRequest) {
 if(req.headers.get('origin')!==appUrl())return NextResponse.json({error:'Untrusted request.'},{status:403});
 const account=await requireAccount();
 if(!['owner','admin'].includes(account.role))return NextResponse.json({error:'Business owner access is required.'},{status:403});
 if(!metaConfigured())return NextResponse.json({error:'Complete the Meta and server configuration first.'},{status:503});
 if(Number(req.headers.get('content-length'))>20000)return NextResponse.json({error:'Request is too large.'},{status:413});
 let input;try{input=await req.json();}catch{return NextResponse.json({error:'Invalid request.'},{status:400});}
 const {code,wabaId,phoneId,nonce,pin}=input||{};
 if(typeof phoneId!=='string'||typeof wabaId!=='string'||typeof pin!=='string'||typeof code!=='string'||code.length>10000||!code||typeof nonce!=='string'||req.cookies.get('wbos-meta-state')?.value!==`${account.user.id}:${nonce}`||!/^\d{5,30}$/.test(wabaId)||!/^\d{5,30}$/.test(phoneId)||!/^\d{6}$/.test(pin))return NextResponse.json({error:'The connection request is incomplete or expired. Please start again.'},{status:400});
 const response=(data:object,status=200)=>{const r=NextResponse.json(data,{status});r.cookies.set('wbos-meta-state','',{path:'/api/whatsapp',maxAge:0});return r;};
 let hint='Meta authorisation expired. Reopen Meta and grant WhatsApp management and messaging access.';
 try {
  const exchange=new URL(`${graphBase()}/oauth/access_token`);exchange.searchParams.set('client_id',process.env.NEXT_PUBLIC_META_APP_ID!);exchange.searchParams.set('client_secret',process.env.META_APP_SECRET!);exchange.searchParams.set('code',code);
  const exchangeResult=await fetch(exchange,{cache:'no-store',signal:AbortSignal.timeout(15000)});const tokenData=await exchangeResult.json();
  if(!exchangeResult.ok||typeof tokenData.access_token!=='string')throw new Error('exchange');
  const token=tokenData.access_token as string;
  const debugURL=new URL(`${graphBase()}/debug_token`);debugURL.searchParams.set('input_token',token);
  const debugRes=await fetch(debugURL,{headers:{Authorization:`Bearer ${process.env.NEXT_PUBLIC_META_APP_ID}|${process.env.META_APP_SECRET}`},cache:'no-store',signal:AbortSignal.timeout(15000)});
  const {data:debug}=await debugRes.json();
  if(!debugRes.ok||!debug?.is_valid||debug.app_id!==process.env.NEXT_PUBLIC_META_APP_ID||!debug.scopes?.includes('whatsapp_business_management')||!debug.scopes?.includes('whatsapp_business_messaging'))throw new Error('token');
  // A client-supplied asset ID is never sufficient: prove it belongs to this token's WABA.
  hint='Check that the verified number belongs to the business you selected in Meta.';
  let phone:Phone|undefined, after='';
  for(let page=0; page<100; page++){
    const result=await graph<{data:Phone[];paging?:{next?:string;cursors?:{after?:string}}}>(wabaId+'/phone_numbers?fields=id,display_phone_number,verified_name,code_verification_status&limit=100'+after,token);
    phone=result.data.find(p=>p.id===phoneId);
    if(phone||!result.paging?.next||!result.paging.cursors?.after)break;
    after='&after='+encodeURIComponent(result.paging.cursors.after);
  }
  if(!phone||phone.code_verification_status!=='VERIFIED')throw new Error('asset');
  hint='This number or business could not be assigned here. Ask your WBOS administrator to check the workspace and any existing connection.';
  const db=admin();
  const prior=await db.from('whatsapp_connections').select('business_id,phone_number_id,waba_id').or('business_id.eq.'+account.businessId+',phone_number_id.eq.'+phoneId+',waba_id.eq.'+wabaId);
  if(prior.error||prior.data.some(c=>c.business_id!==account.businessId||c.phone_number_id!==phoneId||c.waba_id!==wabaId))throw new Error('assignment');
  const storedToken=encrypt(token,process.env.TOKEN_ENCRYPTION_KEY!);
  const storedPin=encrypt(pin,process.env.TOKEN_ENCRYPTION_KEY!);
  hint='Check number eligibility in WhatsApp Manager. Existing Business app numbers need a separate connection.';
  const before=await graph<Phone & {is_on_biz_app?:boolean;platform_type?:string}>(phoneId+'?fields=id,status,is_on_biz_app,platform_type',token);
  if(before.id!==phoneId||before.is_on_biz_app)throw new Error('unsupported');
  hint='WBOS could not subscribe to WhatsApp updates. Ask your administrator to check the Meta app permissions and webhook setup.';
  const subscription=await graph<{success:boolean}>(wabaId+'/subscribed_apps',token,'POST');
  if(!subscription.success)throw new Error('subscribe');
  if(before.status!=='CONNECTED'||before.platform_type!=='CLOUD_API'){
    hint='Meta could not register this number. Check verification and the two-step PIN in WhatsApp Manager before retrying.';
    const registered=await graph<{success:boolean}>(phoneId+'/register',token,'POST',{messaging_product:'whatsapp',pin});
    if(!registered.success)throw new Error('register');
  }
  hint='The number is still pending confirmation. Check its status in WhatsApp Manager and retry once it is connected.';
  const checked=await graph<Phone>(phoneId+'?fields=id,status,code_verification_status',token);
  if(checked.id!==phoneId||checked.status!=='CONNECTED'||checked.code_verification_status!=='VERIFIED')throw new Error('pending');
  hint='Meta confirmed the number, but WBOS could not save it. Check connection status before retrying with the same business and PIN.';
  const {error}=await admin().rpc('save_whatsapp_connection',{p_business_id:account.businessId,p_waba_id:wabaId,p_phone_id:phoneId,p_display_phone:phone.display_phone_number,p_verified_name:phone.verified_name||'',p_token:storedToken,p_pin:storedPin,p_expires_at:debug.expires_at?new Date(debug.expires_at*1000).toISOString():null});
  if(error)throw new Error('storage');
  return response({ok:true,number:phone.display_phone_number});
 } catch {
  return response({error:hint},400);
 }
}

'use client';
import { useEffect,useRef,useState } from 'react';
import Link from 'next/link';
import { ArrowRight,LoaderCircle,Info,CheckCircle2 } from 'lucide-react';
import { Brand,WhatsApp } from './marks';
import { trustedMetaOrigin } from '@/lib/security-origin';
type FBResponse={authResponse?:{code?:string}};
declare global {interface Window {FB?:{init:(args:object)=>void;login:(cb:(response:FBResponse)=>void,args:object)=>void};fbAsyncInit?:()=>void;}}
export function ConnectForm({configured,preview=false}:{configured:boolean;preview?:boolean}) {
 const [busy,setBusy]=useState(false),[ready,setReady]=useState(false),[error,setError]=useState(''),[pin,setPin]=useState('');
 const [numberType,setNumberType]=useState<'new'|'existing'|null>(null);
 const [reviewSetup,setReviewSetup]=useState(false);
 const [currentApp,setCurrentApp]=useState('');
 const [connected,setConnected]=useState(false);
 const session=useRef<{nonce:string;code?:string;wabaId?:string;phoneId?:string;sent?:boolean;pin:string}|null>(null);
 const timeout=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>{
  if(!configured)return;
  let active=true;
  const init=()=>{window.FB?.init({appId:process.env.NEXT_PUBLIC_META_APP_ID,xfbml:false,autoLogAppEvents:false,version:process.env.NEXT_PUBLIC_META_GRAPH_VERSION||'v27.0'});if(active)setReady(true);};
  if(window.FB)init();else{window.fbAsyncInit=init;if(!document.getElementById('meta-sdk')){const script=document.createElement('script');script.id='meta-sdk';script.src='https://connect.facebook.net/en_US/sdk.js';script.async=true;script.onerror=()=>{if(active)setError('The Meta window could not load. Check your connection or content blocker, then reload.');};document.body.append(script);}}
  async function complete(){const s=session.current;if(!s?.code||!s.wabaId||!s.phoneId||s.sent)return;s.sent=true;
   try {const res=await fetch('/api/whatsapp/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(s)});const data=await res.json();if(!res.ok)throw new Error(data.error||'Connection could not be confirmed.');setConnected(true);setPin('');session.current=null;}
   catch(e){setError(e instanceof Error?e.message:'Please try connecting again.');session.current=null;}
   finally{setBusy(false);clearTimeout(timeout.current);}
  }
  const listener=(event:MessageEvent)=>{
   if(!trustedMetaOrigin(event.origin)||!session.current)return;
   let data;try{data=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
   if(data?.type!=='WA_EMBEDDED_SIGNUP')return;
   if(data.event==='FINISH'){session.current.wabaId=data.data?.waba_id;session.current.phoneId=data.data?.phone_number_id;void complete();}
   else if(['CANCEL','ERROR'].includes(data.event)){setError('Your number is still unverified. Select Connect WhatsApp Business to reopen Meta and verify the number.');session.current=null;setBusy(false);clearTimeout(timeout.current);}
   else if(data.event?.startsWith('FINISH')){setError('This first release supports a new Cloud API number. Existing Business App connections need a separate setup.');session.current=null;setBusy(false);clearTimeout(timeout.current);}
  };
  window.addEventListener('message',listener);
  // FB and message events can arrive in either order.
  const timer=setInterval(()=>void complete(),300);
  return()=>{active=false;window.removeEventListener('message',listener);clearInterval(timer);clearTimeout(timeout.current);};
 },[configured]);
 async function start(){
  setError('');if(preview){setError('This is a screen preview. Sign in with a configured WBOS account to connect your real number.');return;}
  if(!configured){setError('WhatsApp connection is unavailable for this workspace. Contact your workspace administrator for help.');return;}
  if(!ready||!window.FB){setError('Meta is still loading. Please try again in a moment.');return;}
  if(!/^\d{6}$/.test(pin)){setError('Choose a 6-digit two-step verification PIN for your new WhatsApp number.');return;}
  setBusy(true);
  try {const res=await fetch('/api/whatsapp/start',{method:'POST'});const data=await res.json();if(!res.ok)throw new Error(data.error||'Please sign in again.');
   session.current={nonce:data.nonce,pin};
   timeout.current=setTimeout(()=>{session.current=null;setBusy(false);setError('The connection attempt expired. Please start again.');},300000);
   window.FB.login(response=>{if(session.current&&response.authResponse?.code)session.current.code=response.authResponse.code;else{session.current=null;clearTimeout(timeout.current);setBusy(false);setError('Your number is still unverified. Select Connect WhatsApp Business to reopen Meta and finish verification.');}},{config_id:process.env.NEXT_PUBLIC_META_CONFIG_ID,response_type:'code',override_default_response_type:true,extras:{setup:{}}});
  }catch(e){setBusy(false);setError(e instanceof Error?e.message:'Unable to start WhatsApp connection.');}
 }
 if(preview&&!reviewSetup)return (
  <section className="connect-card">
   <Brand/>
   <h2 style={{marginTop:24}}>Get started with WhatsApp</h2>
   <p className="connect-description" style={{fontSize:16,color:'var(--ink)'}}>Try a customer conversation or see how to connect your business number.</p>
   <Link className="primary-button" style={{fontSize:16}} href="/demo/workspace.html?story&side=phone#Inbox">Try a practice conversation <ArrowRight size={18}/></Link>
   <p style={{fontSize:14,margin:'12px 0 24px'}}>Ask a question as Mira, then switch to the business inbox to reply. Everything stays in this demo.</p>
   <button className="google-button" style={{fontSize:16}} onClick={()=>setReviewSetup(true)}>Review number setup <ArrowRight size={18}/></button>
   <div className="connection-help"><details><summary style={{fontSize:14}}>How does WBOS connect?</summary>
    <p style={{fontSize:14,color:'var(--ink)'}}>In live setup, you authorise access through Meta. WBOS checks your business number and receives messages and delivery updates automatically. Your team can use the inbox without entering API keys or writing code.</p>
   </details></div>
  </section>
 );
 return <section className="connect-card"><div className="connect-emblem"><Brand/><span>↔</span><div className="wa-badge"><WhatsApp/></div></div>{preview&&<button className="text-link" style={{marginBottom:18,fontSize:14}} onClick={()=>setReviewSetup(false)}>← Back to setup options</button>}<h2>Connect your number</h2><p className="connect-description">Connect WhatsApp Business to finish setting up WBOS. Your business keeps ownership of its number.</p>
 {preview&&<div className="pending-note"><Info size={15}/><span>Screen preview only. No account or WhatsApp connection has been created.</span></div>}
 {connected?<><div className="ready-check" role="status"><CheckCircle2/><div><strong>You’re connected.</strong><span>WhatsApp was verified and saved securely.</span></div></div><Link href="/workspace" className="primary-button">Finish setup <ArrowRight size={17}/></Link></>:<>
 <fieldset className="number-choice" disabled={busy}><legend>Which number do you want to connect?</legend>
 <label><input type="radio" name="numberType" checked={numberType==='new'} onChange={()=>{setNumberType('new');setError('');}}/> A new business number</label>
 <label><input type="radio" name="numberType" checked={numberType==='existing'} onChange={()=>{setNumberType('existing');setPin('');setError('');}}/> A number already on WhatsApp</label></fieldset>
 {numberType==='existing'&&<div style={{marginBlock:20}}>
  <label htmlFor="existing-app" style={{fontSize:15,fontWeight:700}}>Where do you use this number today?</label>
  <select id="existing-app" value={currentApp} onChange={e=>setCurrentApp(e.target.value)} style={{display:'block',width:'100%',marginTop:8,padding:12,fontSize:16,border:'1px solid #819583',borderRadius:8}}>
   <option value="">Choose an option</option>
   <option value="business">WhatsApp Business app</option>
   <option value="personal">Personal WhatsApp</option>
   <option value="provider">Another business platform</option>
   <option value="unsure">I’m unsure</option>
  </select>
  {currentApp&&<div role="status" style={{marginTop:14,fontSize:15,lineHeight:1.6}}>
   <strong>Keep your current account active.</strong>
   <p>{currentApp==='business'?'Eligible businesses can keep using the mobile app through Meta’s Coexistence option. WBOS support for this connection is still in development.':
       currentApp==='personal'?'WBOS cannot connect a personal WhatsApp account directly. You can choose a separate business number above.':
       currentApp==='provider'?'Ask your current provider who manages your WhatsApp Business Account. Transfers to WBOS are still in development.':
       'Check the app name on your phone or ask the person who manages your business messaging account.'}</p>
   <Link className="text-link" style={{fontSize:14,marginTop:12}} href="/demo/workspace.html?story&side=phone#Inbox">Try the sample inbox <ArrowRight size={16}/></Link>
  </div>}
 </div>}
 {numberType==='new'&&<><ol className="connection-steps"><li><span>1</span><div><strong>Continue securely with Meta</strong><p>Use the Facebook account that manages your business.</p></div></li><li><span>2</span><div><strong>Choose your business and number</strong><p>You’ll need an eligible number and access to its verification code.</p></div></li><li><span>3</span><div><strong>Confirm. Connect. You’re home.</strong><p>We verify the connection before opening your workspace.</p></div></li></ol>
 {configured&&<div className="field"><label htmlFor="pin">Choose a new WhatsApp two-step PIN</label><input id="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" autoComplete="new-password" maxLength={6} value={pin} onChange={e=>setPin(e.target.value.replace(/\D/g,''))} placeholder="6 digits" aria-describedby="pin-help"/><p id="pin-help" className="input-hint">Keep this PIN safe. This is a new PIN you choose, not an SMS code.</p></div>}
 {error&&<div role="alert" className="alert"><Info size={16}/><span>{error}</span></div>}
 {preview?<Link className="primary-button" href="/login">Go to sign in <ArrowRight size={17}/></Link>:<button className="primary-button" disabled={busy} onClick={start}>{busy?<LoaderCircle size={18} className="spin"/>:<WhatsApp className="size-4"/>}{busy?'Confirming your connection…':'Connect WhatsApp Business'}<ArrowRight size={17}/></button>}
 <p className="legal-note">Required to continue · You’ll complete setup in Meta’s secure window.</p></>}</>}
 <div className="connection-help"><details><summary>What should I have ready?</summary><p>Your Meta business account with admin access, your business details, and a new eligible phone number that can receive a verification code. Meta may ask for further verification.</p></details><details><summary>Can I keep my existing WhatsApp number?</summary><p>Existing numbers may need migration or an eligible coexistence setup. This first release connects new Cloud API numbers. Do not delete your existing WhatsApp account to try this flow.</p></details><details><summary>Why is this step required?</summary><p>WBOS is a WhatsApp Business workspace. We need to confirm your business connection before giving you access. If you close this page, you can sign in and resume later.</p></details></div>
 </section>;
}

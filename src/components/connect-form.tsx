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
 const [step,setStep]=useState(1);
 const [verifiedNumber,setVerifiedNumber]=useState('');
 const [checking,setChecking]=useState(false);
 const [prepared,setPrepared]=useState<{nonce:string;expires:number}|null>(null);
 useEffect(()=>{if(preview&&step===4)sessionStorage.setItem('wbos-number-reviewed','yes')},[step,preview]);
 const title=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{if(step>1||reviewSetup)title.current?.focus();},[step,reviewSetup]);
 const session=useRef<{nonce:string;code?:string;wabaId?:string;phoneId?:string;sent?:boolean;pin:string}|null>(null);
 const timeout=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>{
  if(!configured)return;
  let active=true;
  const init=()=>{window.FB?.init({appId:process.env.NEXT_PUBLIC_META_APP_ID,xfbml:false,autoLogAppEvents:false,version:process.env.NEXT_PUBLIC_META_GRAPH_VERSION||'v27.0'});if(active)setReady(true);};
  if(window.FB)init();else{window.fbAsyncInit=init;if(!document.getElementById('meta-sdk')){const script=document.createElement('script');script.id='meta-sdk';script.src='https://connect.facebook.net/en_US/sdk.js';script.async=true;script.onerror=()=>{if(active)setError('The Meta window could not load. Check your connection or content blocker, then reload.');};document.body.append(script);}}
  async function complete(){const s=session.current;if(!s?.code||!s.wabaId||!s.phoneId||s.sent)return;s.sent=true;clearTimeout(timeout.current);setChecking(true);
   try {const res=await fetch('/api/whatsapp/complete',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(s),signal:AbortSignal.timeout(105000)});const data=await res.json().catch(()=>null);if(!res.ok||data?.ok!==true)throw new Error(data?.error||'We could not confirm the result. Check your connection status below.');setVerifiedNumber(data.number);setStep(4);setPin('');session.current=null;}
   catch(e){setError(e instanceof Error?e.message:'Please try connecting again.');session.current=null;}
   finally{setChecking(false);setBusy(false);clearTimeout(timeout.current);}
  }
  const listener=(event:MessageEvent)=>{
   if(!trustedMetaOrigin(event.origin)||!session.current||session.current.sent)return;
   let data;try{data=typeof event.data==='string'?JSON.parse(event.data):event.data;}catch{return;}
   if(data?.type!=='WA_EMBEDDED_SIGNUP')return;
   if(data.event==='FINISH'){session.current.wabaId=data.data?.waba_id;session.current.phoneId=data.data?.phone_number_id;void complete();}
   else if(['CANCEL','ERROR'].includes(data.event)){setError('Your number is still unverified. Choose Try again to reopen Meta.');session.current=null;setBusy(false);clearTimeout(timeout.current);}
   else if(data.event?.startsWith('FINISH')){setError('This first release supports a new Cloud API number. Existing Business App connections need a separate setup.');session.current=null;setBusy(false);clearTimeout(timeout.current);}
  };
  window.addEventListener('message',listener);
  // FB and message events can arrive in either order.
  const timer=setInterval(()=>void complete(),300);
  return()=>{active=false;window.removeEventListener('message',listener);clearInterval(timer);clearTimeout(timeout.current);};
 },[configured]);
 async function prepare(){
  setError('');
  if(preview){setStep(3);return}
  if(!configured){setError('Ask your WBOS administrator to enable WhatsApp setup for this workspace.');return}
  if(!/^\d{6}$/.test(pin)){setError('Enter six digits for your WhatsApp two-step PIN.');return}
  if(!ready||!window.FB){setError('Meta is still loading. Wait a moment or reload the page.');return}
  setBusy(true);
  try{
   const res=await fetch('/api/whatsapp/start',{method:'POST',signal:AbortSignal.timeout(20000)});
   const data=await res.json().catch(()=>null);
   if(!res.ok||!data?.nonce)throw new Error(data?.error||'Sign in again to continue.');
   setPrepared({nonce:data.nonce,expires:Date.now()+240000});
   setStep(3);
  } catch(e){setError(e instanceof Error?e.message:'Check your connection, then retry.')}
  finally{setBusy(false)}
 }
 function openMeta(){
  if(preview){setStep(4);return}
  if(!prepared||Date.now()>=prepared.expires||!window.FB){setStep(2);setError('Setup expired. Continue again to start a fresh session.');return}
  const current={nonce:prepared.nonce,pin};
  session.current=current;
  setPrepared(null);
  setBusy(true);setError('');
  const stop=(message:string)=>{
   if(session.current!==current||session.current.sent)return;
   clearTimeout(timeout.current);session.current=null;setBusy(false);setError(message);
  };
  timeout.current=setTimeout(()=>stop('Meta setup timed out. Check your connection status or try again.'),300000);
  try{
   window.FB.login(response=>{
    if(session.current!==current||session.current.sent)return;
    if(response.authResponse?.code)session.current.code=response.authResponse.code;
    else stop('Meta closed before setup finished. You can try again.');
   },{config_id:process.env.NEXT_PUBLIC_META_CONFIG_ID,response_type:'code',override_default_response_type:true,extras:{setup:{}}});
  }catch{stop('Allow pop-ups for WBOS, then try again.')}
 }
 if(preview&&!reviewSetup)return (
  <section className="connect-card">
   <Brand/>
   <h2 style={{marginTop:24}}>Get started with WhatsApp</h2>
   <p className="connect-description" style={{fontSize:16,color:'var(--ink)'}}>Start with your number, review what Meta needs, then try a sample conversation.</p>
   <button className="primary-button" style={{fontSize:16}} onClick={()=>setReviewSetup(true)}>Review number setup <ArrowRight size={18}/></button>
   <div className="connection-help"><details><summary style={{fontSize:14}}>How does WBOS connect?</summary>
    <p style={{fontSize:14,color:'var(--ink)'}}>In live setup, you authorise access through Meta. WBOS checks your business number and receives messages and delivery updates automatically. Your team can use the inbox without entering API keys or writing code.</p>
   </details></div>
  </section>
 );
 const existingReview=preview&&numberType==='existing';
 const progress=existingReview&&step===4?2:step;
 const total=existingReview?2:4;
 const titles=['Choose your number','Get ready to connect','Continue with Meta',preview?'Preview complete':'Number verified'];
 function back(){setError('');setPrepared(null);if(step===1)setReviewSetup(false);else setStep(step-1)}
 return <section className="connect-card wb-setup">
  <div className="connect-emblem"><Brand/><span>↔</span><div className="wa-badge"><WhatsApp/></div></div>
  <p className="setup-progress">{preview?'Preview · ':''}Step {progress} of {total}</p>
  <progress aria-label="WhatsApp setup progress" value={progress} max={total}/>
  <h2 tabIndex={-1} ref={title}>{titles[step-1]}</h2>
  {error&&<div role="alert" className="alert"><Info size={18}/><span>{error}</span></div>}
  {step===1&&<>
   <fieldset className="number-choice"><legend>Is this number already on WhatsApp?</legend>
    <label><input type="radio" name="numberType" checked={numberType==='new'} onChange={()=>{setNumberType('new');setError('')}}/> No, it’s a new WhatsApp number</label>
    <label><input type="radio" name="numberType" checked={numberType==='existing'} onChange={()=>{setNumberType('existing');setError('');setPin('')}}/> Yes, I already use it</label>
   </fieldset>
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
   {preview&&<button className="primary-button" onClick={()=>setStep(4)}>Finish setup review <ArrowRight size={18}/></button>}
  </div>}
 </div>}

   {numberType==='new'&&<button className="primary-button" onClick={()=>setStep(2)}>Continue <ArrowRight size={18}/></button>}
  </>}
  {step===2&&<>
   <p>Have these ready before opening Meta.</p>
   <ul style={{listStyle:'disc',paddingLeft:22,fontSize:15,lineHeight:1.65}}>
    <li>A Facebook login with admin access to your business</li>
    <li>Your business details and the name customers will see</li>
    <li>Access to the number for a text or verification call</li>
   </ul>
   <details><summary>What if I don’t have a Meta business portfolio?</summary>
    <p>A portfolio holds your business accounts in Meta. Select your existing one if you have it. Meta may let you create one during setup. If someone else manages it, ask them for admin access.</p>
   </details>
   {preview?<p>In live setup, you’ll choose a six-digit PIN to protect the number. This preview skips that step.</p>:<div className="field">
    <label htmlFor="pin">Choose a six-digit WhatsApp PIN</label>
    <input id="pin" type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} value={pin} disabled={busy} aria-describedby="pin-note" onChange={e=>setPin(e.target.value.replace(/\D/g,''))}/>
    <p id="pin-note">Save this PIN for two-step verification. Enter the separate text or call code only in Meta’s window.</p>
   </div>}
   <button className="primary-button" disabled={busy} onClick={prepare}>{busy?'Checking setup…':'Continue'} <ArrowRight size={18}/></button>
  </>}
  {step===3&&<>
   <p>In Meta’s window, select your business portfolio and WhatsApp Business Account, verify the phone number, and approve access. You’ll return here automatically.</p>
   <details><summary>What access am I granting?</summary><p>WBOS requests permission to manage your WhatsApp business connection and send and receive messages on your behalf.</p></details>
   {preview&&<p>Preview mode skips Meta and shows the final screen.</p>}
   {busy?<div role="status"><LoaderCircle className="spin" size={20}/>{checking?'Checking your number with Meta…':'Complete setup in the Meta window.'}</div>:
    <button className="primary-button" onClick={error?()=>{setError('');setStep(2)}:openMeta}>{error?'Try again':preview?'View final step':'Open Meta'} <ArrowRight size={18}/></button>}
   {busy&&!checking&&<button className="text-link" onClick={()=>{clearTimeout(timeout.current);session.current=null;setBusy(false);setError('Close the previous Meta window and allow pop-ups for WBOS before trying again.')}}>Window didn’t open?</button>}
   {error&&!preview&&<a className="text-link" href="/connect-whatsapp">Check connection status</a>}
  </>}
  {step===4&&<>
   <div className="ready-check" role="status"><CheckCircle2/><strong>{preview?'No number was connected.':verifiedNumber+' is connected.'}</strong></div>
   {!existingReview&&<p>Before messaging customers, check billing and any business verification requests in WhatsApp Manager. Then test sending and receiving with your team. <a href="https://www.facebook.com/business/help/488291839463771" target="_blank" rel="noreferrer">Meta billing help</a></p>}
   {preview&&<p>Practise with Mira in the sample inbox. You can switch between the customer and business views.</p>}
   <Link className="primary-button" prefetch={false} href={preview?'/demo/workspace.html?story&side=phone#Inbox':'/workspace'}>{preview?'Try a practice conversation':'Open workspace'} <ArrowRight size={18}/></Link>
  </>}
  {!busy&&(preview||step>1)&&step<4&&<button className="text-link" onClick={back}>← Back</button>}
  {preview&&step===4&&<button className="text-link" onClick={()=>{setStep(1);setNumberType(null)}}>Review setup again</button>}
 </section>;
}

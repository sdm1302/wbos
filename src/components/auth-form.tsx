'use client';
import { useActionState, useState, useTransition } from 'react';
import Link from 'next/link';
import { ArrowRight, Eye, EyeOff, LockKeyhole, CheckCircle2, LoaderCircle, Info } from 'lucide-react';
import { authenticate, googleLogin, resetPassword, type FormState } from '@/app/actions';
import { GoogleMark, WhatsApp } from './marks';
export function AuthForm({mode,notice}:{mode:'login'|'signup'|'forgot'|'reset';notice?:string}) {
 const [state,action,pending]=useActionState(mode==='reset'?resetPassword:authenticate,{} as FormState);
 const [visible,setVisible]=useState(false); const [googleError,setGoogleError]=useState('');const [googlePending,startGoogle]=useTransition();
 const signup=mode==='signup', forgot=mode==='forgot', reset=mode==='reset';
 const heading=signup?'Make yourself at home.':forgot?'Let’s get you back in.':reset?'A fresh start.':'Welcome back.';
 const desc=signup?'Your next great customer conversation starts here.':forgot?'Enter your email and we’ll send you a reset link.':reset?'Choose a strong new password for your WBOS account.':'Your conversations are waiting. Let’s pick up where you left off.';
 return <section className="auth-card">
  <div className="section-kicker">{signup?'A NEW CHAPTER':forgot||reset?'ACCOUNT RECOVERY':'YOUR NEXT CONVERSATION STARTS HERE'}</div>
  <h2>{heading}</h2><p className="form-description">{desc}</p>
  {!forgot&&!reset&&<><button className="google-button" disabled={pending||googlePending} onClick={()=>startGoogle(async()=>{setGoogleError('');try {const result=await googleLogin();if(result?.error)setGoogleError(result.error);}catch(e){if(e instanceof Error&&e.message==='NEXT_REDIRECT')throw e;setGoogleError('Unable to reach Google sign-in. Please try again.');}})}>{googlePending?<LoaderCircle className="spin" size={18}/>:<GoogleMark/>}Continue with Google</button><div className="divider"><span/>or continue with email<span/></div></>}
  {(state.error||googleError||notice)&&<div className="alert" role="alert"><Info size={17}/><span>{state.error||googleError||notice}</span></div>}
  {state.success?<div className="success-message" role="status"><CheckCircle2/><h3>{state.localPickup?'Open your local test mail.':'Check your inbox.'}</h3><p>{state.success}</p>{!state.localPickup&&<p className="small-text">Check your spam folder too. Email delivery may take a few minutes.</p>}<Link className="text-link" href="/login">Back to sign in <ArrowRight size={14}/></Link></div>:<form action={action}>
   <input type="hidden" name="mode" value={mode}/>
   <fieldset disabled={pending||googlePending}>
    {signup&&<div className="field-row"><div className="field"><label htmlFor="name">Your name</label><input id="name" name="name" placeholder="Sudarshan Mishra" autoComplete="name" minLength={2} maxLength={100} required/></div><div className="field"><label htmlFor="business">Business name</label><input id="business" name="business" placeholder="Your business" autoComplete="organization" minLength={2} maxLength={120} required/></div></div>}
    {!reset&&<div className="field"><label htmlFor="email">Work email</label><input id="email" name="email" type="email" placeholder="you@company.com" autoComplete="email" maxLength={254} required/></div>}
    {!forgot&&<div className="field"><div className="label-row"><label htmlFor="password">{reset?'New password':'Password'}</label>{!signup&&!reset&&<Link href="/forgot-password">Forgot password?</Link>}</div><div className="password-field"><input id="password" name="password" type={visible?'text':'password'} placeholder={signup||reset?'Create a strong password':'Enter your password'} autoComplete={signup||reset?'new-password':'current-password'} minLength={signup||reset?12:1} maxLength={128} required aria-describedby={signup||reset?'password-help':undefined}/><button type="button" className="eye-button" aria-label={visible?'Hide password':'Show password'} aria-pressed={visible} onClick={()=>setVisible(!visible)}>{visible?<EyeOff size={18}/>:<Eye size={18}/>}</button></div>{(signup||reset)&&<p className="input-hint" id="password-help">At least 12 characters. A longer passphrase works well.</p>}</div>}
    {reset&&<div className="field"><label htmlFor="confirm">Confirm new password</label><input id="confirm" name="confirm" type={visible?'text':'password'} autoComplete="new-password" minLength={12} maxLength={128} required placeholder="Enter it once more"/></div>}
    <button className="primary-button" type="submit">{pending?<><LoaderCircle size={18} className="spin"/>Please wait…</>:<>{signup?'Create account':forgot?'Send reset link':reset?'Update password':'Sign in'}<ArrowRight size={18}/></>}</button>
   </fieldset>
  </form>}
  {!state.success&&<p className="switch-auth">{signup?<>Already part of WBOS? <Link href="/login">Sign in</Link></>:forgot||reset?<Link href="/login">← Back to sign in</Link>:<>New around here? <Link href="/signup">Create an account <ArrowRight size={13}/></Link></>}</p>}
  {!forgot&&!reset&&<div className="next-step-note"><div className="wa-badge"><WhatsApp/></div><div><strong>Your account is just the beginning.</strong><p>Next, connect WhatsApp Business to complete setup.</p></div><span>02</span></div>}
  {signup&&<p className="legal-note">Create an account for a business you’re authorised to manage. <Link href="/about-access">How your information is used</Link></p>}
  <div className="security-note"><LockKeyhole size={12}/> Your business belongs to you. Always.</div>
 </section>;
}

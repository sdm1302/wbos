import Link from 'next/link';
import { ArrowUpRight, Check, CheckCheck, ShieldCheck } from 'lucide-react';
import { Brand, WhatsApp } from './marks';
export function AuthShell({children,step=1}:{children:React.ReactNode;step?:number}) {
 return <div className="auth-layout">
  <aside className="story-panel">
   <Link href="/login" aria-label="WBOS home" className="brand-link"><Brand/></Link>
   <div className="story-content">
    <div className="eyebrow"><span className="status-dot"/> YOUR BUSINESS. BETTER CONNECTED.</div>
    <h1>Good business<br/>starts with a<br/><em>conversation.</em></h1>
    <p className="story-description">Bring your customers, your team, and your<br className="desktop-break"/> WhatsApp conversations together.</p>
    <div className="conversation-art" aria-label="Illustration of a customer conversation">
     <div className="orbit orbit-one"/><div className="orbit orbit-two"/>
     <div className="art-label">LESS DISTANCE. MORE CONNECTION.</div>
     <div className="chat-window">
      <div className="chat-header"><div className="shop-avatar">S<span/></div><div><strong>Studio & Co.</strong><span>Usually replies in a few minutes</span></div><WhatsApp/></div>
      <div className="chat-body"><div className="chat-date">A LITTLE CONVERSATION GOES A LONG WAY</div><div className="chat-bubble incoming">Hi! Is the olive collection<br/>back in stock?<small>10:24</small></div><div className="chat-bubble outgoing">It is! Let’s find your perfect fit.<small>10:25 <CheckCheck size={13}/></small></div><div className="typing"><i/><i/><i/></div></div>
     </div>
     <div className="connection-chip"><div><Check size={16}/></div><span>A connection worth keeping.<small>One conversation at a time.</small></span><ArrowUpRight size={18}/></div>
     <div className="art-spark">✳</div>
    </div>
   </div>
   <div className="story-footer"><span><WhatsApp/> Built around WhatsApp Business</span><span>Made for real connections ↗</span></div>
  </aside>
  <main className="form-panel">
   <header className="form-top"><Link href="/login" className="mobile-brand"><Brand/></Link><span className="top-caption">A little closer to your customers.</span><span className="secure-label"><ShieldCheck size={14}/> Secure access</span></header>
   <div className="form-content">
    <nav className="stepper" aria-label="Account setup progress"><span className={step===1?'active':'complete'}><i>{step>1?<Check size={11}/>: '01'}</i> Your account</span><b/><span className={step===2?'active':''}><i>02</i> Connect WhatsApp</span></nav>
    {children}
   </div>
   <footer className="form-footer"><span>© {new Date().getFullYear()} WBOS</span><Link href="/about-access">Privacy & access</Link></footer>
  </main>
 </div>;
}

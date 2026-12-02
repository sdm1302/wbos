import type { Metadata } from 'next';
import './globals.css';
export const metadata:Metadata = {title:{default:'WBOS — Your business, better connected',template:'%s · WBOS'},description:'A thoughtful home for your WhatsApp Business conversations. Sign in, connect your business, and get closer to your customers.',robots:{index:false,follow:false}};
export default function Layout({children}:{children:React.ReactNode}) {return <html lang="en"><head><link rel="stylesheet" href="/wbos-theme.css"/></head><body>{children}</body></html>}

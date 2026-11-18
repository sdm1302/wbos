import { AuthShell } from '@/components/auth-shell';import { ConnectForm } from '@/components/connect-form';import { authConfigured } from '@/lib/config';import { notFound } from 'next/navigation';
export default function Page(){if(process.env.NODE_ENV==='production'&&authConfigured())notFound();return <AuthShell step={2}><ConnectForm configured={false} preview/></AuthShell>}

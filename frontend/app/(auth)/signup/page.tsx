'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { trackEvent } from '@/lib/analytics';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { StatusPanel } from '@/components/ui/status-panel';

export default function SignupPage() {
  const router = useRouter();
  const supabase = createClientComponentClient();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSignup = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    trackEvent('signup_attempted');
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } },
    });

    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('rate limit') || message.includes('over_email_send_rate_limit')) {
        setError('Too many confirmation emails were requested. Wait a few minutes, then try again.');
      } else {
        setError(error.message);
      }
      trackEvent('signup_failed');
      setLoading(false);
      return;
    }

    // Profile row is created automatically by a database trigger (see database/rls_policies.sql).
    // Only sync the name here when we already have a session (RLS requires auth).
    if (data.user && data.session) {
      const { error: profileError } = await supabase.from('profiles').upsert({
        id: data.user.id,
        full_name: fullName,
        email,
        tos_accepted: false,
      });

      if (profileError) {
        setError(profileError.message);
        setLoading(false);
        return;
      }
    }

    if (!data.session) {
      setNotice('Check your email and confirm your account before logging in. After confirmation, sign in and continue to RentPilot.');
      trackEvent('signup_confirmation_required');
      setLoading(false);
      return;
    }

    trackEvent('signup_completed');
    router.push('/accept-terms');
    setLoading(false);
  };

  return (
    <div className="rp-app grid gap-6 lg:grid-cols-[0.92fr_1.08fr]">
      <Card className="space-y-6 p-6 sm:p-8">
        <div className="space-y-2">
          <h1 className="font-sora text-3xl font-semibold sm:text-4xl">Save future reviews</h1>
          <p className="text-sm leading-relaxed text-brand-muted">
            You can review a lease or listing without an account. Sign up to save future result snapshots.
          </p>
        </div>

        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); handleSignup(); }}>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="signup-name">Full name</label>
            <Input id="signup-name" autoComplete="name" value={fullName} onChange={(event) => setFullName(event.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="signup-email">Email</label>
            <Input id="signup-email" autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="signup-password">Password</label>
            <Input id="signup-password" autoComplete="new-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {error && <StatusPanel title="Sign up needs attention" tone="error">{error}</StatusPanel>}
          {notice && <StatusPanel title="Check your email" tone="success">{notice}</StatusPanel>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Creating account...' : 'Sign up'}
          </Button>
        </form>

        <p className="text-sm text-brand-muted">
          Already have an account?{' '}
          <Link href="/login" className="text-brand-green">
            Sign in
          </Link>
        </p>
      </Card>

      <div className="space-y-4">
        <Card className="p-6">
          <h2 className="text-lg font-semibold">What your account keeps</h2>
          <p className="mt-2 text-sm leading-relaxed text-brand-muted">Saved lease review snapshots and listing checks are available from the dashboard and history after you sign in on another device.</p>
        </Card>

        <Card className="p-5 text-sm text-brand-muted">
          <p className="font-medium text-brand-ink">Before you act</p>
          <p className="mt-2 leading-relaxed">
            RentPilot helps you assess renter decisions, but it does not become part of your lease, housing transaction, or roommate agreement. You still need to verify listings, landlords, and legal issues before acting.
          </p>
        </Card>
      </div>
    </div>
  );
}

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

export default function LoginPage() {
  const router = useRouter();
  const supabase = createClientComponentClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const canResend = error?.toLowerCase().includes('email not confirmed') && email;

  const handleLogin = async () => {
    setLoading(true);
    setError(null);
    setNotice(null);
    trackEvent('login_attempted');
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('email not confirmed')) {
        setError('Your email is not confirmed yet. Confirm it from your inbox, or resend the confirmation email below.');
      } else {
        setError(error.message);
      }
      trackEvent('login_failed');
    } else {
      trackEvent('login_completed');
      router.refresh();
      router.push('/dashboard');
    }
    setLoading(false);
  };

  const handleResendConfirmation = async () => {
    if (!email) {
      setError('Enter your email first so we know where to send the confirmation link.');
      return;
    }

    setResending(true);
    setError(null);
    setNotice(null);

    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
    });

    if (error) {
      const message = error.message.toLowerCase();
      if (message.includes('rate limit') || message.includes('over_email_send_rate_limit')) {
        setError('Email resend limit reached. Wait a few minutes before trying again.');
      } else {
        setError(error.message);
      }
    } else {
      setNotice('Confirmation email sent. Check your inbox and spam folder.');
      trackEvent('signup_confirmation_resent');
    }

    setResending(false);
  };

  return (
    <div className="rp-app grid gap-6 lg:grid-cols-[0.92fr_1.08fr]">
      <Card className="space-y-6 border-brand-line bg-brand-on-brand p-6 sm:p-8">
        <div className="space-y-2">
          <h1 className="font-sora text-3xl font-semibold sm:text-4xl">Sign in to your reviews</h1>
          <p className="text-sm leading-relaxed text-brand-muted">
            Sign in to reopen saved lease and listing results from your account.
          </p>
        </div>

        <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); handleLogin(); }}>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="login-email">Email</label>
            <Input id="login-email" autoComplete="email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </div>
          <div className="space-y-2">
            <label className="block text-sm font-medium" htmlFor="login-password">Password</label>
            <Input id="login-password" autoComplete="current-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} />
          </div>
          {error && <StatusPanel title="Sign in needs attention" tone="error">{error}</StatusPanel>}
          {notice && <StatusPanel title="Confirmation email sent" tone="success">{notice}</StatusPanel>}
          <Button type="submit" className="w-full" disabled={loading}>
            {loading ? 'Signing in...' : 'Sign in'}
          </Button>
          {canResend && (
            <Button
              className="w-full"
              variant="ghost"
              type="button"
              onClick={handleResendConfirmation}
              disabled={resending}
            >
              {resending ? 'Sending confirmation...' : 'Resend confirmation email'}
            </Button>
          )}
        </form>

        <p className="text-sm text-brand-muted">
          New here?{' '}
          <Link href="/signup" className="text-brand-green">
            Create an account
          </Link>
        </p>
      </Card>

      <div className="space-y-4">
        <Card className="p-6">
          <h2 className="text-lg font-semibold">Your saved work</h2>
          <p className="mt-2 text-sm leading-relaxed text-brand-muted">Reopen saved lease reviews and listing checks from your dashboard. You can use either review tool without signing in.</p>
        </Card>
        <Card className="p-5 text-sm text-brand-muted">
          <p className="font-medium text-brand-ink">Email confirmation</p>
          <p className="mt-2 leading-relaxed">
            Email confirmation helps protect your account and saved renter history.
          </p>
        </Card>
      </div>
    </div>
  );
}

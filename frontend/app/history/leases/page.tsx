'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { getLeaseHistory } from '@/lib/api';
import { SavedLeaseAnalysis } from '@/types';
import { Badge } from '@/components/ui/badge';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatHistoryDate, leaseScoreLabel, leaseScoreTone, truncateText } from '@/lib/history';
import { getRecentLeases, type RecentLeaseResult } from '@/lib/recent-results';
import { Clock } from 'lucide-react';
import { StatusPanel } from '@/components/ui/status-panel';
import { SkeletonCard } from '@/components/ui/skeleton';

export default function LeaseHistoryPage() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [backendItems, setBackendItems] = useState<SavedLeaseAnalysis[]>([]);
  const [localItems, setLocalItems] = useState<RecentLeaseResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const init = async () => {
      const supabase = createClientComponentClient();
      const { data: { session } } = await supabase.auth.getSession();

      if (session) {
        setIsLoggedIn(true);
        try {
          const res = await getLeaseHistory();
          if (active) setBackendItems(res.items || []);
        } catch (err) {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load lease history');
        }
      } else {
        setIsLoggedIn(false);
        if (active) setLocalItems(getRecentLeases());
      }
      if (active) setLoading(false);
    };
    init();
    return () => { active = false; };
  }, []);

  const items = isLoggedIn ? backendItems : localItems;

  return (
    <div className="rp-app space-y-6">
      <section className="rp-page-header">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-brand-muted">
              {isLoggedIn ? 'Saved analyses' : 'Recent on this device'}
            </p>
            <h1 className="font-sora text-4xl font-semibold">Lease history</h1>
            <p className="text-sm leading-relaxed text-brand-muted">
              {isLoggedIn
                ? 'Reopen saved lease scores, risk signals, and negotiation suggestions.'
                : 'Brief details from your last three lease reviews on this device.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/lease-analyzer" className={buttonClasses()}>Review a lease</Link>
            <Link href="/history/scams" className={buttonClasses('secondary', 'rp-action-secondary')}>Listing history</Link>
          </div>
        </div>
      </section>

      {/* Anonymous banner */}
      {isLoggedIn === false && (
        <div className="flex items-start gap-4 rounded-2xl border border-brand-green/20 bg-brand-green/5 p-5">
          <Clock size={18} className="mt-0.5 shrink-0 text-brand-muted" strokeWidth={1.75} />
          <div className="flex-1">
            <p className="font-semibold text-brand-ink">These results expire in 7 days</p>
            <p className="mt-1 text-sm text-brand-muted">
              Only brief details are kept on this device. Create an account to save future reviews across devices.
            </p>
            <Link href="/signup?next=/history/leases" className={buttonClasses('primary', 'mt-3')}>Create an account</Link>
          </div>
        </div>
      )}

      {loading && <div className="grid gap-4 lg:grid-cols-2" aria-label="Loading lease history"><SkeletonCard /><SkeletonCard /></div>}

      {error && (
        <StatusPanel title="Could not load lease history" tone="error">{error}</StatusPanel>
      )}

      {!loading && !error && items.length === 0 && (
        <StatusPanel title="No lease analyses yet" className="text-center">
          <p className="mx-auto max-w-md">
            {isLoggedIn
              ? 'Review a lease to see its saved result here.'
              : 'Review a lease to keep brief details here for seven days.'}
          </p>
        </StatusPanel>
      )}

      {/* Logged-in: backend items */}
      {isLoggedIn && !loading && backendItems.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {backendItems.map((item) => (
            <Link key={item.id} href={`/history/leases/${item.id}`}>
              <Card className="h-full space-y-4 transition-colors hover:border-brand-muted">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-brand-muted">
                      {formatHistoryDate(item.created_at)}
                    </p>
                    <h2 className="mt-2 text-lg font-semibold text-brand-ink">{item.file_name}</h2>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-semibold tabular-nums text-brand-ink">
                      {item.result.tenant_friendly_score}/10
                    </div>
                    <Badge tone={leaseScoreTone(item.result.tenant_friendly_score, item.result)}>
                      {leaseScoreLabel(item.result.tenant_friendly_score, item.result)}
                    </Badge>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-brand-muted">
                  {truncateText(item.result.summary, 180)}
                </p>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="red">
                    {item.result.red_flags.filter((f) => f.risk_level === 'high').length} high risk
                  </Badge>
                  <Badge>{item.result.red_flags.length} total flag{item.result.red_flags.length === 1 ? '' : 's'}</Badge>
                  <Badge>{item.result.negotiation_tips.length} tip{item.result.negotiation_tips.length === 1 ? '' : 's'}</Badge>
                </div>
                <p className="text-sm font-medium text-brand-green">Open full analysis →</p>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Anonymous: localStorage items */}
      {isLoggedIn === false && !loading && localItems.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {localItems.map((item) => {
            return (
              <Card key={item.id} className="h-full space-y-4 border-brand-line">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-brand-muted">
                      {new Date(item.saved_at).toLocaleDateString()}
                    </p>
                    <h2 className="mt-2 text-lg font-semibold text-brand-ink">{item.file_name}</h2>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-semibold tabular-nums text-brand-ink">{item.score}/10</div>
                    <Badge tone="neutral">Coverage not saved</Badge>
                  </div>
                </div>
                <p className="text-sm leading-relaxed text-brand-muted">{truncateText(item.summary, 180)}</p>
                <div className="flex flex-wrap gap-2">
                  <Badge>{item.flag_count} flag{item.flag_count === 1 ? '' : 's'}</Badge>
                </div>
                <p className="text-xs text-brand-muted">
                  Sign in to save future analysis snapshots across devices.
                </p>
              </Card>
            );
          })}
        </div>
      )}
    </div>
  );
}

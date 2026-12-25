'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { getScamHistory } from '@/lib/api';
import { SavedScamCheck } from '@/types';
import { Badge } from '@/components/ui/badge';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatHistoryDate, formatVerdictLabel, truncateText, verdictTone } from '@/lib/history';
import { getRecentScams, type RecentScamResult } from '@/lib/recent-results';
import { Clock } from 'lucide-react';
import { StatusPanel } from '@/components/ui/status-panel';
import { SkeletonCard } from '@/components/ui/skeleton';

export default function ScamHistoryPage() {
  const [isLoggedIn, setIsLoggedIn] = useState<boolean | null>(null);
  const [backendItems, setBackendItems] = useState<SavedScamCheck[]>([]);
  const [localItems, setLocalItems] = useState<RecentScamResult[]>([]);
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
          const res = await getScamHistory();
          if (active) setBackendItems(res.items || []);
        } catch (err) {
          if (active) setError(err instanceof Error ? err.message : 'Failed to load scam history');
        }
      } else {
        setIsLoggedIn(false);
        if (active) setLocalItems(getRecentScams());
      }
      if (active) setLoading(false);
    };
    init();
    return () => { active = false; };
  }, []);

  return (
    <div className="rp-app space-y-6">
      <section className="rp-page-header">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl space-y-3">
            <p className="text-sm font-medium text-brand-muted">
              {isLoggedIn ? 'Saved checks' : 'Recent on this device'}
            </p>
            <h1 className="font-sora text-4xl font-semibold">Listing history</h1>
            <p className="text-sm leading-relaxed text-brand-muted">
              {isLoggedIn
                ? 'Reopen saved risk signals and review the listing text you submitted.'
                : 'Brief details from your last three listing checks on this device.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link href="/scam-checker" className={buttonClasses()}>Check a listing</Link>
            <Link href="/history/leases" className={buttonClasses('secondary', 'rp-action-secondary')}>Lease history</Link>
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
              Only brief details are kept on this device. Create an account to save future checks across devices.
            </p>
            <Link href="/signup?next=/history/scams" className={buttonClasses('primary', 'mt-3')}>Create an account</Link>
          </div>
        </div>
      )}

      {loading && <div className="grid gap-4 lg:grid-cols-2" aria-label="Loading listing history"><SkeletonCard /><SkeletonCard /></div>}

      {error && (
        <StatusPanel title="Could not load listing history" tone="error">{error}</StatusPanel>
      )}

      {!loading && !error && (isLoggedIn ? backendItems : localItems).length === 0 && (
        <StatusPanel title="No listing checks yet" className="text-center">
          <p className="mx-auto max-w-md">
            {isLoggedIn
              ? 'Check a listing to see its saved result here.'
              : 'Check a listing to keep brief details here for seven days.'}
          </p>
        </StatusPanel>
      )}

      {/* Logged-in: backend items */}
      {isLoggedIn && !loading && backendItems.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {backendItems.map((item) => (
            <Link key={item.id} href={`/history/scams/${item.id}`}>
              <Card className="h-full space-y-4 transition-colors hover:border-brand-muted">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-xs text-brand-muted">
                      {formatHistoryDate(item.created_at)}
                    </p>
                    <h2 className="mt-2 text-lg font-semibold text-brand-ink">
                      {truncateText(item.listing_input, 90) || 'Listing check'}
                    </h2>
                  </div>
                  <div className="text-right">
                    <div className="text-3xl font-semibold tabular-nums text-brand-ink">{item.result.scam_score}<span className="text-sm font-normal text-brand-muted"> / 100</span></div>
                    <Badge tone={verdictTone(item.result.verdict)}>
                      {formatVerdictLabel(item.result.verdict)}
                    </Badge>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Badge tone="red">{item.result.red_flags.length} red flag{item.result.red_flags.length === 1 ? '' : 's'}</Badge>
                  <Badge tone="amber">{item.result.hidden_fees.length} hidden fee{item.result.hidden_fees.length === 1 ? '' : 's'}</Badge>
                  <Badge>{item.result.tips.length} safety tip{item.result.tips.length === 1 ? '' : 's'}</Badge>
                </div>
                <p className="text-sm leading-relaxed text-brand-muted">
                  {truncateText(item.result.red_flags.map((f) => f.flag).join(' • '), 160) ||
                    'Open the full result to review the detailed scam signals.'}
                </p>
                <p className="text-sm font-medium text-brand-green">Open full listing check →</p>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {/* Anonymous: localStorage items */}
      {isLoggedIn === false && !loading && localItems.length > 0 && (
        <div className="grid gap-4 lg:grid-cols-2">
          {localItems.map((item) => (
            <Card key={item.id} className="h-full space-y-4 border-brand-line">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs text-brand-muted">
                    {new Date(item.saved_at).toLocaleDateString()}
                  </p>
                  <h2 className="mt-2 text-lg font-semibold text-brand-ink">
                    {truncateText(item.snippet, 90) || 'Listing check'}
                  </h2>
                </div>
                <div className="text-right">
                  <div className="text-3xl font-semibold tabular-nums text-brand-ink">{item.scam_score}<span className="text-sm font-normal text-brand-muted"> / 100</span></div>
                  <Badge tone={verdictTone(item.verdict)}>{formatVerdictLabel(item.verdict)}</Badge>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <Badge tone="red">{item.flag_count} red flag{item.flag_count === 1 ? '' : 's'}</Badge>
              </div>
              <p className="text-xs text-brand-muted">
                This device keeps only a brief snapshot. Create an account to save future full results.
              </p>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

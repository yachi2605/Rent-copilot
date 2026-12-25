'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { getLeaseHistory, getScamHistory } from '@/lib/api';
import { SavedLeaseAnalysis, SavedScamCheck } from '@/types';
import { trackEvent } from '@/lib/analytics';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  formatHistoryDate,
  formatVerdictLabel,
  leaseScoreLabel,
  leaseScoreTone,
  truncateText,
  verdictTone,
} from '@/lib/history';
import { SkeletonActivityRow } from '@/components/ui/skeleton';
import { StatusPanel } from '@/components/ui/status-panel';

const QUICK_ACTIONS = [
  { href: '/lease-analyzer', label: 'Review a lease', tone: 'primary' as const },
  { href: '/scam-checker', label: 'Check a listing', tone: 'secondary' as const },
];

export default function DashboardPage() {
  const [supabase] = useState(() => createClientComponentClient());
  const [recentLeases, setRecentLeases] = useState<SavedLeaseAnalysis[]>([]);
  const [recentScams, setRecentScams] = useState<SavedScamCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [activityError, setActivityError] = useState<string | null>(null);

  useEffect(() => {
    const load = async () => {
      try {
        const { data } = await supabase.auth.getUser();
        if (!data.user) {
          setLoading(false);
          return;
        }
        const [leasesResult, scamsResult] = await Promise.allSettled([
          getLeaseHistory(3),
          getScamHistory(3),
        ]);

        if (leasesResult.status === 'fulfilled') {
          setRecentLeases(leasesResult.value.items || []);
        }

        if (scamsResult.status === 'fulfilled') {
          setRecentScams(scamsResult.value.items || []);
        }

        if (leasesResult.status === 'rejected' || scamsResult.status === 'rejected') {
          const parts: string[] = [];
          if (leasesResult.status === 'rejected') {
            parts.push(
              leasesResult.reason instanceof Error
                ? leasesResult.reason.message
                : 'Failed to load lease activity',
            );
          }
          if (scamsResult.status === 'rejected') {
            parts.push(
              scamsResult.reason instanceof Error
                ? scamsResult.reason.message
                : 'Failed to load scam activity',
            );
          }
          setActivityError(parts.join(' • '));
        }
      } catch (err) {
        setActivityError(err instanceof Error ? err.message : 'Failed to load recent activity');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [supabase]);

  return (
    <div className="rp-app space-y-10 sm:space-y-12">
      <section>
        <Card className="space-y-5 p-6 sm:p-8">
          <div className="space-y-2">
            <h1 className="font-sora text-3xl font-semibold sm:text-4xl">Your rental reviews</h1>
            <p className="max-w-2xl text-sm leading-relaxed text-brand-muted sm:text-base">
              Review a lease, check a rental listing, or revisit your saved results.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            {QUICK_ACTIONS.map((action) => (
              <Link
                key={action.href}
                href={action.href}
                onClick={() => trackEvent('dashboard_quick_action_clicked', { target: action.href })}
                className={buttonClasses(action.tone, action.tone === 'secondary' ? 'rp-action-secondary w-full sm:w-auto' : 'w-full sm:w-auto')}
              >
                {action.label}
              </Link>
            ))}
          </div>
        </Card>

      </section>

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-semibold">Recent activity</h2>
            <p className="text-sm text-brand-muted">Pick up where you left off across saved analyses and checks.</p>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Link href="/history/leases" onClick={() => trackEvent('dashboard_history_clicked', { type: 'lease' })} className={buttonClasses('secondary', 'rp-action-secondary w-full sm:w-auto')}>Lease history</Link>
            <Link href="/history/scams" onClick={() => trackEvent('dashboard_history_clicked', { type: 'scam' })} className={buttonClasses('secondary', 'rp-action-secondary w-full sm:w-auto')}>Listing history</Link>
          </div>
        </div>

        {activityError && (
          <StatusPanel title="Recent activity is partially unavailable" tone="warning">{activityError}</StatusPanel>
        )}

        <div className="grid gap-4 xl:grid-cols-2">
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold">Saved lease reviews</h3>
              <Link href="/history/leases" className="text-sm font-medium text-brand-green">
                View all →
              </Link>
            </div>

            {loading && recentLeases.length === 0 && (
              <div className="space-y-3">
                <SkeletonActivityRow />
                <SkeletonActivityRow />
              </div>
            )}

            {!loading && !activityError && recentLeases.length === 0 && (
              <StatusPanel title="No saved lease analyses yet">
                <p>
                  Review a lease to see saved results here.
                </p>
              </StatusPanel>
            )}

            <div className="space-y-3">
              {recentLeases.map((item) => (
                <Link
                  key={item.id}
                  href={`/history/leases/${item.id}`}
                  className="block rounded-xl border border-brand-line bg-brand-on-brand p-4 transition-colors hover:border-brand-muted"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-brand-muted">
                        {formatHistoryDate(item.created_at)}
                      </p>
                      <h4 className="mt-2 font-semibold text-brand-ink">{item.file_name}</h4>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-semibold tabular-nums text-brand-ink">
                        {item.result.tenant_friendly_score}/10
                      </p>
                      <Badge tone={leaseScoreTone(item.result.tenant_friendly_score, item.result)}>
                        {leaseScoreLabel(item.result.tenant_friendly_score, item.result)}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-brand-muted">
                    {truncateText(item.result.summary, 140)}
                  </p>
                </Link>
              ))}
            </div>
          </Card>

          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-4">
              <h3 className="text-lg font-semibold">Saved listing checks</h3>
              <Link href="/history/scams" className="text-sm font-medium text-brand-green">
                View all →
              </Link>
            </div>

            {loading && recentScams.length === 0 && (
              <div className="space-y-3">
                <SkeletonActivityRow />
                <SkeletonActivityRow />
              </div>
            )}

            {!loading && !activityError && recentScams.length === 0 && (
              <StatusPanel title="No listing checks saved yet">
                <p>
                  Check a listing to see saved results here.
                </p>
              </StatusPanel>
            )}

            <div className="space-y-3">
              {recentScams.map((item) => (
                <Link
                  key={item.id}
                  href={`/history/scams/${item.id}`}
                  className="block rounded-xl border border-brand-line bg-brand-on-brand p-4 transition-colors hover:border-brand-muted"
                >
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-xs text-brand-muted">
                        {formatHistoryDate(item.created_at)}
                      </p>
                      <h4 className="mt-2 font-semibold text-brand-ink">
                        {truncateText(item.listing_input, 72) || 'Listing check'}
                      </h4>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-semibold tabular-nums text-brand-ink">
                        {item.result.scam_score}<span className="text-xs font-normal text-brand-muted"> / 100</span>
                      </p>
                      <Badge tone={verdictTone(item.result.verdict)}>
                        {formatVerdictLabel(item.result.verdict)}
                      </Badge>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-brand-muted">
                    {item.result.red_flags.length} red flags · {item.result.hidden_fees.length} hidden fee
                    {item.result.hidden_fees.length === 1 ? '' : 's'}
                  </p>
                </Link>
              ))}
            </div>
          </Card>
        </div>
      </section>

    </div>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getLeaseHistoryDetail } from '@/lib/api';
import LeaseResultCard from '@/components/LeaseResultCard';
import { SavedLeaseAnalysis } from '@/types';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatHistoryDate } from '@/lib/history';
import { StatusPanel } from '@/components/ui/status-panel';
import { SkeletonCard } from '@/components/ui/skeleton';

export default function LeaseHistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const analysisId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [item, setItem] = useState<SavedLeaseAnalysis | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!analysisId) {
      setError('Missing lease analysis id.');
      setLoading(false);
      return;
    }

    let active = true;

    const load = async () => {
      try {
        const response = await getLeaseHistoryDetail(analysisId);
        if (active) {
          setItem(response);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load lease analysis');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    };

    load();
    return () => {
      active = false;
    };
  }, [analysisId]);

  return (
    <div className="rp-app space-y-6">
      <div className="rp-page-header flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Link href="/history/leases" className="text-sm font-medium text-brand-green">
            ← Back to lease history
          </Link>
          <h1 className="font-sora text-3xl font-semibold">
            {item?.file_name || 'Saved lease review'}
          </h1>
          {item && (
            <p className="text-sm text-brand-muted">Saved {formatHistoryDate(item.created_at)}</p>
          )}
        </div>
        <Link href="/lease-analyzer" className={buttonClasses()}>Review another lease</Link>
      </div>

      {loading && <div aria-label="Loading saved lease analysis"><SkeletonCard /></div>}

      {error && (
        <StatusPanel title="Could not load this saved lease analysis" tone="error">{error}</StatusPanel>
      )}

      {item && (
        <>
          <Card className="flex flex-col gap-3 border-brand-line bg-brand-on-brand lg:flex-row lg:items-center lg:justify-between">
            <div>
              <p className="text-sm font-medium text-brand-ink">
                Saved result
              </p>
              <p className="mt-2 text-sm leading-relaxed text-brand-muted">
                This saved snapshot includes the score, risks, and negotiation points. New reviews do not save the lease text;
                upload the PDF again for document Q&A.
              </p>
            </div>
          </Card>

          <LeaseResultCard result={item.result} />
        </>
      )}
    </div>
  );
}

'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { getScamHistoryDetail } from '@/lib/api';
import ScamScoreCard from '@/components/ScamScoreCard';
import { SavedScamCheck } from '@/types';
import { buttonClasses } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { formatHistoryDate } from '@/lib/history';
import { StatusPanel } from '@/components/ui/status-panel';
import { SkeletonCard } from '@/components/ui/skeleton';

export default function ScamHistoryDetailPage() {
  const params = useParams<{ id: string }>();
  const checkId = Array.isArray(params.id) ? params.id[0] : params.id;
  const [item, setItem] = useState<SavedScamCheck | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!checkId) {
      setError('Missing scam check id.');
      setLoading(false);
      return;
    }

    let active = true;

    const load = async () => {
      try {
        const response = await getScamHistoryDetail(checkId);
        if (active) {
          setItem(response);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Failed to load scam check');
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
  }, [checkId]);

  return (
    <div className="rp-app space-y-6">
      <div className="rp-page-header flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <Link href="/history/scams" className="text-sm font-medium text-brand-green">
            ← Back to listing history
          </Link>
          <h1 className="font-sora text-3xl font-semibold">Saved listing check</h1>
          {item && (
            <p className="text-sm text-brand-muted">Saved {formatHistoryDate(item.created_at)}</p>
          )}
        </div>
        <Link href="/scam-checker" className={buttonClasses()}>Check another listing</Link>
      </div>

      {loading && <div aria-label="Loading saved listing check"><SkeletonCard /></div>}

      {error && (
        <StatusPanel title="Could not load this saved listing check" tone="error">{error}</StatusPanel>
      )}

      {item && (
        <>
          <Card className="space-y-3 border-brand-line bg-brand-on-brand">
            <p className="text-sm font-medium text-brand-ink">
              Submitted listing text · not verified
            </p>
            <p className="text-sm leading-relaxed text-brand-muted">{item.listing_input}</p>
          </Card>

          <ScamScoreCard result={item.result} />
        </>
      )}
    </div>
  );
}

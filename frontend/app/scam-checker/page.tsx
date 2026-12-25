'use client';

import { useState } from 'react';
import { checkScam } from '@/lib/api';
import { ScamCheckResult } from '@/types';
import { trackEvent } from '@/lib/analytics';
import SafetyNotice from '@/components/SafetyNotice';
import ScamScoreCard from '@/components/ScamScoreCard';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2 } from 'lucide-react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { saveRecentScam } from '@/lib/recent-results';
import SaveResultsPrompt from '@/components/SaveResultsPrompt';
import { StatusPanel } from '@/components/ui/status-panel';

const EXAMPLE_CHIPS = [
  { label: 'Craigslist ad', text: 'Spacious 2BR near downtown, $750/mo all utilities included. Owner traveling abroad. Send $1,500 deposit via Zelle to hold unit. No showings until deposit received.' },
  { label: 'Facebook Marketplace', text: 'Cozy studio apartment available immediately. $650/mo. Landlord moving overseas for work. Contact via WhatsApp only. No credit check required. First come first served.' },
  { label: 'Listing to review', text: 'Modern 1BR apartment in Lincoln Park. $1,450/mo + utilities. Managed by XYZ Properties. Schedule a showing at our office. Background check and 1-month deposit required.' },
];

export default function ScamCheckerPage() {
  const [listingText, setListingText] = useState('');
  const [result, setResult] = useState<ScamCheckResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);

  const handleCheck = async () => {
    if (!listingText.trim()) return;
    setLoading(true);
    setResult(null);
    setError(null);

    const supabase = createClientComponentClient();
    const { data: { session } } = await supabase.auth.getSession();
    setIsAnonymous(!session);

    try {
      trackEvent('scam_check_started', { input_chars: listingText.trim().length });
      const response = await checkScam(listingText);
      setResult(response);
      saveRecentScam(listingText, response as unknown as Record<string, unknown>);
      trackEvent('scam_check_completed', {
        score: response.scam_score,
        verdict: response.verdict,
        red_flag_count: response.red_flags?.length || 0,
        authenticated: !!session,
      });
    } catch (err) {
      trackEvent('scam_check_failed');
      setError(err instanceof Error ? err.message : 'Scam check failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="rp-app space-y-8">
      {/* Page header */}
      <div className="rp-page-header">
          <h1>Check a listing</h1>
          <p className="mt-1 text-sm leading-relaxed text-brand-muted">
            Paste listing text to review potential risk signals and fees. This check does not verify the property or the person posting it.
          </p>
      </div>

      {/* Input section */}
      <div className="rp-section space-y-5">
        {/* Example chips */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-brand-muted">Try an example</p>
          <div className="flex flex-wrap gap-2">
            {EXAMPLE_CHIPS.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => {
                  setListingText(chip.text);
                  setResult(null);
                  trackEvent('scam_example_chip_clicked', { label: chip.label });
                }}
                className="min-h-9 rounded-lg border border-brand-line bg-brand-on-brand px-3 py-2 text-xs font-medium text-brand-muted transition-colors hover:border-brand-green hover:text-brand-ink"
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Textarea */}
        <label htmlFor="listing-text" className="block text-sm font-semibold">Rental listing text</label>
        <Textarea
          id="listing-text"
          value={listingText}
          onChange={(e) => setListingText(e.target.value)}
          placeholder="Paste the listing description, messages, or terms here"
          className="min-h-[200px] resize-none"
        />

        {/* Footer row */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-brand-muted">
            {listingText.trim().length > 0 ? `${listingText.trim().length} characters` : 'Paste text above to get started'}
          </p>
          <div className="flex w-full items-center gap-3 sm:w-auto">
            {listingText.trim().length > 0 && (
              <button
                type="button"
                onClick={() => { setListingText(''); setResult(null); }}
                className="shrink-0 text-sm text-brand-muted transition-colors hover:text-brand-ink"
              >
                Clear
              </button>
            )}
            <Button
              onClick={handleCheck}
              disabled={loading || !listingText.trim()}
              className="min-w-0 flex-1 sm:flex-none"
            >
              {loading ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  Analyzing…
                </>
              ) : (
                'Check listing'
              )}
            </Button>
          </div>
        </div>
      </div>

      {loading && <StatusPanel title="Checking listing text">Reviewing the text you supplied for possible risk signals…</StatusPanel>}
      {error && <StatusPanel title="Listing check could not finish" tone="error">{error}</StatusPanel>}

      {result && (
        <>
          <ScamScoreCard result={result} />
          {isAnonymous && <SaveResultsPrompt context="this scam check" />}
          {/* Safety notice after results — contextual, not preachy */}
          <SafetyNotice title="Before you respond to this listing">
            Never wire money, send a deposit, or move the conversation off-platform before you verify the place,
            the landlord, and the lease terms. If someone pressures you to act fast, treat that as part of the scam signal.
          </SafetyNotice>
        </>
      )}
    </div>
  );
}

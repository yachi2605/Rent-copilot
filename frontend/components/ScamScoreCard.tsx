import { ScamCheckResult } from '@/types';
import { Card } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';

interface ScamScoreCardProps {
  result: ScamCheckResult;
}

const verdictTone: Record<string, 'neutral' | 'amber' | 'red'> = {
  likely_legit: 'neutral',
  possibly_legit: 'neutral',
  suspicious: 'amber',
  likely_scam: 'red',
};

export default function ScamScoreCard({ result }: ScamScoreCardProps) {
  const tone = verdictTone[result.verdict];
  return (
    <Card className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-brand-line pb-5">
        <div>
          <p className="text-sm font-medium text-brand-muted">AI assessment</p>
          <h2 className="mt-2 text-2xl font-semibold">Listing risk signals</h2>
          <p className="rp-provenance mt-2">This score describes patterns in the text you supplied. RentPilot has not verified the listing, landlord, or property.</p>
        </div>
        <Badge tone={tone}>{result.verdict.replaceAll('_', ' ')}</Badge>
      </div>
      <div className="flex flex-wrap items-center gap-6">
        <div className="rounded-xl border border-brand-line bg-brand-paper px-6 py-4">
          <p className="text-sm font-medium text-brand-muted">AI risk score</p>
          <p className="mt-1 text-4xl font-semibold tabular-nums text-brand-ink">{result.scam_score}<span className="text-base font-normal text-brand-muted"> / 100</span></p>
        </div>
        <div className="space-y-1 text-sm text-brand-muted">
          <p>{result.red_flags.length} potential red flag{result.red_flags.length === 1 ? '' : 's'}</p>
          <p>{result.hidden_fees.length} fee{result.hidden_fees.length === 1 ? '' : 's'} mentioned</p>
        </div>
      </div>
      <div>
        <h3 className="mb-3 text-lg font-semibold">Potential red flags</h3>
        {result.red_flags.length ? <ul className="space-y-3 text-sm">{result.red_flags.map((flag, index) => <li key={index} className="rounded-lg border border-brand-line p-4"><strong>{flag.flag}</strong><p className="mt-1 text-brand-muted">{flag.explanation}</p></li>)}</ul> : <p className="text-sm text-brand-muted">No red flags were identified in the supplied text. Verify the listing independently.</p>}
      </div>
      <div>
        <h3 className="mb-2 text-lg font-semibold">Possible fees</h3>
        <ul className="list-disc space-y-2 pl-5 text-sm text-brand-muted">
          {result.hidden_fees.map((fee, index) => (
            <li key={index}>
              {fee.fee_type} — {fee.estimated_amount}
            </li>
          ))}
        </ul>
        {!result.hidden_fees.length && <p className="text-sm text-brand-muted">No possible fees were identified in the supplied text. Ask for a complete fee schedule.</p>}
      </div>
      <div>
        <h3 className="mb-2 text-lg font-semibold">Suggested next steps</h3>
        <ul className="list-disc space-y-2 pl-5 text-sm text-brand-muted">
          {result.tips.map((tip, index) => (
            <li key={index}>{tip}</li>
          ))}
        </ul>
      </div>
    </Card>
  );
}

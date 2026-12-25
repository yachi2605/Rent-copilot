'use client';

import { useEffect, useRef, useState } from 'react';
import { LeaseAnalysisResult, LeaseRedFlag } from '@/types';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { negotiateClause } from '@/lib/api';
import { Mail, ClipboardCopy, Check, RefreshCw, X } from 'lucide-react';

interface LeaseResultCardProps {
  result: LeaseAnalysisResult;
}

function NegotiateModal({
  flag,
  onClose,
}: {
  flag: LeaseRedFlag;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [email, setEmail] = useState<{ subject: string; body: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const controls = Array.from(dialogRef.current.querySelectorAll<HTMLElement>('button:not([disabled])'));
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      previousFocus?.focus();
    };
  }, [onClose]);

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await negotiateClause(flag.clause, flag.text, flag.explanation);
      setEmail(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate email');
    } finally {
      setLoading(false);
    }
  };

  const copy = () => {
    if (!email) return;
    navigator.clipboard.writeText(`Subject: ${email.subject}\n\n${email.body}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div ref={dialogRef} className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-xl border border-brand-line bg-brand-on-brand p-6" role="dialog" aria-modal="true" aria-labelledby="negotiate-title">
        <div className="flex items-start justify-between">
          <div>
            <h3 id="negotiate-title" className="font-semibold">Negotiate: {flag.clause}</h3>
            <p className="text-sm text-brand-muted">Draft an email to review before sending</p>
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="Close negotiation draft" className="rounded-lg p-2 text-brand-muted hover:text-brand-ink transition"><X size={16} /></button>
        </div>

        {!email && (
          <>
            <div className="rounded-xl border border-brand-line bg-brand-paper p-4 text-sm text-brand-muted">
              <p className="font-medium text-brand-ink">{flag.clause}</p>
              <p className="mt-1 text-xs text-brand-muted">&ldquo;{flag.text}&rdquo;</p>
              <p className="mt-2">{flag.explanation}</p>
            </div>
            {error && <p role="alert" className="text-sm text-brand-red">{error}</p>}
            <Button onClick={generate} disabled={loading} className="inline-flex w-full items-center gap-2">
              {loading ? <><RefreshCw size={14} className="animate-spin" /> Drafting email…</> : <><Mail size={14} /> Draft negotiation email</>}
            </Button>
          </>
        )}

        {email && (
          <div className="space-y-3">
            <div className="rounded-xl border border-brand-line bg-brand-paper p-4 text-sm">
              <p className="mb-1 text-sm font-medium text-brand-muted">Subject</p>
              <p className="text-brand-ink">{email.subject}</p>
            </div>
            <div className="rounded-xl border border-brand-line bg-brand-paper p-4 text-sm">
              <p className="mb-2 text-sm font-medium text-brand-muted">Body</p>
              <pre className="whitespace-pre-wrap font-sans leading-relaxed text-brand-ink">{email.body}</pre>
            </div>
            <div className="flex gap-2">
              <Button onClick={copy} className="inline-flex flex-1 items-center justify-center gap-2">
                {copied ? <><Check size={14} /> Copied!</> : <><ClipboardCopy size={14} /> Copy to clipboard</>}
              </Button>
              <Button variant="secondary" onClick={() => setEmail(null)} className="inline-flex items-center gap-2">
                <RefreshCw size={14} /> Regenerate
              </Button>
            </div>
            <p className="text-center text-xs text-brand-muted">
              Fill in [Your Name] and [Landlord Name] before sending
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default function LeaseResultCard({ result }: LeaseResultCardProps) {
  const [negotiatingFlag, setNegotiatingFlag] = useState<LeaseRedFlag | null>(null);

  const score = result.tenant_friendly_score;
  const hasCoverage = typeof result.total_pages === 'number' && Array.isArray(result.processed_pages);
  const reviewedPages = result.processed_pages ?? [];
  const incomplete = hasCoverage && reviewedPages.length < (result.total_pages ?? 0);
  const scoreTone = !hasCoverage ? 'neutral' : incomplete ? 'amber' : score >= 7 ? 'green' : score >= 4 ? 'amber' : 'red';
  const scoreLabel = !hasCoverage ? 'Coverage unknown' : incomplete ? 'Partial review' : score >= 7 ? 'Tenant-friendly' : score >= 4 ? 'Mixed' : 'Landlord-heavy';

  return (
    <>
      {negotiatingFlag && (
        <NegotiateModal flag={negotiatingFlag} onClose={() => setNegotiatingFlag(null)} />
      )}

      <Card className="space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-5 border-b border-brand-line pb-5">
          <div>
            <p className="text-sm font-medium text-brand-muted">AI assessment</p>
            <h2 className="mt-2 text-2xl font-semibold">Lease review</h2>
            <p className="rp-provenance mt-2">Risk signals and suggestions are generated from the pages processed. Check the original lease and seek qualified advice for legal questions.</p>
          </div>
          <div className="shrink-0">
            <div className="text-3xl font-semibold text-brand-ink tabular-nums">
              {score}/10
            </div>
            <Badge tone={scoreTone}>{scoreLabel}</Badge>
            <p className="mt-2 text-xs text-brand-muted">{hasCoverage ? 'Reviewed pages only' : 'Page coverage not recorded'}</p>
          </div>
        </div>

        <div className="rp-coverage" role="status">
          <h3 className="font-semibold">Document coverage</h3>
          <p className="mt-1 text-sm">{hasCoverage ? `Reviewed page${reviewedPages.length === 1 ? '' : 's'} ${reviewedPages.join(', ') || 'none'} of ${result.total_pages}.` : 'Page coverage was not recorded for this saved result.'}</p>
          <p className="mt-1 text-sm text-brand-muted">{incomplete ? 'This is a partial assessment. Unreviewed pages may contain important terms.' : hasCoverage ? 'The score reflects the lowest-scoring reviewed section. Confirm the pages and terms in your PDF.' : 'Confirm the full document yourself before relying on this assessment.'}</p>
        </div>

        <div>
          <h3 className="mb-2 text-lg font-semibold">Summary</h3>
          <p className="text-sm leading-relaxed text-brand-muted">{result.summary}</p>
        </div>

        {/* Red Flags */}
        <div>
          <h3 className="mb-3 text-lg font-semibold">
            Potential red flags
            <span className="ml-2 text-sm font-normal text-brand-muted">
              {result.red_flags.filter(f => f.risk_level === 'high').length} high risk
            </span>
          </h3>
          <div className="space-y-3">
            {result.red_flags.map((flag, i) => (
              <div key={i} className="rounded-xl border border-brand-line bg-brand-paper p-4">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={flag.risk_level === 'high' ? 'red' : flag.risk_level === 'medium' ? 'amber' : 'green'}>
                      {flag.risk_level}
                    </Badge>
                    <span className="font-semibold">{flag.clause}</span>
                  </div>
                  <button
                    onClick={() => setNegotiatingFlag(flag)}
                    className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg border border-brand-line px-3 py-1 text-xs font-medium text-brand-ink hover:bg-brand-on-brand transition"
                  >
                    <Mail size={12} strokeWidth={2} /> Negotiate
                  </button>
                </div>
                <p className="text-xs text-brand-muted">AI-selected excerpt</p>
                <blockquote className="mt-1 border-l-2 border-brand-line pl-3 text-sm text-brand-muted">&ldquo;{flag.text}&rdquo;</blockquote>
                <p className="mt-2 text-sm text-brand-ink">{flag.explanation}</p>
              </div>
            ))}
          </div>
          {!result.red_flags.length && <p className="text-sm text-brand-muted">No red flags were identified in the reviewed pages. Check the original document.</p>}
        </div>

        {/* Negotiation Tips */}
        <div>
          <h3 className="mb-2 text-lg font-semibold">Before you sign</h3>
          <ul className="space-y-2 text-sm text-brand-muted">
            {result.negotiation_tips.map((tip, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-0.5 shrink-0 text-brand-green">→</span>
                <span>{tip}</span>
              </li>
            ))}
          </ul>
          {!result.negotiation_tips.length && <p className="text-sm text-brand-muted">No suggestions were generated for the reviewed pages.</p>}
        </div>
      </Card>
    </>
  );
}

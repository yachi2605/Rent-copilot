'use client';

import { useEffect, useRef, useState } from 'react';
import LeaseUploader from '@/components/LeaseUploader';
import LeaseResultCard from '@/components/LeaseResultCard';
import {
  analyzeLease,
  getProactiveQA,
  askLeaseQuestionText,
  getMoveOutChecklist,
} from '@/lib/api';
import { LeaseAnalysisResult, ProactiveQAItem, MoveOutItem } from '@/types';
import { trackEvent } from '@/lib/analytics';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { MessageSquare, ClipboardList, Search } from 'lucide-react';
import { createClientComponentClient } from '@supabase/auth-helpers-nextjs';
import { saveRecentLease } from '@/lib/recent-results';
import SaveResultsPrompt from '@/components/SaveResultsPrompt';
import { StatusPanel } from '@/components/ui/status-panel';

interface QAMessage {
  role: 'user' | 'bot';
  content: string;
}

const TIMING_ORDER = ['Before move-in', 'During tenancy', 'Day of move-out', 'After move-out'];

export default function LeaseAnalyzerPage() {
  const [result, setResult] = useState<LeaseAnalysisResult | null>(null);
  const [leaseText, setLeaseText] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [currentFileName, setCurrentFileName] = useState<string>('');

  // Proactive Q&A
  const [proactiveItems, setProactiveItems] = useState<ProactiveQAItem[]>([]);
  const [proactiveLoading, setProactiveLoading] = useState(false);
  const [openProactive, setOpenProactive] = useState<number | null>(null);

  // Manual Q&A chat
  const [messages, setMessages] = useState<QAMessage[]>([]);
  const [question, setQuestion] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaError, setQaError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Move-out checklist
  const [checklist, setChecklist] = useState<MoveOutItem[]>([]);
  const [checklistLoading, setChecklistLoading] = useState(false);
  const [checklistError, setChecklistError] = useState<string | null>(null);
  const [checklistDone, setChecklistDone] = useState<Set<number>>(new Set());

  // Active tab
  const [tab, setTab] = useState<'qa' | 'checklist'>('qa');

  const handleUpload = async (file: File) => {
    setLoading(true);
    setResult(null);
    setLeaseText('');
    setMessages([]);
    setProactiveItems([]);
    setChecklist([]);
    setError(null);
    setCurrentFileName(file.name);

    // Detect auth state to decide whether to show the save prompt
    const supabase = createClientComponentClient();
    const { data: { session } } = await supabase.auth.getSession();
    setIsAnonymous(!session);

    try {
      trackEvent('lease_analysis_started', { file_type: file.type || 'application/pdf' });
      const response = await analyzeLease(file);
      setResult(response);
      const text = response.extracted_text || '';
      setLeaseText(text);
      trackEvent('lease_analysis_completed', {
        red_flag_count: response.red_flags?.length || 0,
        score: response.tenant_friendly_score,
        authenticated: !!session,
      });

      // Store only brief result metadata; keep lease text in this page's memory for Q&A.
      saveRecentLease(file.name, response as unknown as Record<string, unknown>);

      // Auto-trigger proactive Q&A immediately after analysis
      if (text) {
        setProactiveLoading(true);
        try {
          const qa = await getProactiveQA(text);
          setProactiveItems(qa.items || []);
          setOpenProactive(0); // open first one by default
        } catch {
          // non-fatal — user can still ask manually
        } finally {
          setProactiveLoading(false);
        }
      }
    } catch (err) {
      trackEvent('lease_analysis_failed');
      setError(err instanceof Error ? err.message : 'Lease analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handleAsk = async () => {
    if (!question.trim() || !leaseText) return;
    const q = question.trim();
    setQuestion('');
    setQaError(null);
    setMessages((prev) => [...prev, { role: 'user', content: q }]);
    setQaLoading(true);
    try {
      trackEvent('lease_question_submitted');
      const res = await askLeaseQuestionText(leaseText, q);
      setMessages((prev) => [...prev, { role: 'bot', content: res.answer }]);
      trackEvent('lease_question_answered');
      setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      trackEvent('lease_question_failed');
      setQaError(err instanceof Error ? err.message : 'Failed to get answer');
    } finally {
      setQaLoading(false);
    }
  };

  const handleChecklist = async () => {
    if (!leaseText || checklistLoading) return;
    setChecklistLoading(true);
    setChecklistError(null);
    try {
      trackEvent('moveout_checklist_requested');
      const res = await getMoveOutChecklist(leaseText);
      setChecklist(res.items || []);
      trackEvent('moveout_checklist_completed', { item_count: res.items?.length || 0 });
    } catch (err) {
      trackEvent('moveout_checklist_failed');
      setChecklistError(err instanceof Error ? err.message : 'Failed to generate checklist');
    } finally {
      setChecklistLoading(false);
    }
  };

  const toggleChecked = (i: number) => {
    setChecklistDone((prev) => {
      const next = new Set(prev);
      next.has(i) ? next.delete(i) : next.add(i);
      return next;
    });
  };

  // Group checklist by timing
  const grouped = TIMING_ORDER.reduce<Record<string, (MoveOutItem & { idx: number })[]>>(
    (acc, timing) => {
      acc[timing] = checklist
        .map((item, idx) => ({ ...item, idx }))
        .filter((item) => item.timing === timing);
      return acc;
    },
    {},
  );

  return (
    <div className="rp-app space-y-6">
      <div className="rp-page-header">
        <h1>Review a lease</h1>
        <p>
          Upload a text-based lease PDF to review its pages, potential red flags, key questions, and negotiation options.
        </p>
      </div>

      <LeaseUploader onFileSelected={handleUpload} isLoading={loading} />
      {loading && <StatusPanel title="Reviewing your lease" role="status">Checking the readable pages and preparing the assessment…</StatusPanel>}
      {error && <StatusPanel title="Lease review could not finish" tone="error">{error}</StatusPanel>}

      {result && (
        <>
          <LeaseResultCard result={result} />

          {/* Save prompt for anonymous users */}
          {isAnonymous && (
            <SaveResultsPrompt context={`your ${currentFileName || 'lease'} analysis`} />
          )}

          {/* ── Proactive Q&A ── */}
          <section className="rp-section space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <Search size={16} className="text-brand-green" strokeWidth={2} />
              <h2 className="font-semibold">Questions suggested by the review</h2>
              {proactiveLoading && (
                <span className="text-sm text-brand-muted">Analyzing…</span>
              )}
            </div>

            {!proactiveLoading && proactiveItems.length === 0 && (
              <StatusPanel title="No suggested questions">You can still ask a question about the reviewed lease.</StatusPanel>
            )}

            <div className="space-y-2">
              {proactiveItems.map((item, i) => (
                <div key={i} className="rounded-xl border border-brand-line bg-brand-on-brand overflow-hidden">
                  <button
                    className="flex w-full items-start justify-between gap-4 px-4 py-3 text-left"
                    onClick={() => setOpenProactive(openProactive === i ? null : i)}
                    aria-expanded={openProactive === i}
                  >
                    <span className="text-sm font-medium">{item.question}</span>
                    <span className="shrink-0 text-brand-muted">{openProactive === i ? '▲' : '▼'}</span>
                  </button>
                  {openProactive === i && (
                    <div className="border-t border-brand-line px-4 py-3">
                      <p className="text-sm leading-relaxed text-brand-muted">{item.answer}</p>
                      {item.clause_ref && (
                        <p className="mt-1 text-xs text-brand-green">{item.clause_ref}</p>
                      )}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>

          {/* ── Tab switcher: Q&A chat | Move-out checklist ── */}
          {leaseText && (
            <section className="rp-section space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={() => setTab('qa')}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                    tab === 'qa'
                      ? 'bg-brand-green text-brand-on-brand'
                      : 'border border-brand-line text-brand-muted hover:text-brand-ink'
                  }`}
                >
                  <MessageSquare size={14} strokeWidth={2} /> Ask your lease
                </button>
                <button
                  onClick={() => { setTab('checklist'); if (!checklist.length) handleChecklist(); }}
                  className={`inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition ${
                    tab === 'checklist'
                      ? 'bg-brand-green text-brand-on-brand'
                      : 'border border-brand-line text-brand-muted hover:text-brand-ink'
                  }`}
                >
                  <ClipboardList size={14} strokeWidth={2} /> Move-out protection
                </button>
              </div>

              {/* Q&A chat */}
              {tab === 'qa' && (
                <div className="space-y-4">
                  <p className="text-sm text-brand-muted">
                    Ask about this lease while this page is open. The extracted text stays in this page session
                    for Q&A and is not saved with new history records.
                  </p>
                  <div className="max-h-80 space-y-3 overflow-y-auto">
                    {messages.length === 0 && (
                      <p className="text-sm text-brand-muted">
                        e.g. &ldquo;Can my landlord enter without notice?&rdquo; · &ldquo;What is the late fee?&rdquo; · &ldquo;How long is the notice period?&rdquo;
                      </p>
                    )}
                    {messages.map((msg, i) => (
                      <div
                        key={i}
                        className={`rounded-xl px-4 py-3 text-sm leading-relaxed ${
                          msg.role === 'user'
                            ? 'ml-8 bg-brand-green/20 text-brand-ink'
                            : 'mr-8 bg-brand-on-brand text-brand-muted'
                        }`}
                      >
                        {msg.content}
                      </div>
                    ))}
                    {qaLoading && (
                      <div className="mr-8 rounded-xl bg-brand-on-brand px-4 py-3 text-sm text-brand-muted">
                        Reading your lease…
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>
                  {qaError && <StatusPanel title="Could not answer that question" tone="error">{qaError}</StatusPanel>}
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <label className="sr-only" htmlFor="lease-question">Question about your lease</label>
                    <Input
                      id="lease-question"
                      placeholder="Ask about your lease…"
                      value={question}
                      onChange={(e) => setQuestion(e.target.value)}
                      onKeyDown={(e) => { if (e.key === 'Enter' && !qaLoading) handleAsk(); }}
                      disabled={qaLoading}
                      className="flex-1"
                    />
                    <Button onClick={handleAsk} disabled={qaLoading || !question.trim()} className="w-full sm:w-auto">
                      {qaLoading ? '…' : 'Ask'}
                    </Button>
                  </div>
                  <p className="text-xs text-brand-muted">AI answers based on your lease only — not legal advice.</p>
                </div>
              )}

              {/* Move-out checklist */}
              {tab === 'checklist' && (
                <div className="space-y-4">
                  {checklistLoading && (
                    <p className="text-sm text-brand-muted">Building your checklist from the lease…</p>
                  )}
                  {checklistError && <StatusPanel title="Could not build the checklist" tone="error">{checklistError}</StatusPanel>}

                  {!checklistLoading && checklist.length > 0 && (
                    <>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-sm text-brand-muted">
                          {checklistDone.size}/{checklist.length} tasks complete
                        </p>
                        <div className="h-1.5 w-32 rounded-full bg-brand-on-brand">
                          <div
                            className="h-full rounded-full bg-brand-green"
                            style={{ width: `${(checklistDone.size / checklist.length) * 100}%` }}
                          />
                        </div>
                      </div>

                      {TIMING_ORDER.map((timing) => {
                        const items = grouped[timing];
                        if (!items?.length) return null;
                        return (
                          <div key={timing}>
                            <p className="mb-2 text-sm font-medium text-brand-muted">
                              {timing}
                            </p>
                            <div className="space-y-2">
                              {items.map((item) => (
                                <button
                                  key={item.idx}
                                  onClick={() => toggleChecked(item.idx)}
                                  className={`flex w-full items-start gap-3 rounded-xl border p-3 text-left transition ${
                                    checklistDone.has(item.idx)
                                      ? 'border-brand-green/20 bg-brand-green/5 opacity-60'
                                      : 'border-brand-line bg-brand-on-brand hover:border-brand-line'
                                  }`}
                                >
                                  <span className={`mt-0.5 shrink-0 text-lg leading-none ${checklistDone.has(item.idx) ? 'text-brand-green' : 'text-brand-muted'}`}>
                                    {checklistDone.has(item.idx) ? '✓' : '○'}
                                  </span>
                                  <div>
                                    <p className={`text-sm font-medium ${checklistDone.has(item.idx) ? 'line-through text-brand-muted' : ''}`}>
                                      {item.task}
                                    </p>
                                    <p className="mt-0.5 text-xs text-brand-muted">{item.reason}</p>
                                  </div>
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </>
                  )}
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

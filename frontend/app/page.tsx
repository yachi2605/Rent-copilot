'use client';

import Link from 'next/link';
import Image from 'next/image';
import { buttonClasses } from '@/components/ui/button';
import { trackEvent } from '@/lib/analytics';

export default function HomePage() {
  return (
    <div className="rp-home">
      <section className="rp-hero" aria-labelledby="home-title">
        <div>
          <h1 id="home-title">A clearer look before you rent.</h1>
          <p className="rp-hero-lede">
            Review lease terms and listing risks before you sign or pay.
          </p>
          <div className="rp-actions">
            <Link
              href="/lease-analyzer"
              className={buttonClasses('primary')}
              onClick={() => trackEvent('home_cta_clicked', { cta: 'analyze_lease' })}
            >
              Review a lease
            </Link>
            <Link
              href="/scam-checker"
              className={buttonClasses('secondary', 'rp-home-secondary')}
              onClick={() => trackEvent('home_cta_clicked', { cta: 'check_listing' })}
            >
              Check a listing
            </Link>
          </div>
        </div>
        <div className="rp-hero-side">
          <Image
            src="/rentpilot-review.svg"
            alt="Line illustration of an apartment, a lease document, and a magnifying glass"
            width={400}
            height={320}
            className="rp-hero-illustration"
            priority
          />
          <p className="rp-hero-note">
            <strong>For Chicago students and first-time renters.</strong>
            Start with a text-based lease PDF or the words of a rental listing you are considering.
          </p>
        </div>
      </section>

      <section className="rp-review-section" aria-labelledby="review-title">
        <h2 id="review-title">What a review gives you</h2>
        <div className="rp-review-grid">
          <article className="rp-review-item">
            <h3>Lease review</h3>
            <p>See which pages were processed, a plain-language summary, potential red flags, and negotiation tips.</p>
            <Link href="/lease-analyzer" onClick={() => trackEvent('home_tool_card_clicked', { tool: 'Upload leases' })}>
              Review your lease
            </Link>
          </article>
          <article className="rp-review-item">
            <h3>Listing check</h3>
            <p>Read a risk score, warning signs, possible fees, and practical safety tips for the listing text.</p>
            <Link href="/scam-checker" onClick={() => trackEvent('home_tool_card_clicked', { tool: 'Detect scams' })}>
              Check your listing
            </Link>
          </article>
        </div>
      </section>

      <p className="rp-home-footnote">
        Results are informational. Check them against the original lease or listing. Unreviewed lease pages may contain important terms.{' '}
        <Link href="/signup" onClick={() => trackEvent('home_cta_clicked', { cta: 'get_started' })}>
          Create an account
        </Link>{' '}
        to revisit saved reviews.
      </p>
    </div>
  );
}

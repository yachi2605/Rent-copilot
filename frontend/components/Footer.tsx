import Link from 'next/link';

export default function Footer() {
  return (
    <footer className="border-t border-brand-on-dark/10 px-4 py-8 text-brand-on-dark/75 sm:px-6 sm:py-10">
      <div className="mx-auto grid max-w-6xl gap-8 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div className="space-y-3">
          <p className="font-sora text-lg font-semibold text-brand-on-dark">RentPilot</p>
          <p className="max-w-md text-sm leading-relaxed text-brand-on-dark/70">
            Lease review and rental listing checks for students renting in Chicago.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-5 text-sm">
          <div className="space-y-2">
            <p className="font-semibold text-brand-on-dark">Review</p>
            <div className="flex flex-col text-brand-on-dark/70">
              <Link href="/lease-analyzer" className="flex min-h-11 w-fit items-center rounded-sm hover:text-brand-on-dark hover:underline">Review a lease</Link>
              <Link href="/scam-checker" className="flex min-h-11 w-fit items-center rounded-sm hover:text-brand-on-dark hover:underline">Check a listing</Link>
            </div>
          </div>

          <div className="space-y-2">
            <p className="font-semibold text-brand-on-dark">Your work</p>
            <div className="flex flex-col text-brand-on-dark/70">
              <Link href="/history/leases" className="flex min-h-11 w-fit items-center rounded-sm hover:text-brand-on-dark hover:underline">Lease history</Link>
              <Link href="/history/scams" className="flex min-h-11 w-fit items-center rounded-sm hover:text-brand-on-dark hover:underline">Listing history</Link>
              <Link href="/dashboard" className="flex min-h-11 w-fit items-center rounded-sm hover:text-brand-on-dark hover:underline">Dashboard</Link>
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-8 flex max-w-6xl flex-col gap-2 border-t border-brand-on-dark/10 pt-6 text-sm text-brand-on-dark/60 sm:flex-row sm:items-center sm:justify-between">
        <p>© 2026 RentPilot</p>
        <p>Informational tools only. Verify lease and legal issues before acting.</p>
      </div>
    </footer>
  );
}

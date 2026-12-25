import { ReactNode } from 'react';
import { cn } from '@/lib/utils';

interface SafetyNoticeProps {
  title: string;
  children: ReactNode;
  tone?: 'amber' | 'red';
}

export default function SafetyNotice({ title, children, tone = 'amber' }: SafetyNoticeProps) {
  const tones = {
    amber: 'text-brand-ink',
    red: 'text-brand-ink',
  };

  return (
    <div className={cn('rp-feedback', tones[tone])} data-tone={tone === 'red' ? 'error' : 'warning'} role="note">
      <p className="text-sm font-semibold">{title}</p>
      <div className="mt-2 text-sm leading-relaxed opacity-90">{children}</div>
    </div>
  );
}

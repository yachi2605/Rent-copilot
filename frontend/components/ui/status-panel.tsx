import { ReactNode } from 'react';

interface StatusPanelProps {
  title: string;
  children?: ReactNode;
  tone?: 'neutral' | 'error' | 'warning' | 'success';
  role?: 'status' | 'alert';
  className?: string;
}

export function StatusPanel({ title, children, tone = 'neutral', role, className = '' }: StatusPanelProps) {
  return (
    <div className={`rp-feedback ${className}`} data-tone={tone} role={role ?? (tone === 'error' ? 'alert' : 'status')}>
      <p className="rp-feedback-title">{title}</p>
      {children && <div className="rp-feedback-body">{children}</div>}
    </div>
  );
}

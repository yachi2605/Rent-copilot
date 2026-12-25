import * as React from 'react';
import { cn } from '@/lib/utils';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost';
}

export function buttonClasses(variant: ButtonProps['variant'] = 'primary', className?: string) {
  const base =
    'inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg px-5 text-sm font-semibold leading-none transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50';
  const variants: Record<NonNullable<ButtonProps['variant']>, string> = {
    primary: 'bg-brand-green text-brand-on-brand hover:bg-brand-green/85',
    secondary: 'border border-brand-on-dark/14 bg-brand-on-dark/[0.06] text-brand-on-dark hover:border-brand-on-dark/25 hover:bg-brand-on-dark/[0.12]',
    ghost: 'bg-transparent text-brand-on-dark/80 hover:bg-brand-on-dark/[0.06] hover:text-brand-on-dark',
  };

  return cn(base, variants[variant], className);
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', ...props }, ref) => {
    return (
      <button
        ref={ref}
        data-variant={variant}
        className={buttonClasses(variant, className)}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export { Button };

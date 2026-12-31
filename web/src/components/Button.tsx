import type { ComponentProps } from 'react';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

const VARIANTS: Record<Variant, string> = {
  primary: 'bg-accent text-bg hover:bg-accent-hover',
  secondary: 'border border-border bg-raised text-text hover:border-muted',
  ghost: 'text-muted hover:bg-raised hover:text-text',
  danger: 'border border-border text-danger hover:border-danger',
};

// A button that waits for its own request takes aria-disabled, not disabled: disabled drops the
// keyboard focus, unless the focus is moved first, as in ReviewForm. It looks the same, and whoever
// handles it ignores a second activation.
export function buttonClass(variant: Variant = 'secondary'): string {
  return `inline-flex h-9 items-center justify-center gap-2 rounded-control px-3 text-sm font-medium transition-colors duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:active:scale-100 ${VARIANTS[variant]}`;
}

// React 19 passes ref as a prop, so ComponentProps includes it.
interface ButtonProps extends ComponentProps<'button'> {
  variant?: Variant;
}

export function Button({
  variant = 'secondary',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={`${buttonClass(variant)} ${className}`} {...props} />;
}

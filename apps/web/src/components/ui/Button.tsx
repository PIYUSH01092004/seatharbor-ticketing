import type { ButtonHTMLAttributes, ReactNode } from 'react';

type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
type ButtonSize = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  children: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[#1D4ED8] text-white hover:bg-[#1E40AF] disabled:bg-[#E5E4DF] disabled:text-[#4B515D] shadow-xs',
  secondary: 'bg-[#111318] text-white hover:bg-[#272B33] disabled:bg-[#9CA3AF] shadow-xs',
  outline: 'bg-white text-[#111318] border border-[#E5E4DF] hover:bg-[#F3F2EE] disabled:opacity-50',
  danger: 'bg-[#B91C1C] text-white hover:bg-[#991B1B] disabled:bg-[#FCA5A5] shadow-xs',
  ghost: 'bg-transparent text-[#111318] hover:bg-[#F3F2EE] disabled:opacity-50',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-sm',
  md: 'min-h-[42px] px-4 py-2 text-sm',
  lg: 'min-h-[48px] px-6 py-2.5 text-base',
};

export function Button({
  variant = 'primary',
  size = 'md',
  isLoading = false,
  disabled,
  className = '',
  type = 'button',
  children,
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      disabled={disabled || isLoading}
      aria-busy={isLoading || undefined}
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium transition-colors cursor-pointer disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`}
      {...props}
    >
      {isLoading && (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      )}
      {children}
    </button>
  );
}

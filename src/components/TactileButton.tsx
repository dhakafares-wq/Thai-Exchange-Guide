import React from 'react';

interface TactileButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger';
  fullWidth?: boolean;
}

export function TactileButton({
  variant = 'primary',
  fullWidth = false,
  className = '',
  children,
  ...props
}: TactileButtonProps) {
  const base =
    'tactile-btn inline-flex items-center justify-center gap-2 min-h-[48px] px-5 py-2.5 rounded-xl font-semibold text-sm sm:text-base whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#06483B] dark:focus-visible:ring-[#7AE4BF] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FAF8F1] dark:focus-visible:ring-offset-[#0B1512] disabled:opacity-50 disabled:cursor-not-allowed';

  const variants: Record<NonNullable<TactileButtonProps['variant']>, string> = {
    primary:
      'bg-[#FFC653] text-[#172722] border border-[#E5AD3B] border-b-[3px] border-b-[#C88E1A] hover:bg-[#FFD06E]',
    secondary:
      'bg-[#06483B] dark:bg-[#0D6250] text-[#FAF8F1] border border-[#053A30] dark:border-[#09473A] border-b-[3px] border-b-[#02241E] dark:border-b-[#052D24] hover:bg-[#085949] dark:hover:bg-[#11735E]',
    outline:
      'bg-white dark:bg-[#182B25] text-[#06483B] dark:text-[#F3EFE3] border border-[#D8D1BE] dark:border-[#2D4B41] border-b-[3px] border-b-[#C2B9A1] dark:border-b-[#1E352E] hover:bg-[#F4F0E3] dark:hover:bg-[#1E352E]',
    danger:
      'bg-[#B42318] text-white border border-[#912018] border-b-[3px] border-b-[#69140E] hover:bg-[#C92A1E]',
  };

  return (
    <button
      className={`${base} ${variants[variant]} ${fullWidth ? 'w-full' : ''} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

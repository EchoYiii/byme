import type { ButtonHTMLAttributes, ReactNode } from 'react';

interface OptionButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active: boolean;
  children: ReactNode;
}

function OptionButton({ active, children, className = '', ...buttonProps }: OptionButtonProps) {
  return (
    <button className={`btn ${active ? 'btn-primary' : 'btn-secondary'} ${className}`.trim()} {...buttonProps}>
      {children}
    </button>
  );
}

export default OptionButton;

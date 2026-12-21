import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { Icon } from '../icons';
import { Button, buttonClass, buttonStyle } from './Button';

export interface ArrowButtonProps {
  to?: string;
  onClick?: () => void;
  disabled?: boolean;
  children: ReactNode;
}

export function ArrowButton({ to, onClick, disabled, children }: ArrowButtonProps) {
  const inside = (
    <>
      {children}
      <Icon name="arrowRight" />
    </>
  );
  if (to && !disabled)
    return (
      <Link
        to={to}
        onClick={onClick}
        className={buttonClass('secondary', 'soft')}
        style={{ ...buttonStyle('secondary', 'md', false, 'soft'), minWidth: 160 }}
      >
        {inside}
      </Link>
    );
  return (
    <Button tone="soft" disabled={disabled} onClick={onClick} style={{ minWidth: 160 }}>
      {inside}
    </Button>
  );
}

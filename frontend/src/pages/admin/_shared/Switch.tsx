import { C, RADIUS } from './ui';

export interface SwitchProps {
  checked: boolean;
  label: string;
  disabled?: boolean;
  title?: string;
  onChange: (next: boolean) => void;
}

export default function Switch({ checked, label, disabled = false, title, onChange }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      title={title}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      style={{
        position: 'relative',
        display: 'inline-block',
        flex: 'none',
        width: 44,
        height: 24,
        padding: 0,
        border: 0,
        cursor: disabled ? 'not-allowed' : 'pointer',
        opacity: disabled ? 0.5 : 1,
        borderRadius: RADIUS.pill,
        background: checked ? C.green : C.switchOff,
        transition: 'background-color 150ms, opacity 150ms',
      }}
    >
      <span
        style={{
          position: 'absolute',
          top: 3,
          left: 3,
          width: 18,
          height: 18,
          borderRadius: '50%',
          background: C.card,
          transform: checked ? 'translateX(20px)' : 'none',
          transition: 'transform 150ms',
        }}
      />
    </button>
  );
}

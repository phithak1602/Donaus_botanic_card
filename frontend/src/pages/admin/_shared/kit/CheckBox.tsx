import { useEffect, useRef } from 'react';

export interface CheckBoxProps {
  checked: boolean;
  some?: boolean;
  label: string;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}

export function CheckBox({ checked, some = false, label, disabled, onChange }: CheckBoxProps) {
  const box = useRef<HTMLInputElement>(null);
  const mixed = some && !checked;
  useEffect(() => {
    if (box.current) box.current.indeterminate = mixed;
  }, [mixed]);
  return (
    <label className="admin-check">
      <input
        ref={box}
        type="checkbox"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  );
}

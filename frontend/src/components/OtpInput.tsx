// 6 one-digit boxes for an SMS code (Register). Typing moves to the next box, Backspace on an empty box goes
// back, paste or SMS autofill (autocomplete=one-time-code) of the whole code fills every box.
// Look = design/screens/Register.dc.html: filled boxes turn green and pop, the box being typed in glows.
import { useRef, useState, forwardRef, useImperativeHandle } from 'react';
import { buttonGreen, cream, forest, goldDeep, lime, saleRed } from '@/theme/themeA';

export interface OtpInputHandle {
  focus: (index?: number) => void;
}

export interface OtpInputProps {
  /** one entry per box ('' = empty) */
  value: string[];
  onChange: (next: string[]) => void;
  /** aria-label prefix, the box number is added ("OTP digit 1") */
  labelPrefix: string;
  disabled?: boolean;
  invalid?: boolean;
  /** keyframe names (the design's page-scoped copies) */
  popAnimation?: string;
  glowAnimation?: string;
}

export const OtpInput = forwardRef<OtpInputHandle, OtpInputProps>(function OtpInput(
  { value, onChange, labelPrefix, disabled, invalid, popAnimation = 'pop__Register', glowAnimation = 'glow__Register' },
  ref,
) {
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const [focused, setFocused] = useState<number | null>(null);
  const n = value.length;
  useImperativeHandle(ref, () => ({ focus: (i = 0) => boxes.current[Math.max(0, Math.min(n - 1, i))]?.focus() }), [n]);

  const focusBox = (i: number) => {
    const el = boxes.current[Math.max(0, Math.min(n - 1, i))];
    el?.focus();
    el?.select();
  };

  /** put `digits` starting at box `from`, then focus the box after the last one */
  const fill = (from: number, digits: string) => {
    const next = [...value];
    let i = from;
    for (const d of digits) {
      if (i >= n) break;
      next[i++] = d;
    }
    onChange(next);
    focusBox(Math.min(i, n - 1));
  };

  const firstEmpty = value.findIndex((d) => !d);
  const active = focused ?? (firstEmpty === -1 ? null : firstEmpty);

  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: 7 }}>
      {value.map((d, i) => {
        const glow = !d && i === active && !disabled;
        return (
          <input
            key={i}
            ref={(el) => {
              boxes.current[i] = el;
            }}
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="one-time-code"
            maxLength={n}
            aria-label={`${labelPrefix} ${i + 1}`}
            aria-invalid={invalid || undefined}
            disabled={disabled}
            value={d}
            onFocus={(e) => {
              setFocused(i);
              e.currentTarget.select();
            }}
            onBlur={() => setFocused((f) => (f === i ? null : f))}
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, '');
              if (!digits) {
                const next = [...value];
                next[i] = '';
                onChange(next);
                return;
              }
              // SMS autofill of the whole code (it lands in one box): spread it from the first box
              if (digits.length >= n) return fill(0, digits.slice(-n));
              // typed over an existing digit: keep the new one; several digits: spread them
              const typed = digits.length === 2 && d ? digits.replace(d, '') || digits[1] : digits;
              fill(i, typed);
            }}
            onPaste={(e) => {
              const digits = e.clipboardData.getData('text').replace(/\D/g, '');
              if (!digits) return;
              e.preventDefault();
              fill(digits.length >= n ? 0 : i, digits);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && !d && i > 0) {
                e.preventDefault();
                const next = [...value];
                next[i - 1] = '';
                onChange(next);
                focusBox(i - 1);
              } else if (e.key === 'ArrowLeft' && i > 0) {
                e.preventDefault();
                focusBox(i - 1);
              } else if (e.key === 'ArrowRight' && i < n - 1) {
                e.preventDefault();
                focusBox(i + 1);
              }
            }}
            style={{
              width: '100%',
              minWidth: 0,
              boxSizing: 'border-box',
              height: 62,
              margin: 0,
              padding: 0,
              borderRadius: 14,
              border: `2px solid ${invalid ? saleRed : goldDeep}`,
              outline: focused === i ? `3px solid ${buttonGreen}` : '3px solid transparent',
              background: d ? lime : cream,
              boxShadow: `0 3px 0 ${goldDeep}`,
              textAlign: 'center',
              fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
              fontWeight: 800,
              fontSize: 30,
              color: forest,
              animation: d
                ? `${popAnimation} .45s cubic-bezier(.3,1.6,.5,1) 0s both`
                : glow
                  ? `${glowAnimation} 1.4s ease-in-out infinite`
                  : 'none',
            }}
          />
        );
      })}
    </div>
  );
});

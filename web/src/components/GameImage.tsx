// Every image goes through here: fixed box (no layout jump while loading) + fallback per ASSETS-STATUS.md.
import { useState, type ImgHTMLAttributes } from 'react';
import { fallbackFor } from '@/assets/manifest';

export function GameImage({ src, fallback, onError, ...rest }: ImgHTMLAttributes<HTMLImageElement> & { fallback?: string }) {
  const [cur, setCur] = useState(src);
  const [failed, setFailed] = useState(false);
  if (src !== cur && !failed) setCur(src);
  return (
    <img
      {...rest}
      src={cur}
      draggable={false}
      onError={(e) => {
        const fb = fallback ?? (cur ? fallbackFor(cur) : null);
        if (!failed && fb && fb !== cur) {
          setFailed(true);
          setCur(fb);
        }
        onError?.(e);
      }}
    />
  );
}

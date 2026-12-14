// QR code as an <img> (PromptPay payload, group invite link, redeem token). Sized and styled by the caller.
import { useEffect, useState, type CSSProperties } from 'react';
import QRCode from 'qrcode';

export function QrImage({ value, size = 200, alt, style, dark = '#0E2419', light = '#FFFFFF' }: {
  value: string;
  size?: number;
  alt: string;
  style?: CSSProperties;
  dark?: string;
  light?: string;
}) {
  const [src, setSrc] = useState<string>('');
  useEffect(() => {
    let on = true;
    QRCode.toDataURL(value, { width: size * 2, margin: 1, errorCorrectionLevel: 'M', color: { dark, light } })
      .then((u) => on && setSrc(u))
      .catch(() => on && setSrc(''));
    return () => {
      on = false;
    };
  }, [value, size, dark, light]);
  return src ? <img src={src} width={size} height={size} alt={alt} style={{ display: 'block', ...style }} /> : <span role="img" aria-label={alt} style={{ display: 'block', width: size, height: size, ...style }} />;
}

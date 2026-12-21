import type { Lang } from '@bcq/shared';
import { LANG_SHORT, missingParts } from './cardUi';

export interface MissingLineProps {
  missing: readonly string[];
  lang: Lang;
}

export default function MissingLine({ missing, lang }: MissingLineProps) {
  const parts = missingParts(missing, lang);
  if (!parts.length) return null;
  return (
    <span style={{ display: 'block' }}>
      {LANG_SHORT[lang]} ขาด{' '}
      {parts.map((part, i) => (
        <span key={part}>
          <span style={{ whiteSpace: 'nowrap' }}>{i < parts.length - 1 ? `${part},` : part}</span>{' '}
        </span>
      ))}
    </span>
  );
}

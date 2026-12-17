import { Fragment } from 'react';

export interface Phrase {
  text: string;
  gap: ' ' | '';
}

const LONE_MARK = /^[/\-–:]+$/;

export function phrases(text: string): Phrase[] {
  const out: Phrase[] = [];
  for (const token of text.trim().split(/\s+/).filter(Boolean)) {
    const last = out[out.length - 1];
    if (last && LONE_MARK.test(token)) {
      last.text = `${last.text} ${token}`;
      continue;
    }
    const parts = token.split('/');
    parts.forEach((part, i) => {
      const text = i < parts.length - 1 ? `${part}/` : part;
      if (text) out.push({ text, gap: '' });
    });
    out[out.length - 1].gap = ' ';
  }
  if (out.length) out[out.length - 1].gap = '';
  return out;
}

interface KeepWordsProps {
  text: string;
}

export default function KeepWords({ text }: KeepWordsProps) {
  const list = phrases(text);
  return (
    <>
      {list.map((p, i) => (
        <Fragment key={i}>
          <span style={{ display: 'inline-block', maxWidth: '100%' }}>{p.text}</span>
          {p.gap === ' ' ? ' ' : i < list.length - 1 ? <wbr /> : null}
        </Fragment>
      ))}
    </>
  );
}

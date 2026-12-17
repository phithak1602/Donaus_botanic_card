import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import KeepWords, { phrases } from './KeepWords';

afterEach(cleanup);

describe('phrases', () => {
  it('breaks only at spaces and after a slash, so a word the Thai dictionary does not know stays whole', () => {
    expect(phrases('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)')).toEqual([
      { text: 'วอลเปเปอร์/', gap: '' },
      { text: 'สติกเกอร์การ์ด', gap: ' ' },
      { text: '(ดิจิทัล)', gap: '' },
    ]);
  });

  it('keeps a slash that stands alone with the words before it', () => {
    expect(phrases('ชุดเมล็ดพันธุ์ / ต้นไม้เล็ก')).toEqual([
      { text: 'ชุดเมล็ดพันธุ์ /', gap: ' ' },
      { text: 'ต้นไม้เล็ก', gap: '' },
    ]);
  });

  it('turns runs of spaces into one and drops spaces at the ends', () => {
    expect(phrases('  เครื่องดื่ม 1 แก้ว   หรือส่วนลด 15% ')).toEqual([
      { text: 'เครื่องดื่ม', gap: ' ' },
      { text: '1', gap: ' ' },
      { text: 'แก้ว', gap: ' ' },
      { text: 'หรือส่วนลด', gap: ' ' },
      { text: '15%', gap: '' },
    ]);
  });

  it('gives nothing for empty text', () => {
    expect(phrases('')).toEqual([]);
    expect(phrases('   ')).toEqual([]);
  });
});

describe('KeepWords', () => {
  it('shows the same text, each phrase in its own unbreakable box', () => {
    const { container } = render(
      <p>
        <KeepWords text="วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)" />
      </p>,
    );
    expect(container.textContent).toBe('วอลเปเปอร์/สติกเกอร์การ์ด (ดิจิทัล)');
    const boxes = [...container.querySelectorAll('span')];
    expect(boxes.map((b) => b.textContent)).toEqual(['วอลเปเปอร์/', 'สติกเกอร์การ์ด', '(ดิจิทัล)']);
    expect(boxes.every((b) => b.style.display === 'inline-block' && b.style.maxWidth === '100%')).toBe(true);
    expect(container.querySelectorAll('wbr')).toHaveLength(1);
  });
});

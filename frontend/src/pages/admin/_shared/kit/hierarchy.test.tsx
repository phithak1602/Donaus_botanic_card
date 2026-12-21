import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { C, RADIUS, T, W } from '../ui';
import { Card, NumberStrip, Panel, TableWrap, Tabs, Th, buttonStyle, cellKey, tdStyle } from './index';

afterEach(cleanup);

const size = (el: HTMLElement) => parseFloat(el.style.fontSize);
const weight = (el: HTMLElement) => Number(el.style.fontWeight);

function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
  };
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe('text hierarchy of the back office', () => {
  it('uses the approved scale: 60, 36, 22, 20, 18, 16 and 14', () => {
    expect(T).toMatchObject({ hero: 60, xl: 36, lg: 22, num: 20, tab: 18, md: 16, sm: 14, xs: 14 });
    expect(new Set(Object.values(T)).size).toBe(7);
  });

  it('puts each size where the design has it', () => {
    render(
      <>
        <NumberStrip value="240" unit="คน" label="ผู้เล่นทั้งหมด" items={[{ label: 'วันนี้', value: '9 คน', sub: 'ก' }]} />
        <Tabs label="ผู้เล่น" value="a" tabs={[{ key: 'a', label: 'เล่นวันนี้' }]} />
        <Panel title="แต่ละสถานี">
          <TableWrap label="ตาราง">
            <thead>
              <tr>
                <Th>ผู้เล่น</Th>
              </tr>
            </thead>
          </TableWrap>
        </Panel>
      </>,
    );
    expect(size(screen.getByText('240'))).toBe(60);
    expect(size(screen.getByText('9 คน'))).toBe(20);
    expect(size(screen.getByRole('tab'))).toBe(18);
    expect(size(screen.getByRole('heading', { level: 2 }))).toBe(22);
    expect(size(screen.getByRole('table'))).toBe(16);
    expect(size(screen.getByRole('columnheader'))).toBe(14);
  });

  it('gives a card and a panel the same look', () => {
    render(
      <>
        <Card title="หนึ่ง">ก</Card>
        <Panel title="สอง">ข</Panel>
      </>,
    );
    for (const el of screen.getAllByRole('region')) {
      expect(el.style.borderTopLeftRadius).toBe('20px');
      expect(el.style.padding).toBe('28px');
      expect(el.style.boxShadow).toBe('');
      expect(el.style.borderWidth).toBe('');
    }
  });

  it('keeps bold for what matters: column names stay light, the key cell is bold and dark', () => {
    render(
      <TableWrap label="ตาราง">
        <thead>
          <tr>
            <Th>ผู้เล่น</Th>
          </tr>
        </thead>
      </TableWrap>,
    );
    expect(weight(screen.getByRole('columnheader'))).toBe(W.regular);
    expect(W.regular).toBeLessThanOrEqual(500);
    expect(W.strong - W.regular).toBeGreaterThanOrEqual(200);
    expect(cellKey()).toMatchObject({ fontWeight: W.strong, color: C.ink });
    expect(tdStyle().fontWeight).toBeUndefined();
  });

  it('does not paint a selected tab like the main button and does not resize it', () => {
    render(
      <Tabs
        label="ก"
        value="a"
        tabs={[
          { key: 'a', label: 'หนึ่ง' },
          { key: 'b', label: 'สอง' },
        ]}
      />,
    );
    const [on, off] = screen.getAllByRole('tab');
    expect(on.style.background).not.toBe(off.style.background);
    expect(on.style.color).not.toBe('rgb(255, 255, 255)');
    expect(on.style.fontWeight).toBe(off.style.fontWeight);
    expect(on.style.fontSize).toBe(off.style.fontSize);
    expect(on.style.padding).toBe(off.style.padding);
  });

  it('draws every button as a pill at least 44 px high', () => {
    for (const s of [buttonStyle('primary'), buttonStyle('primary', 'sm'), buttonStyle('secondary', 'md')]) {
      expect(s.borderRadius).toBe(RADIUS.pill);
      expect(Number(s.height)).toBeGreaterThanOrEqual(44);
    }
  });

  it('keeps text readable on white and on the grey page', () => {
    expect(contrast(C.muted, C.white)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(C.mutedOnGrey, C.bg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(C.mutedOnGrey, C.line)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(C.softFg, C.softBg)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(C.softDangerFg, C.softDangerBg)).toBeGreaterThanOrEqual(4.5);
  });

  it('loads every font weight the scale uses, on the shell and on the sign-in page', () => {
    const base = resolve(__dirname, '../..');
    for (const file of ['_shared/AdminShell.tsx', 'AdminLogin/index.tsx']) {
      const src = readFileSync(resolve(base, file), 'utf8');
      for (const w of Object.values(W)) expect(src).toContain(`@fontsource/sarabun/${w}.css`);
    }
  });
});

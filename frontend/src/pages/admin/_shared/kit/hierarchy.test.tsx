import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { C, T, W } from '../ui';
import { Card, PageHeader, TableWrap, Th, buttonStyle, cellKey, tabStyle, tdStyle } from './index';

afterEach(cleanup);

const size = (el: HTMLElement) => parseFloat(el.style.fontSize);
const weight = (el: HTMLElement) => Number(el.style.fontWeight);

describe('text hierarchy of the back office', () => {
  it('steps down clearly from page title to card title to table text to captions', () => {
    render(
      <>
        <PageHeader title="เรื่องที่ต้องตรวจ" subtitle="คำอธิบาย" />
        <Card title="คะแนนผิดปกติ">
          <TableWrap label="ตาราง">
            <thead>
              <tr>
                <Th>ผู้เล่น</Th>
              </tr>
            </thead>
          </TableWrap>
        </Card>
      </>,
    );
    const h1 = size(screen.getByRole('heading', { level: 1 }));
    const h2 = size(screen.getByRole('heading', { level: 2 }));
    const body = size(screen.getByRole('table'));
    const caption = size(screen.getByRole('columnheader'));
    expect(h1).toBeGreaterThanOrEqual(h2 * 1.3);
    expect(h2).toBeGreaterThanOrEqual(body * 1.2);
    expect(body).toBeGreaterThan(caption);
    expect(caption).toBeGreaterThanOrEqual(14);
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

  it('does not paint a selected tab like the main button', () => {
    expect(tabStyle(true).background).not.toBe(buttonStyle('primary').background);
    expect(tabStyle(true).fontWeight).toBe(tabStyle(false).fontWeight);
    expect(tabStyle(true).padding).toBe(tabStyle(false).padding);
  });

  it('loads every font weight the scale uses, on the shell and on the sign-in page', () => {
    const base = resolve(__dirname, '../..');
    for (const file of ['_shared/AdminShell.tsx', 'AdminLogin/index.tsx']) {
      const src = readFileSync(resolve(base, file), 'utf8');
      for (const w of Object.values(W)) expect(src).toContain(`@fontsource/sarabun/${w}.css`);
    }
  });

  it('uses no more than five text sizes', () => {
    expect(new Set(Object.values(T)).size).toBeLessThanOrEqual(5);
  });
});

import { useState, type FormEvent } from 'react';
import { useSaveSettings, type useAdminSettings } from '@/api/adminFinance';
import Choice from '../_shared/Choice';
import {
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  Field,
  LoadError,
  Panel,
  SkeletonRows,
  Th,
  cellKey,
  inputStyle,
  tdStyle,
} from '../_shared/kit';
import type { TabProps } from './RewardsTab';
import { BOARD_TH, count, prizeFacts, prizeName, readRanks, shopErrorText, whole, type Prize } from './format';
import { ErrorSlot, Facts, FitTable, FormFoot, pair } from './parts';

type SettingsQuery = ReturnType<typeof useAdminSettings>;

const MAX_PRIZES = 50;
const MOVED = 'มีคนแก้ตารางนี้ไปแล้ว ปิดหน้าต่างนี้ ดูตารางล่าสุดแล้วลองใหม่';

export function prizesOf(settings: SettingsQuery['data']): Prize[] | undefined {
  if (!settings) return undefined;
  const value = settings.values.rank_prizes;
  return Array.isArray(value) ? (value as Prize[]) : [];
}

function usePrizeTable(settings: SettingsQuery) {
  const save = useSaveSettings();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const change = async (seen: Prize[], next: Prize[]) => {
    setBusy(true);
    setError(null);
    try {
      const fresh = await settings.refetch();
      if (fresh.error) throw fresh.error;
      if (JSON.stringify(prizesOf(fresh.data)) !== JSON.stringify(seen)) {
        setError(MOVED);
        return false;
      }
      await save.mutateAsync({ changes: { rank_prizes: next } });
      return true;
    } catch (e) {
      setError(shopErrorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, change };
}

export default function PrizesTab({ settings, toast }: TabProps & { settings: SettingsQuery }) {
  const prizes = prizesOf(settings.data);
  const full = (prizes?.length ?? 0) >= MAX_PRIZES;
  const [form, setForm] = useState<{ at: number | null; seen: Prize[] } | null>(null);
  const [doomed, setDoomed] = useState<{ at: number; seen: Prize[] } | null>(null);

  return (
    <Panel
      attached
      label="รางวัลอันดับ"
      note="อันดับแยกตามระดับ ง่าย กลาง ยาก ตารางนี้ใช้กับทุกระดับ เช่น อันดับ 1 รายวัน ได้รางวัลระดับละหนึ่งคน"
      actions={
        <Button
          variant="primary"
          aria-haspopup="dialog"
          disabled={!prizes || full}
          title={full ? `ใส่ได้ไม่เกิน ${MAX_PRIZES} รางวัล` : undefined}
          onClick={() => prizes && setForm({ at: null, seen: prizes })}
        >
          เพิ่มรางวัลอันดับ
        </Button>
      }
    >
      {prizes ? (
        prizes.length ? (
          <FitTable label="รางวัลอันดับ" minWidth={720}>
            <thead>
              <tr>
                <Th style={{ width: '23%' }}>อันดับของ</Th>
                <Th className="shops-wide" style={{ width: '14%' }}>
                  อันดับ
                </Th>
                <Th className="shops-wide">ของรางวัล</Th>
                <Th align="right" className="shops-wide" style={{ width: 120 }}>
                  GP โบนัส
                </Th>
                <Th className="shops-end" style={{ width: 200 }}>
                  <span className="sr-only">จัดการ</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {prizes.map((p, at) => (
                <tr key={`${at}-${p.board}-${p.ranks}`}>
                  <td style={cellKey()}>
                    {BOARD_TH[p.board] ?? p.board}
                    <Facts items={prizeFacts(p)} />
                  </td>
                  <td className="shops-wide" style={{ ...tdStyle(), whiteSpace: 'nowrap' }}>
                    อันดับ {p.ranks}
                  </td>
                  <td className="shops-wide" style={tdStyle()}>
                    {p.item || 'ได้ GP อย่างเดียว'}
                  </td>
                  <td className="shops-wide" style={tdStyle('right')}>
                    {count(p.gp)}
                  </td>
                  <td style={tdStyle('right')}>
                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                      <Button
                        tone="soft"
                        aria-haspopup="dialog"
                        aria-label={`แก้ไข ${prizeName(p)}`}
                        onClick={() => setForm({ at, seen: prizes })}
                      >
                        แก้ไข
                      </Button>
                      <Button
                        tone="softDanger"
                        aria-haspopup="dialog"
                        aria-label={`ลบ ${prizeName(p)}`}
                        onClick={() => setDoomed({ at, seen: prizes })}
                      >
                        ลบ
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </FitTable>
        ) : (
          <EmptyState title="ยังไม่มีรางวัลอันดับ" hint="กดเพิ่มรางวัลอันดับด้านบน เช่น อันดับ 1 รายวัน ได้ 300 GP" />
        )
      ) : settings.isError ? (
        <LoadError error={settings.error} onRetry={() => void settings.refetch()} retrying={settings.isFetching} />
      ) : (
        <SkeletonRows rows={4} height={62} label="กำลังโหลดรางวัลอันดับ" />
      )}

      {form ? (
        <PrizeDialog
          settings={settings}
          at={form.at}
          seen={form.seen}
          onClose={() => setForm(null)}
          onDone={() => {
            setForm(null);
            toast('ok', 'บันทึกรางวัลอันดับแล้ว');
          }}
        />
      ) : null}
      {doomed ? (
        <DeletePrize
          settings={settings}
          at={doomed.at}
          seen={doomed.seen}
          onClose={() => setDoomed(null)}
          onDone={() => {
            toast('ok', `ลบ ${prizeName(doomed.seen[doomed.at])} แล้ว`);
            setDoomed(null);
          }}
        />
      ) : null}
    </Panel>
  );
}

interface PrizeEditProps {
  settings: SettingsQuery;
  seen: Prize[];
  onClose: () => void;
  onDone: () => void;
}

function PrizeDialog({ settings, at, seen, onClose, onDone }: PrizeEditProps & { at: number | null }) {
  const old = at === null ? null : seen[at];
  const table = usePrizeTable(settings);
  const [board, setBoard] = useState(old?.board ?? 'daily');
  const [ranks, setRanks] = useState(old?.ranks ?? '');
  const [item, setItem] = useState(old?.item ?? '');
  const [gp, setGp] = useState(old ? String(old.gp) : '');
  const [asked, setAsked] = useState(false);
  const cleanRanks = readRanks(ranks);
  const bonus = whole(gp);
  const wrongGp = bonus === null || bonus > 1_000_000 ? 'ใส่จำนวนเต็มตั้งแต่ 0' : null;

  async function save(e: FormEvent) {
    e.preventDefault();
    setAsked(true);
    if (!cleanRanks || wrongGp || bonus === null || table.busy) return;
    const next: Prize = { ...old, board, ranks: cleanRanks, gp: bonus, item: item.trim() };
    if (!next.item) delete next.item;
    const rows = at === null ? [...seen, next] : seen.map((p, i) => (i === at ? next : p));
    if (await table.change(seen, rows)) onDone();
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={table.busy}
      title={old ? 'แก้ไขรางวัลอันดับ' : 'เพิ่มรางวัลอันดับ'}
      labelledBy="prize-dialog-title"
    >
      <form onSubmit={(e) => void save(e)} noValidate>
        <div style={pair}>
          <Field label="อันดับของ">
            <Choice
              label="อันดับของ"
              value={board}
              disabled={table.busy}
              onChange={setBoard}
              options={Object.entries(BOARD_TH).map(([value, label]) => ({ value, label }))}
            />
          </Field>
          <Field label="อันดับ">
            <input
              aria-label="อันดับ"
              value={ranks}
              maxLength={11}
              disabled={table.busy}
              aria-invalid={(asked && !cleanRanks) || undefined}
              onChange={(e) => setRanks(e.target.value)}
              style={inputStyle}
            />
          </Field>
        </div>
        <div style={{ margin: '6px 0' }}>
          <ErrorSlot error={asked && !cleanRanks ? 'ใส่อันดับเป็นตัวเลข เช่น 1 หรือ 2-10' : null} />
        </div>
        <Field label="ของรางวัล" hint="เว้นว่างได้ถ้าให้ GP อย่างเดียว">
          <input
            aria-label="ของรางวัล"
            value={item}
            maxLength={120}
            disabled={table.busy}
            onChange={(e) => setItem(e.target.value)}
            style={inputStyle}
          />
        </Field>
        <Field label="GP โบนัส" reserveError error={asked ? wrongGp : null} style={{ marginTop: 12 }}>
          <input
            aria-label="GP โบนัส"
            value={gp}
            inputMode="numeric"
            maxLength={9}
            disabled={table.busy}
            aria-invalid={(asked && !!wrongGp) || undefined}
            onChange={(e) => setGp(e.target.value)}
            style={{ ...inputStyle, textAlign: 'right' }}
          />
        </Field>
        <FormFoot error={table.error} submit="บันทึกรางวัลอันดับ" busy={table.busy} onCancel={onClose} />
      </form>
    </Dialog>
  );
}

function DeletePrize({ settings, at, seen, onClose, onDone }: PrizeEditProps & { at: number }) {
  const table = usePrizeTable(settings);
  const rows = seen.filter((_, i) => i !== at);
  return (
    <ConfirmDialog
      open
      danger
      title="ลบรางวัลอันดับนี้?"
      sub={prizeName(seen[at])}
      body="อันดับนี้จะไม่มีรางวัลในทุกระดับ ง่าย กลาง ยาก ของที่มอบไปแล้วไม่เปลี่ยน"
      confirmLabel="ลบรางวัลอันดับ"
      busy={table.busy}
      error={<ErrorSlot error={table.error} />}
      onClose={onClose}
      onConfirm={() => void table.change(seen, rows).then((ok) => ok && onDone())}
    />
  );
}

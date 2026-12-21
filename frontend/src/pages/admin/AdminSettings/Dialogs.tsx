// AdminSettings dialogs: a rank prize (add / edit, goes out with "เผยแพร่") and a new reward item (created closed at once:
// it opens for redeeming when "เปิดแลก" is ticked and published).
import { useState } from 'react';
import type { RankPrize } from '@bcq/shared';
import { useCreateReward } from '@/api/adminShops';
import { Dialog, DialogActions } from '../_shared/Dialog';
import Choice from '../_shared/Choice';
import { T, errorText } from '../_shared/ui';
import { Button, Field, inputStyle } from '../_shared/kit';
import { NumField, WarnSlot, note } from './fields';

export type Prize = RankPrize & { stock?: number | null };
export const BOARD_TH: Record<string, string> = { daily: 'รายวัน', season: 'ประจำฤดูกาล', alltime: 'ตลอดกาล' };
const RANKS = /^\d{1,4}(\s*[-–]\s*\d{1,4})?$/;

export function PrizeDialog({
  open,
  prize,
  onClose,
  onSave,
}: {
  open: boolean;
  /** null = a new prize */
  prize: Prize | null;
  onClose: () => void;
  onSave: (p: Prize) => void;
}) {
  const [p, setP] = useState<Prize>({ board: 'daily', ranks: '', gp: 0, item: '', stock: null });
  const [problem, setProblem] = useState('');
  const [was, setWas] = useState<{ open: boolean; prize: Prize | null }>({ open: false, prize: null });
  if (was.open !== open || was.prize !== prize) {
    setWas({ open, prize });
    if (open) {
      setP(
        prize
          ? { ...prize, item: prize.item ?? '', stock: prize.stock ?? null }
          : { board: 'daily', ranks: '', gp: 0, item: '', stock: null },
      );
      setProblem('');
    }
  }
  const save = () => {
    const ranks = p.ranks.trim().replace(/\s*[–]\s*/, '-');
    if (!RANKS.test(ranks)) return setProblem('ใส่อันดับเป็นตัวเลข เช่น 1 หรือ 2-10');
    if (!Number.isInteger(p.gp) || p.gp < 0) return setProblem('GP โบนัสต้องเป็นจำนวนเต็มตั้งแต่ 0');
    if (p.stock != null && (!Number.isInteger(p.stock) || p.stock < 0))
      return setProblem('จำนวนคงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 หรือเว้นว่าง');
    const item = p.item?.trim();
    onSave({ board: p.board, ranks, gp: p.gp, ...(item ? { item } : {}), stock: p.stock ?? null });
    onClose();
  };
  return (
    <Dialog open={open} onClose={onClose} title={prize ? 'แก้รางวัลอันดับ' : 'เพิ่มรางวัลอันดับ'} labelledBy="set-prize-title">
      <Field label="กระดาน">
        <Choice
          label="กระดาน"
          value={p.board}
          onChange={(board) => setP({ ...p, board })}
          style={{ fontSize: T.sm }}
          options={Object.entries(BOARD_TH).map(([k, t]) => ({ value: k, label: t }))}
        />
      </Field>
      <Field label="อันดับ (เช่น 1 หรือ 2-10)">
        <input value={p.ranks} onChange={(e) => setP({ ...p, ranks: e.target.value })} style={inputStyle} />
      </Field>
      <Field label="GP โบนัส">
        <NumField
          label="GP โบนัส"
          value={p.gp}
          onChange={(n) => setP({ ...p, gp: n ?? NaN })}
          style={{ width: '100%', height: 42 }}
        />
      </Field>
      <Field label="ของรางวัล (ถ้ามี)">
        <input
          value={p.item ?? ''}
          maxLength={120}
          onChange={(e) => setP({ ...p, item: e.target.value })}
          style={inputStyle}
        />
      </Field>
      <Field label="จำนวนคงเหลือ (ว่าง = ไม่ระบุ)">
        <NumField
          label="จำนวนคงเหลือ"
          nullable
          nullText=""
          value={p.stock ?? null}
          onChange={(n) => setP({ ...p, stock: n })}
          style={{ width: '100%', height: 42 }}
        />
      </Field>
      <div style={note}>มีผลเมื่อกด "เผยแพร่การเปลี่ยนแปลง"</div>
      <WarnSlot msg={problem} />
      <DialogActions>
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button variant="primary" onClick={save} style={{ minWidth: 96 }}>
          {prize ? 'ใช้ค่านี้' : 'เพิ่ม'}
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function RewardDialog({
  open,
  onClose,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (name: string) => void;
}) {
  const create = useCreateReward();
  const [name, setName] = useState('');
  const [cost, setCost] = useState<number | null>(NaN);
  const [stock, setStock] = useState<number | null>(null);
  const [problem, setProblem] = useState('');
  const [was, setWas] = useState(false);
  if (was !== open) {
    setWas(open);
    if (open) {
      setName('');
      setCost(NaN);
      setStock(null);
      setProblem('');
      create.reset();
    }
  }
  const save = () => {
    if (name.trim().length < 2) return setProblem('ใส่ชื่อของรางวัล');
    if (cost == null || !Number.isInteger(cost) || cost < 1) return setProblem('GP ต้องเป็นจำนวนเต็มมากกว่า 0');
    if (stock != null && (!Number.isInteger(stock) || stock < 0))
      return setProblem('คงเหลือต้องเป็นจำนวนเต็มตั้งแต่ 0 หรือเว้นว่าง (ไม่จำกัด)');
    setProblem('');
    create.mutate(
      { name_th: name.trim(), cost_gp: cost, stock, active: false },
      {
        onSuccess: (r) => {
          onClose();
          onDone(r.name_th);
        },
      },
    );
  };
  return (
    <Dialog open={open} onClose={onClose} title="เพิ่มของรางวัล" labelledBy="set-reward-title">
      <Field label="ชื่อ (ภาษาไทย)">
        <input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} style={inputStyle} />
      </Field>
      <Field label="GP">
        <NumField label="GP" value={cost} onChange={setCost} style={{ width: '100%', height: 42 }} />
      </Field>
      <Field label="คงเหลือ (ว่าง = ไม่จำกัด)">
        <NumField label="คงเหลือ" nullable value={stock} onChange={setStock} style={{ width: '100%', height: 42 }} />
      </Field>
      <div style={note}>ของใหม่ยังปิดแลกไว้ก่อน ติ๊ก "เปิดแลก" แล้วกดเผยแพร่เมื่อพร้อม ชื่อภาษาอังกฤษ/จีนและรูปแก้ได้ที่หน้าร้านค้า</div>
      <WarnSlot msg={problem || (create.isError ? errorText(create.error) : '')} />
      <DialogActions>
        <Button onClick={onClose}>ยกเลิก</Button>
        <Button variant="primary" busy={create.isPending} onClick={save}>
          เพิ่ม
        </Button>
      </DialogActions>
    </Dialog>
  );
}

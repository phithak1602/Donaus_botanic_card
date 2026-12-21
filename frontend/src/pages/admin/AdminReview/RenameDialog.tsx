import type { AdminReviewName, AdminReviewNameResult } from '@bcq/shared';
import { useDecideName, useSuggestName } from '@/api/adminReview';
import { C, NUM, T, W, errorText } from '../_shared/ui';
import { Button, Dialog, labelTextStyle } from '../_shared/kit';
import ErrorNote from '../_shared/ErrorNote';
import { NOTICE_BODY, NOTICE_TITLE, groupWord, reviewError } from './text';

interface RenameDialogProps {
  name: AdminReviewName | null;
  onClose: () => void;
  onDone: (name: AdminReviewName, result: AdminReviewNameResult) => void;
}

function Why({ name }: { name: AdminReviewName }) {
  if (!name.reasons.length) return `ชื่อเดิม ${name.name} ถูกรายงานโดยไม่ระบุเหตุผล`;
  return (
    <>
      {`ชื่อเดิม ${name.name} `}
      <span style={{ display: 'inline-block' }}>{`ถูกรายงานว่า${name.reasons.join(' ')}`}</span>
    </>
  );
}

export default function RenameDialog({ name, onClose, onDone }: RenameDialogProps) {
  const decide = useDecideName();
  const close = () => {
    onClose();
    decide.reset();
  };
  const run = (chosen: string) => {
    if (!name || decide.isPending) return;
    decide.mutate(
      { kind: name.kind, id: name.id, body: { decision: 'replace', name: chosen, note: null } },
      {
        onSuccess: (r) => {
          close();
          onDone(name, r);
        },
      },
    );
  };
  return (
    <Dialog
      open={name !== null}
      title="เปลี่ยนเป็นชื่อสุ่ม"
      sub={name ? <Why name={name} /> : null}
      busy={decide.isPending}
      onClose={close}
      labelledBy="review-rename-title"
    >
      {name ? (
        <RenameForm
          name={name}
          busy={decide.isPending}
          error={decide.error ? reviewError(decide.error, `ชื่อ ${name.name} `) : null}
          onRename={run}
        />
      ) : null}
    </Dialog>
  );
}

interface RenameFormProps {
  name: AdminReviewName;
  busy: boolean;
  error: string | null;
  onRename: (chosen: string) => void;
}

function RenameForm({ name, busy, error, onRename }: RenameFormProps) {
  const suggest = useSuggestName(name.kind === 'user' ? 'user' : (name.group_kind ?? 'team'));
  const chosen = suggest.data?.name;
  const isPlayer = name.kind === 'user';
  return (
    <>
      <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
        <div style={{ flex: 1, minWidth: 0 }} aria-live="polite">
          <div style={labelTextStyle}>ชื่อใหม่</div>
          <div style={{ ...NUM, minHeight: 48, fontSize: T.lg, fontWeight: W.black, lineHeight: '48px', color: C.ink }}>
            {chosen}
          </div>
        </div>
        <Button tone="soft" busy={suggest.isFetching} disabled={busy} onClick={() => void suggest.refetch()}>
          สุ่มใหม่
        </Button>
      </div>
      <div style={{ paddingTop: 20, borderTop: `1px solid ${C.line}` }}>
        {isPlayer ? (
          <>
            <div style={{ ...labelTextStyle, marginBottom: 4 }}>ข้อความที่ผู้เล่นจะเห็นในเกม</div>
            <div style={{ fontWeight: W.strong, color: C.ink }}>{NOTICE_TITLE}</div>
            <div>{NOTICE_BODY}</div>
            <div style={{ marginTop: 8, fontSize: T.sm, color: C.muted }}>ไม่บอกผู้เล่นว่าใครเป็นคนรายงาน</div>
          </>
        ) : (
          <div>{`ชื่อ${groupWord(name)}จะเปลี่ยนทันทีและกลับไปขึ้นอันดับ สมาชิกไม่ได้รับข้อความแจ้ง`}</div>
        )}
      </div>
      <div>
        <ErrorNote>{error ?? (suggest.error ? errorText(suggest.error) : null)}</ErrorNote>
        <Button
          variant="primary"
          busy={busy}
          disabled={!chosen || suggest.isFetching}
          onClick={() => chosen && onRename(chosen)}
          style={{ width: '100%', height: 48 }}
        >
          {isPlayer ? 'เปลี่ยนชื่อและแจ้งผู้เล่น' : `เปลี่ยนชื่อ${groupWord(name)}`}
        </Button>
      </div>
    </>
  );
}

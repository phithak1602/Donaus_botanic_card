import { useState } from 'react';
import type { AdminGameConfigDetail, ConfigTarget } from '@bcq/shared';
import { useCancelVersion, useDiscardDraft, useGameConfig } from '@/api/adminGameConfig';
import { useStaffMe } from '@/api/walk';
import { useSessionExpired } from '../_shared/AdminShell';
import { ConfirmDialog } from '../_shared/Dialog';
import { C, NUM, T, W } from '../_shared/ui';
import { Button, LoadError, Panel, SkeletonRows } from '../_shared/kit';
import ConfigForm, { type Notify } from './ConfigForm';
import { Msg } from './ConfigTables';
import History from './History';
import { configChanges, configErrorText, specsOf, whenText } from './format';

export interface LevelTabProps {
  target: ConfigTarget;
  name: string;
  shown: boolean;
  notify: Notify;
}

export default function LevelTab({ target, name, shown, notify }: LevelTabProps) {
  const q = useGameConfig(target);
  const me = useStaffMe();
  const discardM = useDiscardDraft();
  const [generation, setGeneration] = useState(0);
  const [outdated, setOutdated] = useState<number | null>(null);
  useSessionExpired(q.error);

  if (q.isError && (!q.data || q.dataUpdatedAt === outdated))
    return (
      <Panel attached label="ความยาก">
        <LoadError error={q.error} onRetry={() => void q.refetch()} retrying={q.isFetching} />
      </Panel>
    );
  if (!q.data || me.isPending)
    return (
      <Panel attached label="ความยาก">
        <SkeletonRows rows={8} height={56} label="กำลังโหลดความยาก" />
      </Panel>
    );

  const refresh = async () => (await q.refetch()).data;
  const again = async () => {
    const fresh = await q.refetch();
    setOutdated(fresh.isError ? fresh.dataUpdatedAt : null);
    setGeneration((g) => g + 1);
  };

  return (
    <>
      <Panel attached label="ความยาก">
        {q.data.pending ? <Pending target={target} name={name} detail={q.data} notify={notify} /> : null}
        <ConfigForm
          key={generation}
          target={target}
          detail={q.data}
          name={name}
          tester={me.data?.role === 'admin'}
          shown={shown}
          notify={notify}
          onRefresh={refresh}
          onReset={async () => {
            await discardM.mutateAsync({ target });
            await again();
            notify('ok', 'ทิ้งค่าที่แก้แล้ว ตารางแสดงค่าล่าสุด');
          }}
          onPublished={async (v, effective) => {
            await again();
            notify('ok', `เผยแพร่แล้ว มีผล${effective === 'now' ? 'ทันที' : ` ${whenText(v.effective_at)}`}`);
          }}
        />
      </Panel>
      <History target={target} detail={q.data} name={name} notify={notify} />
    </>
  );
}

interface PendingProps {
  target: ConfigTarget;
  name: string;
  detail: AdminGameConfigDetail;
  notify: Notify;
}

function Pending({ target, name, detail, notify }: PendingProps) {
  const cancelM = useCancelVersion();
  const [ask, setAsk] = useState(false);
  const p = detail.pending;
  if (!p) return null;
  const changes = configChanges(p.config, detail.live.config, (g) => specsOf(detail, g));
  return (
    <section
      aria-label={`ฉบับที่ ${p.version_no} รอมีผล`}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'flex-start',
        justifyContent: 'space-between',
        gap: '12px 24px',
        paddingBottom: 16,
        borderBottom: `1px solid ${C.line}`,
      }}
    >
      <div style={{ minWidth: 0, flex: '1 1 320px', fontSize: T.sm, lineHeight: 1.6, color: C.label, ...NUM }}>
        <div style={{ fontSize: T.md, fontWeight: W.strong, color: C.ink }}>
          ฉบับที่ {p.version_no} รอมีผล {whenText(p.effective_at)}
        </div>
        {p.created_by_name ? <div style={{ color: C.muted }}>เผยแพร่โดย {p.created_by_name}</div> : null}
        {changes.length ? (
          <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
            {changes.map((c) => (
              <li key={c.path}>
                {c.label}: {c.after} <span style={{ color: C.muted }}>(เดิม {c.before})</span>
              </li>
            ))}
          </ul>
        ) : (
          <div style={{ color: C.muted }}>ค่าเท่ากับที่ใช้อยู่ทุกช่อง</div>
        )}
      </div>
      <Button onClick={() => setAsk(true)}>ยกเลิกฉบับที่รอมีผล</Button>
      <ConfirmDialog
        open={ask}
        title={`ยกเลิกฉบับที่ ${p.version_no}?`}
        body={
          <>
            ฉบับที่ {p.version_no} ของ {name} จะไม่มีผล ค่าที่เปลี่ยน {changes.length} ช่องจะไม่ถูกใช้ ผู้เล่นยังได้ฉบับที่{' '}
            {detail.live.version_no} ต่อไป ฉบับที่ยกเลิกยังอยู่ในประวัติและใช้อีกครั้งได้
            {detail.draft?.base_version_no === p.version_no
              ? ` ร่างที่คัดลอกจากฉบับที่ ${p.version_no} จะเผยแพร่ไม่ได้ ต้องเริ่มใหม่จากฉบับที่ ${detail.live.version_no}`
              : ''}
          </>
        }
        confirmLabel="ยกเลิกฉบับที่รอมีผล"
        danger
        busy={cancelM.isPending}
        error={<Msg slot={cancelM.error ? { kind: 'error', text: configErrorText(cancelM.error) } : null} />}
        onConfirm={() =>
          cancelM.mutate(
            { target, versionNo: p.version_no },
            {
              onSuccess: () => {
                setAsk(false);
                notify('ok', `ยกเลิกฉบับที่ ${p.version_no} แล้ว ผู้เล่นยังได้ฉบับที่ ${detail.live.version_no} ต่อไป`);
              },
            },
          )
        }
        onClose={() => {
          if (cancelM.isPending) return;
          setAsk(false);
          cancelM.reset();
        }}
      />
    </section>
  );
}

import { useState, type FormEvent } from 'react';
import type { AdminShopPatch, AdminShopRow, ShopKind } from '@bcq/shared';
import { SHOP_KINDS } from '@bcq/shared';
import { useCreateShop, usePatchShop } from '@/api/adminShops';
import Choice from '../_shared/Choice';
import { Dialog, Field, inputStyle } from '../_shared/kit';
import { KIND_TH, shopErrorText } from './format';
import { Caption, FormFoot, LangSwitch, pair, type Lang } from './parts';

const CODE = /^[A-Z0-9][A-Z0-9-]{1,19}$/;
const FIELDS = ['name_th', 'name_en', 'name_zh', 'kind', 'location_th', 'location_en', 'location_zh'] as const;

export interface ShopDialogProps {
  shop: AdminShopRow | null;
  onClose: () => void;
  onDone: (message: string) => void;
}

export default function ShopDialog({ shop, onClose, onDone }: ShopDialogProps) {
  const create = useCreateShop();
  const patch = usePatchShop();
  const [lang, setLang] = useState<Lang>('th');
  const [names, setNames] = useState({ th: shop?.name_th ?? '', en: shop?.name_en ?? '', zh: shop?.name_zh ?? '' });
  const [places, setPlaces] = useState({
    th: shop?.location_th ?? '',
    en: shop?.location_en ?? '',
    zh: shop?.location_zh ?? '',
  });
  const [kind, setKind] = useState<ShopKind>(shop?.kind ?? 'drink');
  const [code, setCode] = useState(shop?.code ?? '');
  const [asked, setAsked] = useState(false);
  const m = shop ? patch : create;

  const cleanCode = code.trim().toUpperCase();
  const wrongName = names.th.trim() ? null : 'กรอกชื่อร้าน';
  const wrongCode = (cleanCode === '' && !shop) || CODE.test(cleanCode) ? null : 'ใช้ A-Z 0-9 และ - อย่างน้อย 2 ตัว';

  function save(e: FormEvent) {
    e.preventDefault();
    setAsked(true);
    if (wrongName) setLang('th');
    if (wrongName || wrongCode || m.isPending) return;
    const next = {
      name_th: names.th.trim(),
      name_en: names.en.trim() || null,
      name_zh: names.zh.trim() || null,
      kind,
      location_th: places.th.trim() || null,
      location_en: places.en.trim() || null,
      location_zh: places.zh.trim() || null,
    };
    if (!shop) {
      create.mutate(
        { ...next, ...(cleanCode ? { code: cleanCode } : {}) },
        { onSuccess: (s) => onDone(`เพิ่ม ${s.name_th} แล้ว รหัสร้าน ${s.code}`) },
      );
      return;
    }
    const changed: AdminShopPatch = Object.fromEntries(
      FIELDS.filter((k) => shop[k] !== next[k]).map((k) => [k, next[k]]),
    );
    if (cleanCode !== shop.code) changed.code = cleanCode;
    if (!Object.keys(changed).length) return onClose();
    patch.mutate({ id: shop.id, patch: changed }, { onSuccess: (s) => onDone(`บันทึก ${s.name_th} แล้ว`) });
  }

  return (
    <Dialog
      open
      onClose={onClose}
      busy={m.isPending}
      title={shop ? 'แก้ไขข้อมูลร้าน' : 'เพิ่มร้าน'}
      labelledBy="shop-dialog-title"
    >
      <form onSubmit={save} noValidate>
        <LangSwitch value={lang} onChange={setLang} />
        <Field label="ชื่อร้าน" reserveError error={asked && lang === 'th' ? wrongName : null}>
          <input
            aria-label="ชื่อร้าน"
            lang={lang}
            value={names[lang]}
            maxLength={120}
            disabled={m.isPending}
            aria-invalid={(asked && lang === 'th' && !!wrongName) || undefined}
            onChange={(e) => setNames({ ...names, [lang]: e.target.value })}
            style={inputStyle}
          />
        </Field>
        <div style={pair}>
          <Field label="ประเภท" reserveError>
            <Choice<ShopKind>
              label="ประเภท"
              value={kind}
              disabled={m.isPending}
              onChange={setKind}
              options={SHOP_KINDS.map((k) => ({ value: k, label: KIND_TH[k] }))}
            />
          </Field>
          <Field label="รหัสร้าน" reserveError error={asked ? wrongCode : null}>
            <input
              aria-label="รหัสร้าน"
              value={code}
              maxLength={20}
              autoCapitalize="characters"
              spellCheck={false}
              disabled={m.isPending}
              aria-invalid={(asked && !!wrongCode) || undefined}
              onChange={(e) => setCode(e.target.value)}
              style={inputStyle}
            />
          </Field>
        </div>
        <Field label="ที่ตั้งในสวน">
          <input
            aria-label="ที่ตั้งในสวน"
            lang={lang}
            value={places[lang]}
            maxLength={160}
            disabled={m.isPending}
            onChange={(e) => setPlaces({ ...places, [lang]: e.target.value })}
            style={inputStyle}
          />
        </Field>
        <div style={{ margin: '6px 0 4px' }}>
          <Caption>
            {shop
              ? 'ถ้าเปลี่ยนรหัสร้าน พนักงานร้านต้องใช้รหัสใหม่ตอนเข้าระบบ'
              : 'เว้นรหัสร้านว่างได้ ระบบจะตั้งให้ แล้วเพิ่มพนักงานร้านจากปุ่มจัดการ'}
          </Caption>
        </div>
        <FormFoot
          error={m.error ? shopErrorText(m.error) : null}
          submit={shop ? 'บันทึกข้อมูลร้าน' : 'เพิ่มร้าน'}
          busy={m.isPending}
          onCancel={onClose}
        />
      </form>
    </Dialog>
  );
}

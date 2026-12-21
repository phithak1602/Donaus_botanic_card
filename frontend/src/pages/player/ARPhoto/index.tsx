// ARPhoto (/run/photo) — design/screens/ARPhoto.dc.html. Live camera (games/_shared/camera.ts) with the 2D Pruk sticker
// on top: drag to move, pinch to resize (pointer events), +/- buttons and arrow keys for the same. The shutter draws
// the framed part of the camera picture + the sticker + the "Explorer x/10" badge on a canvas (canvas.toBlob) and
// saves it on the device (a[download]); share sends that photo as a file (navigator.share) or saves it when the device
// cannot share files. Nothing is uploaded. No camera (refused / unsupported / busy) → a friendly card with "take or
// pick a photo" (<input type=file capture>) and "try the camera again". Tracks stop on unmount.
// ?visual=1: no camera, the design's still background (bg_start) instead.
import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import { IMG } from '@/assets/manifest';
import { R } from '@/app/paths';
import { VISUAL_MODE } from '@/app/env';
import { currentLang, LANG_TAG } from '@/i18n';
import { useRunPageId, useRunSummary, type RunPageState } from '@/api/run';
import {
  CameraError,
  cameraUnavailable,
  mapCameraError,
  startCamera,
  type CameraErrorCode,
  type CameraHandle,
} from '@/games/_shared/camera';
import { closeCamera, heldCamera } from '@/games/_shared/cameraHold';
import {
  MOVE_STEP,
  SCALE_STEP,
  clampPose,
  containRect,
  distance,
  midpoint,
  outputScale,
  pinchScale,
  sourceForRegion,
  type Rect,
  type StickerPose,
} from './sticker';
import { backButtonStyle } from '@/components/PageHeader';
import {
  cream,
  forest,
  forestA,
  gold,
  goldDeep,
  goldPill,
  goldRim,
  goldRimInner,
  mutedOnCream,
  primaryButton,
  secondaryButton,
} from '@/theme/themeA';

/** frame: inset 14 14 150, 6 px border (the photo is what is inside it) */
const FRAME_INSET = 14;
const FRAME_BORDER = 6;
const BAR_H = 150;

type Facing = 'environment' | 'user';
type Cam = { status: 'off' | 'starting' | 'ready' } | { status: 'error'; code: CameraErrorCode };
type Pt = { x: number; y: number };

/** Rear camera through camera.ts; the front one with the same error codes (camera.ts only opens the rear one). */
async function openCamera(video: HTMLVideoElement | null, facing: Facing): Promise<CameraHandle> {
  if (facing === 'environment') return startCamera(video);
  const pre = cameraUnavailable();
  if (pre) throw new CameraError(pre);
  // the rear camera kept open for the next page (cameraHold.ts): close it, phones run one camera at a time
  if (heldCamera()?.idle) closeCamera();
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch (e) {
    throw new CameraError(mapCameraError(e));
  }
  let stopped = false;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    stream.getTracks().forEach((t) => t.stop());
    if (video && video.srcObject === stream) video.srcObject = null;
  };
  if (video) {
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      /* autoplay refused: stream attached */
    }
  }
  return { stream, video, stop };
}

const rectOf = (el: Element): Rect => {
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
};

function saveFile(file: Blob, name: string) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** The badge (rotated card with two lines) drawn at its on-screen place. */
function drawBadge(ctx: CanvasRenderingContext2D, el: HTMLElement) {
  const r = el.getBoundingClientRect();
  const w = el.offsetWidth;
  const h = el.offsetHeight;
  const cs = getComputedStyle(el);
  const border = parseFloat(cs.borderTopWidth) || 3;
  const radius = parseFloat(cs.borderTopLeftRadius) || 18;
  ctx.save();
  ctx.translate(r.left + r.width / 2, r.top + r.height / 2);
  ctx.rotate((-4 * Math.PI) / 180);
  ctx.beginPath();
  const x = -w / 2 + border / 2;
  const y = -h / 2 + border / 2;
  if (ctx.roundRect) ctx.roundRect(x, y, w - border, h - border, radius - border / 2);
  else ctx.rect(x, y, w - border, h - border);
  ctx.fillStyle = cs.backgroundColor || cream;
  ctx.fill();
  ctx.lineWidth = border;
  ctx.strokeStyle = gold;
  ctx.stroke();
  ctx.textBaseline = 'middle';
  for (const span of Array.from(el.children) as HTMLElement[]) {
    const s = getComputedStyle(span);
    ctx.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    ctx.fillStyle = s.color;
    ctx.fillText(span.textContent ?? '', -w / 2 + span.offsetLeft, -h / 2 + span.offsetTop + span.offsetHeight / 2);
  }
  ctx.restore();
}

export default function ARPhoto() {
  const { t } = useTranslation();
  const lang = currentLang();
  const page = useRunPageId();
  const summary = useRunSummary(page.id).data;

  const rootRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const photoRef = useRef<HTMLImageElement>(null);
  const bgRef = useRef<HTMLImageElement>(null);
  const stickerBoxRef = useRef<HTMLDivElement>(null);
  const stickerRef = useRef<HTMLImageElement>(null);
  const badgeRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const [facing, setFacing] = useState<Facing>('environment');
  const [camTry, setCamTry] = useState(0);
  const [cam, setCam] = useState<Cam>({ status: VISUAL_MODE ? 'off' : 'starting' });
  const [mirrored, setMirrored] = useState(false);
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [pose, setPose] = useState<StickerPose>({ dx: 0, dy: 0, scale: 1 });
  const [toast, setToast] = useState<'saved' | 'failed' | null>(null);
  const [busy, setBusy] = useState(false);
  const lastPhoto = useRef<File | null>(null);
  const toastTimer = useRef(0);

  // camera: (re)start on facing / retry, off while a picked photo is shown; tracks stop on unmount
  useEffect(() => {
    if (VISUAL_MODE || photoUrl) return;
    let on = true;
    let handle: CameraHandle | null = null;
    openCamera(videoRef.current, facing)
      .then((h) => {
        if (!on) return h.stop();
        handle = h;
        const fm = h.stream.getVideoTracks()[0]?.getSettings?.().facingMode;
        setMirrored(fm ? fm === 'user' : facing === 'user');
        setCam({ status: 'ready' });
      })
      .catch((e) => {
        if (on) setCam({ status: 'error', code: mapCameraError(e) });
      });
    return () => {
      on = false;
      handle?.stop();
    };
  }, [facing, camTry, photoUrl]);

  useEffect(
    () => () => {
      window.clearTimeout(toastTimer.current);
    },
    [],
  );
  useEffect(() => {
    if (!photoUrl) return;
    return () => URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  function flash(kind: 'saved' | 'failed') {
    setToast(kind);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2500);
  }

  function retryCamera() {
    setPhotoUrl(null);
    setCam({ status: 'starting' });
    setCamTry((n) => n + 1);
  }

  function switchCamera() {
    if (photoUrl || cam.status === 'error') return retryCamera();
    if (cam.status !== 'ready') return;
    setCam({ status: 'starting' });
    setFacing((f) => (f === 'environment' ? 'user' : 'environment'));
  }

  function onPickPhoto(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    setCam({ status: 'off' });
    setPhotoUrl(URL.createObjectURL(f));
  }

  // ── sticker pose ──
  function clamp(p: StickerPose): StickerPose {
    const box = stickerBoxRef.current;
    const root = rootRef.current;
    if (!box || !root) return p;
    const base = { x: box.offsetLeft, y: box.offsetTop, w: box.offsetWidth, h: box.offsetHeight };
    return clampPose(p, base, { w: root.clientWidth, h: root.clientHeight - BAR_H });
  }
  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ pose: StickerPose; pts: Pt[] } | null>(null);
  const restart = (p: StickerPose) => {
    gesture.current = { pose: p, pts: [...pointers.current.values()].slice(0, 2) };
  };

  function onPointerDown(e: PointerEvent<HTMLDivElement>) {
    const target = e.target as Element;
    if (target.closest('button, a, input, [role="status"], [data-camera-card]')) return;
    // the first finger has to be on Pruk; a second one anywhere pinches
    if (pointers.current.size === 0 && !stickerBoxRef.current?.contains(target)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    e.currentTarget.setPointerCapture?.(e.pointerId);
    restart(pose);
  }
  function onPointerMove(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const now = [...pointers.current.values()].slice(0, 2);
    if (now.length !== g.pts.length) return restart(pose);
    if (now.length === 1) {
      setPose(clamp({ ...g.pose, dx: g.pose.dx + now[0].x - g.pts[0].x, dy: g.pose.dy + now[0].y - g.pts[0].y }));
    } else {
      const m0 = midpoint(g.pts[0], g.pts[1]);
      const m1 = midpoint(now[0], now[1]);
      setPose(
        clamp({
          dx: g.pose.dx + m1.x - m0.x,
          dy: g.pose.dy + m1.y - m0.y,
          scale: pinchScale(g.pose.scale, distance(g.pts[0], g.pts[1]), distance(now[0], now[1])),
        }),
      );
    }
  }
  function onPointerEnd(e: PointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(e.pointerId)) return;
    if (pointers.current.size) restart(pose);
    else gesture.current = null;
  }
  const resize = (d: number) => setPose((p) => clamp({ ...p, scale: p.scale + d }));
  function onStickerKey(e: KeyboardEvent<HTMLDivElement>) {
    const moves: Record<string, [number, number]> = {
      ArrowLeft: [-MOVE_STEP, 0],
      ArrowRight: [MOVE_STEP, 0],
      ArrowUp: [0, -MOVE_STEP],
      ArrowDown: [0, MOVE_STEP],
    };
    const m = moves[e.key];
    if (m) setPose((p) => clamp({ ...p, dx: p.dx + m[0], dy: p.dy + m[1] }));
    else if (e.key === '+' || e.key === '=') resize(SCALE_STEP);
    else if (e.key === '-' || e.key === '_') resize(-SCALE_STEP);
    else return;
    e.preventDefault();
  }

  // ── photo ──
  const hasSource = !!photoUrl || cam.status === 'ready' || VISUAL_MODE;

  async function compose(): Promise<File | null> {
    const frame = frameRef.current;
    const sticker = stickerRef.current;
    const src: HTMLVideoElement | HTMLImageElement | null = photoUrl
      ? photoRef.current
      : cam.status === 'ready'
        ? videoRef.current
        : VISUAL_MODE
          ? bgRef.current
          : null;
    if (!frame || !src) return null;
    const f = rectOf(frame);
    const region = {
      x: f.x + FRAME_BORDER,
      y: f.y + FRAME_BORDER,
      w: f.w - 2 * FRAME_BORDER,
      h: f.h - 2 * FRAME_BORDER,
    };
    const k = outputScale(region.w, window.devicePixelRatio);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(region.w * k);
    canvas.height = Math.round(region.h * k);
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.scale(k, k);
    ctx.translate(-region.x, -region.y); // draw in page coordinates
    ctx.fillStyle = forest;
    ctx.fillRect(region.x, region.y, region.w, region.h);

    const isVideo = src instanceof HTMLVideoElement;
    const sw = isVideo ? src.videoWidth : src.naturalWidth;
    const sh = isVideo ? src.videoHeight : src.naturalHeight;
    const flip = isVideo && mirrored;
    if (sw && sh) {
      const s = sourceForRegion(sw, sh, rectOf(src), region, flip);
      ctx.save();
      if (flip) {
        ctx.translate(2 * region.x + region.w, 0);
        ctx.scale(-1, 1);
      }
      ctx.drawImage(src, s.x, s.y, s.w, s.h, region.x, region.y, region.w, region.h);
      ctx.restore();
    }
    if (sticker?.naturalWidth) {
      const d = containRect(sticker.naturalWidth, sticker.naturalHeight, rectOf(sticker));
      ctx.drawImage(sticker, d.x, d.y, d.w, d.h);
    }
    if (badgeRef.current) drawBadge(ctx, badgeRef.current);

    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.92));
    if (!blob) return null;
    const stamp = new Date().toISOString().replace(/\D/g, '').slice(0, 14);
    return new File([blob], `botanic-card-quest-pruk-${stamp}.jpg`, { type: 'image/jpeg' });
  }

  async function shoot() {
    if (busy || !hasSource) return;
    setBusy(true);
    try {
      const file = await compose();
      if (!file) return flash('failed');
      lastPhoto.current = file;
      saveFile(file, file.name);
      flash('saved');
    } catch {
      flash('failed');
    } finally {
      setBusy(false);
    }
  }

  async function share() {
    if (busy) return;
    setBusy(true);
    try {
      const file = lastPhoto.current ?? (hasSource ? await compose() : null);
      if (!file) return flash('failed');
      lastPhoto.current = file;
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: 'Botanic Card Quest', text: t('arphoto_share_text') });
          return;
        } catch (e) {
          if ((e as DOMException)?.name === 'AbortError') return;
        }
      }
      saveFile(file, file.name);
      flash('saved');
    } catch {
      flash('failed');
    } finally {
      setBusy(false);
    }
  }

  const backTo = page.fromQuery ? `${R.RunComplete}?run=${page.fromQuery}` : R.RunComplete;
  const backState: RunPageState | undefined = summary ? { runId: summary.run.id } : undefined;
  const switchLabel = photoUrl
    ? t('arphoto_use_camera')
    : cam.status === 'error'
      ? t('arphoto_try_camera')
      : t('arphoto_switch_camera');

  const circleBtn: CSSProperties = {
    ...goldPill,
    width: 60,
    height: 60,
    borderRadius: '50%',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
  const zoomBtn: CSSProperties = {
    width: 48,
    height: 48,
    padding: 0,
    borderRadius: '50%',
    border: `3px solid ${gold}`,
    background: forestA(0.85),
    color: cream,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  };
  const cardBtn = (base: CSSProperties): CSSProperties => ({
    ...base,
    height: 52,
    padding: '0 18px',
    borderRadius: 16,
    fontSize: 17,
  });
  const cover: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' };

  return (
    <div
      ref={rootRef}
      lang={LANG_TAG[lang]}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      style={{
        width: '100%',
        maxWidth: 480,
        margin: '0 auto',
        minHeight: '100dvh',
        boxSizing: 'border-box',
        background: forest,
        fontFamily: "Prompt, 'Noto Sans SC', sans-serif",
        color: cream,
        display: 'flex',
        flexDirection: 'column',
        position: 'relative',
        overflow: 'hidden',
        padding: 0,
        gap: 0,
        touchAction: 'none',
        userSelect: 'none',
        WebkitUserSelect: 'none',
      }}
    >
      {/* still background: the design's picture, shown until the camera runs (and in visual mode) */}
      <img ref={bgRef} src={IMG.bg_start} alt="" aria-hidden="true" style={cover} />
      {!VISUAL_MODE && !photoUrl ? (
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          aria-hidden="true"
          style={{
            ...cover,
            opacity: cam.status === 'ready' ? 1 : 0,
            transform: mirrored ? 'scaleX(-1)' : undefined,
          }}
        />
      ) : null}
      {photoUrl ? <img ref={photoRef} src={photoUrl} alt="" aria-hidden="true" style={cover} /> : null}

      <div
        ref={frameRef}
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: `${FRAME_INSET}px ${FRAME_INSET}px ${BAR_H}px`,
          borderRadius: 30,
          border: `${FRAME_BORDER}px solid ${gold}`,
          boxShadow: `0 0 0 3px ${forest}, inset 0 0 0 3px ${forest}`,
        }}
      />
      <div style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 10, padding: '28px 28px 0' }}>
        <Link to={backTo} state={backState} aria-label={t('common_back')} style={backButtonStyle}>
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </Link>
        <span
          style={{
            marginLeft: 'auto',
            height: 40,
            padding: '0 14px',
            borderRadius: 999,
            background: forestA(0.85),
            border: `3px solid ${gold}`,
            boxSizing: 'border-box',
            color: cream,
            display: 'inline-flex',
            alignItems: 'center',
            fontWeight: 800,
            fontSize: 15,
          }}
        >
          {t('arphoto_drag_to_move_pinch_to_resize')}
        </span>
      </div>

      {/* +/- : resizing without a pinch (one finger, switch access, keyboard) */}
      <div style={{ position: 'absolute', left: 28, top: 98, display: 'flex', flexDirection: 'column', gap: 10 }}>
        <button type="button" aria-label={t('arphoto_bigger')} onClick={() => resize(SCALE_STEP)} style={zoomBtn}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </button>
        <button type="button" aria-label={t('arphoto_smaller')} onClick={() => resize(-SCALE_STEP)} style={zoomBtn}>
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M5 12h14" />
          </svg>
        </button>
      </div>

      <div
        ref={stickerBoxRef}
        role="img"
        tabIndex={0}
        aria-label={t('arphoto_pruk_in_ar')}
        aria-describedby="arphoto-move-hint"
        onKeyDown={onStickerKey}
        style={{
          position: 'absolute',
          right: 30,
          bottom: 210,
          height: 320,
          transform: `translate(${pose.dx}px, ${pose.dy}px) scale(${pose.scale})`,
          transformOrigin: '50% 50%',
          cursor: 'grab',
          touchAction: 'none',
          borderRadius: 24,
        }}
      >
        <img
          ref={stickerRef}
          src={IMG.mascot_pruk}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ display: 'block', height: 320, objectFit: 'contain', animation: 'bob 2.4s ease-in-out infinite' }}
        />
      </div>
      <span id="arphoto-move-hint" className="sr-only">
        {t('arphoto_move_hint')}
      </span>

      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 60,
          top: 200,
          fontSize: 22,
          color: gold,
          animation: 'twinkle 1.6s ease-in-out 0s infinite',
          pointerEvents: 'none',
        }}
      >
        ✦
      </span>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          right: 100,
          top: 300,
          fontSize: 26,
          color: cream,
          animation: 'twinkle 1.6s ease-in-out .5s infinite',
          pointerEvents: 'none',
        }}
      >
        ✦
      </span>
      <span
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 250,
          top: 120,
          fontSize: 20,
          color: gold,
          animation: 'twinkle 1.6s ease-in-out 1s infinite',
          pointerEvents: 'none',
        }}
      >
        ✦
      </span>

      {summary ? (
        <div
          ref={badgeRef}
          style={{
            position: 'absolute',
            left: 30,
            bottom: 176,
            display: 'flex',
            flexDirection: 'column',
            gap: 4,
            padding: '10px 14px',
            borderRadius: 18,
            background: cream,
            color: forest,
            border: `3px solid ${gold}`,
            transform: 'rotate(-4deg)',
            pointerEvents: 'none',
          }}
        >
          <span style={{ fontWeight: 800, fontSize: 18 }}>
            {t('arphoto_explorer_n', { done: summary.stations_passed, total: summary.stations_total })}
          </span>
          <span style={{ fontWeight: 800, fontSize: 13, color: mutedOnCream }}>
            {t('arphoto_season_n', { n: summary.run.season_id })}
          </span>
        </div>
      ) : null}

      {cam.status === 'starting' && !VISUAL_MODE ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: '50%',
            top: 96,
            transform: 'translateX(-50%)',
            padding: '8px 16px',
            borderRadius: 999,
            background: forestA(0.85),
            border: `3px solid ${gold}`,
            color: cream,
            fontWeight: 800,
            fontSize: 16,
            whiteSpace: 'nowrap',
          }}
        >
          {t('arphoto_starting')}
        </div>
      ) : null}
      {cam.status === 'error' && !photoUrl ? (
        <div
          data-camera-card=""
          role="alert"
          style={{
            ...goldRim(28),
            position: 'absolute',
            left: 34,
            right: 34,
            top: 220,
          }}
        >
          <div
            style={{
              ...goldRimInner(24),
              padding: '18px 16px',
              background: cream,
              color: forest,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 10,
              textAlign: 'center',
            }}
          >
            <strong style={{ fontWeight: 800, fontSize: 21 }}>{t('arphoto_camera_off')}</strong>
            <span style={{ fontWeight: 700, fontSize: 16, color: mutedOnCream }}>
              {t(cam.code === 'denied' || cam.code === 'insecure' ? 'arphoto_camera_denied' : 'arphoto_camera_other')}
            </span>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              style={{ ...cardBtn(primaryButton), alignSelf: 'stretch' }}
            >
              {t('arphoto_pick_photo')}
            </button>
            <button type="button" onClick={retryCamera} style={{ ...cardBtn(secondaryButton), alignSelf: 'stretch' }}>
              {t('arphoto_try_camera')}
            </button>
          </div>
        </div>
      ) : null}
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={onPickPhoto}
        tabIndex={-1}
        aria-hidden="true"
        style={{ display: 'none' }}
      />

      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: BAR_H,
          background: forest,
          borderTop: `3px solid ${gold}`,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-around',
        }}
      >
        <button type="button" aria-label={switchLabel} onClick={switchCamera} style={circleBtn}>
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke={forest}
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M4 12a8 8 0 0 1 14-5M20 12a8 8 0 0 1-14 5M18 3v4h-4M6 21v-4h4" />
          </svg>
        </button>
        <button
          type="button"
          aria-label={t('arphoto_take_photo')}
          onClick={shoot}
          disabled={!hasSource}
          aria-busy={busy || undefined}
          style={{
            position: 'relative',
            width: 96,
            height: 96,
            borderRadius: '50%',
            border: `5px solid ${forest}`,
            background: cream,
            boxShadow: `0 0 0 6px ${gold}`,
            animation: hasSource ? 'pulse 1.4s ease-in-out infinite' : undefined,
            opacity: hasSource ? 1 : 0.5,
          }}
        />
        {/* an <a> in the design: content-box (60 px inside its border) */}
        <button
          type="button"
          aria-label={t('common_share')}
          onClick={share}
          style={{ ...circleBtn, background: gold, border: `3px solid ${cream}`, boxSizing: 'content-box', padding: 0 }}
        >
          <svg
            width="28"
            height="28"
            viewBox="0 0 24 24"
            fill="none"
            stroke={forest}
            strokeWidth="2.4"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M12 3v12M7 8l5-5 5 5M5 14v6h14v-6" />
          </svg>
        </button>
      </div>

      {toast ? (
        <div
          role="status"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            top: 90,
            padding: '14px 16px',
            borderRadius: 20,
            background: cream,
            color: forest,
            border: `3px solid ${gold}`,
            boxShadow: `0 3px 0 ${goldDeep}`,
            fontWeight: 800,
            fontSize: 19,
            textAlign: 'center',
            animation: 'pop .4s cubic-bezier(.3,1.6,.5,1) both',
          }}
        >
          {t(toast === 'saved' ? 'arphoto_saved' : 'arphoto_save_failed')}
        </div>
      ) : null}
    </div>
  );
}

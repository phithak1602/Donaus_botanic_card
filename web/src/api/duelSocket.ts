// Live duel client: one shared Socket.IO connection to namespace /duel (contract: shared/src/api-duel.ts).
//
//   const { conn, emit } = useDuelSocket();            // keeps the connection open while the page is mounted
//   useDuelEvent(DUEL_S2C.turnStart, (e) => …);         // typed server → client events
//   const r = await emit<PickAck>(DUEL_C2S.pick, { match_id, slot });   // ack or { ok:false, error }
//
// The connection is shared by every duel page and lingers a few seconds after the last one unmounts, so moving
// DuelRoom → DuelMatch → DuelOutcome never drops it (a drop would leave the queue / mark us disconnected).
// socket.io-client is loaded only when a duel page opens (like api/rewards.ts). The pseudo event DUEL_CONNECTED
// fires after every (re)connect: pages call match:state / duel:status there.
//
// ?fixture=design / ?visual=1 (lab builds only) use an in-memory server instead (duelSocketFake.ts) that answers
// the same events and plays a scripted match, so every design state can be shown without the API.
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { DUEL_NAMESPACE, type DuelErrorCode } from '@bcq/shared';
import { runtimeConfig } from '@/app/config';
import { FIXTURE_MODE, LAB_ENABLED, VISUAL_MODE } from '@/app/env';

/** fake in-memory server (design fixtures / visual tests); never in a production build without the lab */
export const DUEL_FAKE = LAB_ENABLED && (FIXTURE_MODE || VISUAL_MODE);

export type DuelConn = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'no_session';
export type DuelClientError = DuelErrorCode | 'TIMEOUT' | 'OFFLINE';
export type DuelAckFail = { ok: false; error: DuelClientError; match_id?: number };
/** the ack of a client → server event, or a client-side failure (timeout / no connection) */
export type Ack<T extends object = object> = ({ ok: true } & T) | DuelAckFail;

/** fired (no payload) after every connect and reconnect */
export const DUEL_CONNECTED = '@connected';

type Handler = (payload: any) => void;

/** what the manager needs from a transport (socket.io or the fake) */
export interface DuelTransport {
  emit(event: string, payload: unknown, timeoutMs: number): Promise<unknown>;
  close(): void;
}

const LINGER_MS = 8_000;
const ACK_TIMEOUT_MS = 8_000;

class DuelSocketManager {
  conn: DuelConn = 'idle';
  private handlers = new Map<string, Set<Handler>>();
  private connListeners = new Set<() => void>();
  private transport: Promise<DuelTransport> | null = null;
  private refs = 0;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;

  private setConn(c: DuelConn) {
    if (this.conn === c) return;
    this.conn = c;
    this.connListeners.forEach((l) => l());
  }

  subscribeConn = (l: () => void) => {
    this.connListeners.add(l);
    return () => this.connListeners.delete(l);
  };

  getConn = () => this.conn;

  /** keep the connection open; returns the release function */
  retain = () => {
    this.refs += 1;
    if (this.closeTimer) clearTimeout(this.closeTimer);
    this.closeTimer = null;
    this.open();
    return () => {
      this.refs = Math.max(0, this.refs - 1);
      if (this.refs === 0) this.closeTimer = setTimeout(() => this.close(), LINGER_MS);
    };
  };

  /** try again after NO_SESSION (e.g. after signing in) */
  reset() {
    this.close();
    if (this.refs > 0) this.open();
  }

  dispatch = (event: string, payload?: unknown) => {
    this.handlers.get(event)?.forEach((h) => {
      try {
        h(payload);
      } catch (err) {
        console.error('duel handler failed', event, err);
      }
    });
  };

  on(event: string, h: Handler) {
    let set = this.handlers.get(event);
    if (!set) this.handlers.set(event, (set = new Set()));
    set.add(h);
    return () => {
      set!.delete(h);
    };
  }

  private open() {
    if (this.transport) return;
    this.setConn('connecting');
    this.transport = DUEL_FAKE ? this.openFake() : this.openSocket();
    this.transport.catch(() => {
      this.transport = null;
      this.setConn('reconnecting');
    });
  }

  private async openFake(): Promise<DuelTransport> {
    const { FakeDuelServer } = await import('./duelSocketFake');
    const fake = new FakeDuelServer(this.dispatch);
    this.setConn('connected');
    setTimeout(() => this.dispatch(DUEL_CONNECTED), 0);
    return fake;
  }

  private async openSocket(): Promise<DuelTransport> {
    const { io } = await import('socket.io-client');
    const cfg = runtimeConfig();
    const origin = cfg.socketUrl.replace(/\/$/, '');
    const socket = io(origin + DUEL_NAMESPACE, { path: cfg.socketPath, withCredentials: true, reconnectionDelayMax: 4000 });
    socket.on('connect', () => {
      this.setConn('connected');
      this.dispatch(DUEL_CONNECTED);
    });
    socket.on('disconnect', (reason) => {
      // the server dropped us on purpose: socket.io does not retry by itself then
      if (reason === 'io server disconnect') socket.connect();
      if (this.conn !== 'no_session') this.setConn('reconnecting');
    });
    socket.on('connect_error', (err) => {
      if (err?.message === 'NO_SESSION') {
        this.setConn('no_session');
        socket.disconnect();
        return;
      }
      this.setConn('reconnecting');
    });
    socket.onAny((event: string, payload: unknown) => this.dispatch(event, payload));
    return {
      emit: (event, payload, timeoutMs) =>
        new Promise((resolve) => {
          socket.timeout(timeoutMs).emit(event, payload ?? {}, (err: unknown, res: unknown) => {
            resolve(err ? { ok: false, error: socket.connected ? 'TIMEOUT' : 'OFFLINE' } : res);
          });
        }),
      close: () => {
        socket.removeAllListeners();
        socket.disconnect();
      },
    };
  }

  private close() {
    const t = this.transport;
    this.transport = null;
    this.closeTimer = null;
    t?.then((x) => x.close()).catch(() => undefined);
    this.setConn('idle');
  }

  emit = async <T extends object = object>(event: string, payload?: unknown, timeoutMs = ACK_TIMEOUT_MS): Promise<Ack<T>> => {
    if (this.conn === 'no_session') return { ok: false, error: 'NO_SESSION' };
    if (!this.transport) this.open();
    try {
      const t = await this.transport!;
      const res = (await t.emit(event, payload, timeoutMs)) as Ack<T> | null;
      return res && typeof res === 'object' && 'ok' in res ? res : { ok: false, error: 'SERVER_ERROR' };
    } catch {
      return { ok: false, error: 'OFFLINE' };
    }
  };
}

export const duelSocket = new DuelSocketManager();

/** Keeps the /duel connection open while mounted. conn = connection state for banners. */
export function useDuelSocket() {
  const conn = useSyncExternalStore(duelSocket.subscribeConn, duelSocket.getConn, duelSocket.getConn);
  useEffect(() => duelSocket.retain(), []);
  return { conn, emit: duelSocket.emit };
}

/** Subscribe to a server → client event (or DUEL_CONNECTED) while mounted; the latest handler is always called. */
export function useDuelEvent<T = any>(event: string, fn: (payload: T) => void) {
  const ref = useRef(fn);
  useEffect(() => {
    ref.current = fn;
  });
  useEffect(() => duelSocket.on(event, (p) => ref.current(p)), [event]);
}

// ── server clock ───────────────────────────────────────────────────────────────────────────

/** ms to add to Date.now() to get the server's clock, from an event's server_now (countdowns never trust the phone clock) */
export const clockOffset = (serverNow: string | null | undefined) => {
  const s = serverNow ? Date.parse(serverNow) : NaN;
  return Number.isFinite(s) ? s - Date.now() : 0;
};

/** a server ISO time → the same moment on this phone's clock (ms) */
export const toLocal = (iso: string | null | undefined, offset: number) => {
  const s = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(s) ? s - offset : null;
};

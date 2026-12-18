// One scanned / typed / mock code → POST /checkins → the station or plant-sign page (or the error page).
// Shared by the Scanner (camera, typed code) and the map's station card ("จำลองสแกนจุด N", mock mode only).
import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { playSound } from '@/games/_shared/sound';
import { parseQr } from '@bcq/shared';
import { useCheckin } from '@/api/walk';
import { usePublicSettings } from '@/api/settings';
import { P, R } from '@/app/paths';
import { checkinErrorRoute, duelRoomCode, locationErrorRoute, type ScanState } from './route';
import { locateForCheckin, type CheckinFix } from './locate';

/** the same code is ignored for this long after it was sent (camera reads a code many times a second) */
const REPEAT_MS = 4000;

export type ScanStatus = 'idle' | 'checking' | 'failed' | 'wrong';

export interface WrongStation {
  scanned: number;
  chosen: number;
}

export function useScanSubmit(chosenStation: number | null = null) {
  const nav = useNavigate();
  const checkin = useCheckin();
  const zoneOn = usePublicSettings().data?.play_zone?.enabled;
  const [status, setStatus] = useState<ScanStatus>('idle');
  const [wrong, setWrong] = useState<WrongStation | null>(null);
  const busy = useRef(false);
  const last = useRef({ text: '', at: 0 });

  const submit = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text || busy.current) return;
      const now = Date.now();
      if (text === last.current.text && now - last.current.at < REPEAT_MS) return;
      last.current = { text, at: now };
      // a friend's duel-room QR (<base>/duel/room?code=NNNN): open the room instead of checking in
      const room = duelRoomCode(text);
      if (room) return void nav(`${R.DuelRoom}?code=${room}`);
      const parsed = parseQr(text);
      const stationId = parsed.kind === 'station' ? parsed.stationId : null;
      if (chosenStation != null && stationId != null && stationId !== chosenStation) {
        playSound('error');
        setWrong({ scanned: stationId, chosen: chosenStation });
        setStatus('wrong');
        return;
      }
      busy.current = true;
      playSound('scan');
      setWrong(null);
      setStatus('checking');
      const send = (fix: CheckinFix | null) =>
        checkin.mutate(fix ? { qr: text, ...fix } : { qr: text }, {
          onSuccess: (r) => {
            playSound('success');
            const state: ScanState = { checkin: r };
            if (r.kind === 'station') nav(P.station(r.station_id), { state });
            else nav(P.sign(r.plant_id), { state });
          },
          onError: (e) => {
            busy.current = false;
            const to = checkinErrorRoute(e, stationId);
            if (to) nav(to);
            else {
              playSound('error');
              setStatus('failed');
            }
          },
        });
      if (stationId == null || zoneOn === false) return send(null);
      void locateForCheckin().then((r) => {
        if (r.ok) return send(r.fix);
        busy.current = false;
        setStatus('idle');
        nav(locationErrorRoute(r.reason, stationId));
      });
    },
    [checkin, nav, zoneOn, chosenStation],
  );

  return { submit, status, wrong };
}

// One scanned / typed / mock code → POST /checkins → the station or plant-sign page (or the error page).
// Shared by the Scanner (camera, typed code) and the map's station card ("จำลองสแกนจุด N", mock mode only).
import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { playSound } from '@/games/_shared/sound';
import { useCheckin } from '@/api/walk';
import { P, R } from '@/app/paths';
import { checkinErrorRoute, duelRoomCode, type ScanState } from './route';

/** the same code is ignored for this long after it was sent (camera reads a code many times a second) */
const REPEAT_MS = 4000;

export type ScanStatus = 'idle' | 'checking' | 'failed';

export function useScanSubmit() {
  const nav = useNavigate();
  const checkin = useCheckin();
  const [status, setStatus] = useState<ScanStatus>('idle');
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
      busy.current = true;
      playSound('scan');
      setStatus('checking');
      checkin.mutate(text, {
        onSuccess: (r) => {
          playSound('success');
          const state: ScanState = { checkin: r };
          if (r.kind === 'station') nav(P.station(r.station_id), { state });
          else nav(P.sign(r.plant_id), { state });
        },
        onError: (e) => {
          busy.current = false;
          const to = checkinErrorRoute(e);
          if (to) nav(to);
          else {
            playSound('error');
            setStatus('failed');
          }
        },
      });
    },
    [checkin, nav],
  );

  return { submit, status };
}

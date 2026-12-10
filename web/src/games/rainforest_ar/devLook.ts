// Game Lab dev aid (not a game rule): /lab/rainforest_ar?dragLook=1 plays without camera and gyro, looking around
// by dragging (desktop has no gyro). Only in builds with the Lab enabled and only under /lab/. In the real game a
// device without gyro always goes to the fallback game (docs/05).
import { LAB_ENABLED } from '@/app/env';

export function dragLookEnabled(): boolean {
  if (!LAB_ENABLED || typeof location === 'undefined') return false;
  return location.pathname.startsWith('/lab/') && new URLSearchParams(location.search).get('dragLook') === '1';
}

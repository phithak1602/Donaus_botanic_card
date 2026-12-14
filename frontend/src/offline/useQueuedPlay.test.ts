import { describe, expect, it } from 'vitest';
import { queuedStatus } from './useQueuedPlay';
import type { QueuedPlay } from './queue';

const base: QueuedPlay = { id: 'a', path: '/plays', body: {}, created_at: 0, tries: 0 };

describe('queuedStatus', () => {
  it('waiting → sent / refused', () => {
    expect(queuedStatus(undefined).status).toBe('missing');
    expect(queuedStatus(base).status).toBe('waiting');
    expect(queuedStatus({ ...base, last_error: '502' }).status).toBe('waiting');
    const sent = queuedStatus({ ...base, result: { play_id: 1, step: 8 } });
    expect(sent.status).toBe('sent');
    const refused = queuedStatus({ ...base, result: { error: { code: 'CHECKIN_EXPIRED' } } });
    expect(refused).toMatchObject({ status: 'refused', error: { code: 'CHECKIN_EXPIRED' } });
  });
});

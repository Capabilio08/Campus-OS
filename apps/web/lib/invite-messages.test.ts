import { describe, expect, it } from 'vitest';
import { inviteMessage } from './invite-messages';

describe('inviteMessage', () => {
  it('maps every API outcome to a plain message', () => {
    expect(inviteMessage(201).kind).toBe('ok');
    for (const s of [400, 403, 409, 0, 500]) expect(inviteMessage(s).kind).toBe('error');
    expect(inviteMessage(409).text).toMatch(/already has an account/);
    expect(inviteMessage(0).text).toMatch(/not reachable/);
  });
});

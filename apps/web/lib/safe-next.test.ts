import { describe, expect, it } from 'vitest';
import { safeNext } from './safe-next';

describe('safeNext', () => {
  it('allows same-site paths', () => {
    expect(safeNext('/set-password')).toBe('/set-password');
    expect(safeNext('/app/students?x=1')).toBe('/app/students?x=1');
  });
  it('falls back for anything that could leave the site', () => {
    for (const bad of ['https://evil.com', '//evil.com', '/\\evil.com', 'javascript:alert(1)', '', null, undefined]) {
      expect(safeNext(bad as string | null | undefined, '/app')).toBe('/app');
    }
  });
});

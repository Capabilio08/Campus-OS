import { describe, expect, it } from 'vitest';
import { MODULES, countByStatus, modulesByArea } from './modules';

describe('module registry', () => {
  it('covers all 28 modules with unique ids and routes', () => {
    expect(MODULES).toHaveLength(28);
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(28);
    expect(new Set(MODULES.map((m) => m.href)).size).toBe(28);
  });
  it('gives every module a summary and at least two scope points', () => {
    for (const m of MODULES) {
      expect(m.summary.length, m.id).toBeGreaterThan(10);
      expect(m.scope.length, m.id).toBeGreaterThanOrEqual(2);
    }
  });
  it('groups every module under exactly one area', () => {
    const grouped = modulesByArea().flatMap((g) => g.modules);
    expect(grouped).toHaveLength(28);
  });
  it('counts statuses without losing any module', () => {
    const c = countByStatus();
    expect(c.live + c.backend + c.planned).toBe(28);
  });
});

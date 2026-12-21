import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, attendancePercent, attendanceStanding, cgpa, cgpaToPercent, courseOutcome, describe as explain, gradeFor, internalMarks, rulesSchema, semesterOutcome, type Rules } from '../src/modules/rules/engine';

const R = DEFAULT_RULES;
const withRules = (over: Partial<Rules>): Rules => ({ ...R, ...over });

describe('the default rules', () => {
  it('are valid and read back in plain words', () => {
    expect(rulesSchema.safeParse(R).success).toBe(true);
    const words = explain(R).join(' ');
    expect(words).toContain('at least 75%'); expect(words).toContain('between 65% and 75% can be condoned'); expect(words).toContain('O from 90% (10)'); expect(words).toContain('(CGPA − 0.75) × 10');
  });
  it('are refused when a grade scale does not make sense', () => {
    const bad = (grades: Rules['grades']) => rulesSchema.safeParse({ ...R, grades });
    expect(bad([{ min: 90, grade: 'A', points: 10 }, { min: 50, grade: 'B', points: 6 }]).success).toBe(false); // no grade starts at 0
    expect(bad([{ min: 50, grade: 'A', points: 10 }, { min: 50, grade: 'B', points: 6 }, { min: 0, grade: 'F', points: 0 }]).success).toBe(false); // two start at 50
    expect(bad([{ min: 50, grade: 'A', points: 6 }, { min: 0, grade: 'F', points: 9 }]).success).toBe(false); // a lower mark earns more
    expect(bad([{ min: 50, grade: 'A', points: 6 }, { min: 20, grade: 'a', points: 3 }, { min: 0, grade: 'F', points: 0 }]).success).toBe(false); // letter used twice
    expect(rulesSchema.safeParse({ ...R, attendance: { ...R.attendance, condonationFloor: 80 } }).success).toBe(false);
    expect(rulesSchema.safeParse({ ...R, internal: { ...R.internal, internalMax: 150 }, external: { max: 100 } }).success).toBe(false);
  });
});

describe('attendance', () => {
  it('is attended over held, and nothing until a class is held', () => {
    expect(attendancePercent(30, 40)).toBe(75); expect(attendancePercent(31, 37)).toBe(83.8); expect(attendancePercent(0, 0)).toBeNull();
  });
  it('is ok at the minimum, condonable in the band, detained below it', () => {
    expect([75, 74.9, 65, 64.9, null].map((p) => attendanceStanding(R, p))).toEqual(['ok', 'condonable', 'condonable', 'detained', 'ok']);
    const noBand = { ...R, attendance: { ...R.attendance, condonationFloor: null } };
    expect(attendanceStanding(noBand, 70)).toBe('detained');
    expect(attendanceStanding({ ...R, attendance: { ...R.attendance, minimumPercent: 80 } }, 78)).toBe('condonable');
  });
});

describe('internal marks', () => {
  it('scale two mid-term tests by the chosen method', () => {
    const m = (theoryMethod: Rules['internal']['theoryMethod'], higherWeight = 75) => internalMarks({ ...R, internal: { ...R.internal, theoryMethod, higherWeight } }, false, 20, 10, null);
    expect(m('average')).toBe(18); expect(m('best_of_two')).toBe(24); expect(m('best_weighted')).toBe(21); expect(m('best_weighted', 50)).toBe(18);
  });
  it('match what the college always did: two mids out of 25 scaled to 30, a lab mark as it is', () => {
    expect(internalMarks(R, false, 25, 25, null)).toBe(30); expect(internalMarks(R, false, 18, 21, null)).toBe(23.4); expect(internalMarks(R, true, null, null, 27)).toBe(27);
  });
  it('wait until every mark is in, and respect other maxima', () => {
    expect(internalMarks(R, false, 20, null, null)).toBeNull(); expect(internalMarks(R, true, 20, 20, null)).toBeNull();
    expect(internalMarks({ ...R, internal: { ...R.internal, labMax: 50, internalMax: 25 } }, true, null, null, 40)).toBe(20);
  });
});

describe('a course result', () => {
  it('adds internal and end-semester marks and finds the grade', () => {
    expect(courseOutcome(R, 24, 50)).toMatchObject({ total: 74, totalMax: 100, percent: 74, grade: 'A', points: 8, passed: true });
    expect(courseOutcome(R, 29, 66)).toMatchObject({ grade: 'O', points: 10, passed: true });
  });
  it('fails on the end-semester minimum even when the total is enough', () => {
    const o = courseOutcome(R, 29, 24); // 53 overall, but 24 is below 35% of 70 (24.5)
    expect(o).toMatchObject({ passed: false, grade: 'F', points: 0, percent: 53 }); expect(o.reasons[0]).toContain('End-semester marks are below 35%');
  });
  it('passes at exactly the boundaries', () => {
    expect(courseOutcome(R, 12, 28)).toMatchObject({ percent: 40, passed: true, grade: 'C', points: 5 });
    expect(courseOutcome(R, 11, 28).passed).toBe(false); // 39
  });
  it('can ask for a minimum in internals and use any grade scale', () => {
    const strict = withRules({ pass: { ...R.pass, minInternalPercent: 40 } });
    expect(courseOutcome(strict, 10, 60)).toMatchObject({ passed: false }); expect(courseOutcome(strict, 10, 60).reasons[0]).toContain('Internal marks are below 40%');
    const ten = withRules({ grades: [{ min: 85, grade: 'S', points: 10 }, { min: 40, grade: 'P', points: 5 }, { min: 0, grade: 'U', points: 0 }] });
    expect(gradeFor(ten, 85)).toEqual({ grade: 'S', points: 10 }); expect(gradeFor(ten, 84.9)).toEqual({ grade: 'P', points: 5 }); expect(courseOutcome(ten, 5, 20).grade).toBe('U');
  });
});

describe('SGPA, CGPA and percentage', () => {
  const lines = [{ credits: 3, points: 9, passed: true }, { credits: 4, points: 8, passed: true }, { credits: 3, points: 0, passed: false }];
  it('weights grade points by credits, over registered or earned credits', () => {
    expect(semesterOutcome(R, lines)).toEqual({ sgpa: 5.9, creditsRegistered: 10, creditsEarned: 7, result: 'pass_with_backlog' });
    expect(semesterOutcome(withRules({ sgpa: { creditBasis: 'earned' } }), lines).sgpa).toBe(8.43);
  });
  it('says pass, backlog or fail for the semester', () => {
    expect(semesterOutcome(R, lines.slice(0, 2)).result).toBe('pass'); expect(semesterOutcome(R, [lines[2]!]).result).toBe('fail'); expect(semesterOutcome(R, []).sgpa).toBe(0);
  });
  it('weights each semester by its credits', () => {
    expect(cgpa(R, [{ sgpa: 8, creditsRegistered: 20, creditsEarned: 20 }, { sgpa: 6, creditsRegistered: 10, creditsEarned: 10 }])).toBe(7.33); expect(cgpa(R, [])).toBeNull();
  });
  it('turns a CGPA into the percentage the university quotes', () => {
    expect(cgpaToPercent(R, 8)).toBe(72.5); expect(cgpaToPercent({ ...R, percentage: { offset: 0, multiplier: 9.5 } }, 8)).toBe(76); expect(cgpaToPercent(R, 0.5)).toBe(0);
  });
});

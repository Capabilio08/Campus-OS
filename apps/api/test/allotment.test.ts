import { describe, expect, it } from 'vitest';
import { allot } from '../src/modules/admissions/allotment';

describe('allot', () => {
  it('gives seats to the top of the merit order and waitlists the rest', () => {
    const r = allot(['a', 'b', 'c', 'd'], 2);
    expect(r.allotted).toEqual(['a', 'b']);
    expect(r.waitlist).toEqual(['c', 'd']);
  });
  it('waitlists everyone when no seat is left', () => {
    expect(allot(['a', 'b'], 0)).toEqual({ allotted: [], waitlist: ['a', 'b'] });
  });
  it('allots everyone when there are more seats than candidates', () => {
    expect(allot(['a'], 5)).toEqual({ allotted: ['a'], waitlist: [] });
  });
  it('does not modify its input and never trusts a bad seat count', () => {
    const people = ['a', 'b']; allot(people, 1);
    expect(people).toEqual(['a', 'b']);
    expect(allot(people, -3).allotted).toEqual([]);
    expect(allot(people, 1.9).allotted).toEqual(['a']);
  });
});

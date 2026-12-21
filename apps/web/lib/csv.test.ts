import { describe, expect, it } from 'vitest';
import { CURRICULUM_TEMPLATE, curriculumRows } from './csv';

describe('curriculumRows', () => {
  it('reads the branch column so one file can fill every branch', () => {
    const r = curriculumRows('branch,semester,code,title,credits\nBCSE,1,MA101,Maths,4\nbece,2,EC201,Circuits,3\n');
    expect('rows' in r && r.rows).toEqual([
      expect.objectContaining({ branch: 'BCSE', semester: 1, code: 'MA101', title: 'Maths', credits: 4 }),
      expect.objectContaining({ branch: 'bece', semester: 2, code: 'EC201' }),
    ]);
  });
  it('still accepts a file with no branch column, for a single-branch upload', () => {
    const r = curriculumRows('semester,code\n1,MA101\n');
    expect('rows' in r && r.rows[0]).toMatchObject({ semester: 1, code: 'MA101', branch: undefined });
  });
  it('points at the bad line', () => {
    expect(curriculumRows('semester,code\nfirst,MA101\n')).toEqual({ error: 'Line 2: semester must be a whole number.' });
    expect(curriculumRows('code\nMA101\n')).toMatchObject({ error: expect.stringContaining('semester') });
  });
  it('ships a template that parses', () => {
    const r = curriculumRows(CURRICULUM_TEMPLATE);
    expect('rows' in r && r.rows.map((x) => x.branch)).toEqual(['BCSE', 'BCSE', 'BECE', 'BECE', 'BCSE']);
  });
});

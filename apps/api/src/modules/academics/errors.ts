export type AcademicsErrorCode = 'not_found' | 'invalid' | 'conflict' | 'forbidden';
export class AcademicsError extends Error {
  constructor(message: string, readonly code: AcademicsErrorCode) { super(message); }
}

import { BadRequestException, ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { ZodError } from 'zod';
import { AdmissionError } from './modules/admissions/service';
import { AcademicsError } from './modules/academics/errors';
import { ProfileError } from './modules/students/profile';
import { DocumentError } from './modules/documents/service';

/** Translates domain and validation errors into HTTP errors; anything else is rethrown (500, logged). */
export function toHttpError(err: unknown): never {
  if (err instanceof ZodError) throw new BadRequestException(err.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  if (err instanceof AdmissionError) {
    if (err.code === 'not_found') throw new NotFoundException(err.message);
    if (err.code === 'conflict' || err.code === 'duplicate') throw new ConflictException(err.message);
    throw new BadRequestException(err.message);
  }
  if (err instanceof ProfileError) throw err.code === 'not_found' ? new NotFoundException(err.message) : new BadRequestException(err.message);
  if (err instanceof AcademicsError) {
    if (err.code === 'not_found') throw new NotFoundException(err.message);
    if (err.code === 'conflict') throw new ConflictException(err.message);
    if (err.code === 'forbidden') throw new ForbiddenException(err.message);
    throw new BadRequestException(err.message);
  }
  if (err instanceof DocumentError) {
    if (err.code === 'not_found') throw new NotFoundException(err.message);
    if (err.code === 'conflict') throw new ConflictException(err.message);
    throw new BadRequestException(err.message);
  }
  if (err instanceof Error && /duplicate key value violates unique constraint/i.test(err.message)) {
    throw new ConflictException('That already exists');
  }
  throw err;
}

import { Prisma } from '@prisma/client';

// Shared "is this a unique-constraint violation (optionally on this
// specific field)" check -- several services need to catch a race that
// slips past an optimistic pre-check (a slug/name collision, a duplicate
// join) and report it as a clean 409 instead of a raw 500.
export function isUniqueConstraintViolation(error: unknown, field?: string): boolean {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') {
    return false;
  }
  if (!field) return true;
  return (error.meta?.target as string[] | undefined)?.includes(field) ?? false;
}

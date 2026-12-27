import { BadRequestException } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { z } from 'zod';

export function uniqueOptions(options: string[]) {
  return (
    new Set(options.map((o) => o.trim().normalize('NFC'))).size ===
    options.length
  );
}

export const answerChoices = z
  .array(z.string().trim().min(1))
  .length(4)
  .refine(uniqueOptions, 'Answer choices must be distinct.');

// Run again at publication, including drafts created before this validator existed.
export function checkChoices(options: unknown, index = 0) {
  if (!answerChoices.safeParse(options).success)
    throw new BadRequestException(
      'Question ' + (index + 1) + ' needs four distinct choices.',
    );
}

export function requestSignature(operation: string, payload: object) {
  // Zod has already normalized the accepted fields. Sort object keys but preserve
  // array order, since answer indexes and item positions are significant.
  const serialized = JSON.stringify(
    payload,
    (_key: string, value: unknown): unknown => {
      if (typeof value !== 'object' || !value || Array.isArray(value))
        return value;
      const record = value as Record<string, unknown>;
      return Object.fromEntries(
        Object.keys(record)
          .sort()
          .map((k) => [k, record[k]]),
      );
    },
  );
  return createHash('sha256')
    .update(operation + '\n' + serialized)
    .digest('hex');
}

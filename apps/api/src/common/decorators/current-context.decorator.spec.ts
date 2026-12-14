import { describe, expect, it } from 'vitest';
import type { Request } from 'express';

import { resolveCorrelationId, uuidv7 } from './current-context.decorator';

describe('correlation IDs', () => {
  it('generates a valid UUID v7', () => {
    const correlationId = uuidv7();

    expect(correlationId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it('preserves a valid UUID header', () => {
    const correlationId = '01a1e3d6-f687-7560-a455-86a63d4c03c1';
    const request = {
      headers: { 'x-correlation-id': correlationId },
    } as Request;

    expect(resolveCorrelationId(request)).toBe(correlationId);
  });

  it('replaces a malformed UUID header with a valid UUID v7', () => {
    const request = {
      headers: { 'x-correlation-id': '01a1e3d8-0762-7735-952e-198bdcb38cdd4' },
    } as Request;

    expect(resolveCorrelationId(request)).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });
});

import { describe, it, expect } from 'vitest';
import { appendSign, glosses, glossLine } from './signSequence.js';

describe('appendSign', () => {
  it('debounces the same sign in back-to-back windows', () => {
    let s = [];
    s = appendSign(s, 'HELLO', 0);
    s = appendSign(s, 'HELLO', 2500);
    s = appendSign(s, 'HELLO', 5000); // still held: refreshed timestamp keeps debouncing
    expect(glosses(s)).toEqual(['HELLO']);
  });
  it('accepts a repeat after a pause and different signs immediately', () => {
    let s = appendSign([], 'I', 0);
    s = appendSign(s, 'HAPPY', 1000);
    s = appendSign(s, 'HAPPY', 7000);
    expect(glossLine(s)).toBe('I → HAPPY → HAPPY');
  });
});

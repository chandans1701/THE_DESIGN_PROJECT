import { describe, it, expect } from 'vitest';
import { createStabilizer } from './stabilizer.js';

describe('stabilizer', () => {
  it('commits after enough agreeing frames, once', () => {
    const s = createStabilizer({ holdFrames: 3, threshold: 0.5 });
    expect(s.push('HELLO', 0.9)).toBe(null);
    expect(s.push('HELLO', 0.9)).toBe(null);
    expect(s.push('HELLO', 0.9)).toBe('HELLO');
    expect(s.push('HELLO', 0.9)).toBe(null);
  });
  it('ignores low confidence and resets on no hands', () => {
    const s = createStabilizer({ holdFrames: 2, threshold: 0.7 });
    s.push('YES', 0.4); expect(s.push('YES', 0.4)).toBe(null);
    s.push('YES', 0.9); expect(s.push('YES', 0.9)).toBe('YES');
    s.push(null); s.push('YES', 0.9); expect(s.push('YES', 0.9)).toBe('YES');
  });
  it('accepts models without confidence', () => {
    const s = createStabilizer({ holdFrames: 2 });
    s.push('NO', null); expect(s.push('NO', null)).toBe('NO');
  });
});

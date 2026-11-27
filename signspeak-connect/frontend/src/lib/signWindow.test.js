import { describe, it, expect } from 'vitest';
import { createSignWindow } from './signWindow.js';

const run = (w, pattern, dt = 40) => { const out = []; pattern.forEach((h, i) => { const r = w.push({ i }, i * dt, h); if (r) out.push(r); }); return out; };

describe('signWindow', () => {
  it('emits one window per hands-up period', () => {
    const w = createSignWindow({ maxMs: 3000, minMs: 400, gapMs: 200, preMs: 80 });
    const p = [...Array(5).fill(false), ...Array(30).fill(true), ...Array(10).fill(false)];
    const out = run(w, p);
    expect(out.length).toBe(1);
    expect(out[0].length).toBeGreaterThan(30);
  });
  it('caps window length at maxMs', () => {
    const w = createSignWindow({ maxMs: 1000, minMs: 200, gapMs: 200 });
    expect(run(w, Array(100).fill(true)).length).toBeGreaterThanOrEqual(3);
  });
  it('drops very short flickers', () => {
    const w = createSignWindow({ minMs: 600, gapMs: 120 });
    expect(run(w, [true, true, false, false, false, false, false])).toEqual([]);
  });
});

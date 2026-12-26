import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// The Nastaliq face is a Google text subset: a letter missing from it falls back to another font mid-word.
const root = path.resolve(__dirname, '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const URDU = /[\u0600-\u06FF\u0750-\u077F]/u;

describe('Urdu font subset', () => {
  it('covers every Urdu letter the site sets', () => {
    const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
    const param = html.match(/family=Noto\+Nastaliq\+Urdu[^"]*?&text=([^"&]+)/);
    expect(param).toBeTruthy();
    const subset = new Set(decodeURIComponent(param[1]));
    const used = new Set();
    for (const f of walk(path.join(root, 'src')).filter((p) => /\.(jsx?|json)$/.test(p) && !/\.test\./.test(p))) {
      for (const ch of fs.readFileSync(f, 'utf8')) if (URDU.test(ch)) used.add(ch);
    }
    expect(used.size).toBeGreaterThan(20);
    expect([...used].filter((ch) => !subset.has(ch))).toEqual([]);
  });
});

// Font-dependent tests SKIP when the font files are absent. A skip is not a
// pass: see server/assets/fonts/README.md for the manual visual check.
import { describe, it, expect, afterEach } from 'vitest';
import { existsSync } from 'node:fs';
import bidiFactory from 'bidi-js';
import { layoutParagraph } from '../src/services/pdf/bidiLayout.js';
import { FONT_DIR, FONT_FILES } from '../src/services/pdf/unicodeSupport.js';
import { renderSummaryPdf, MAX_PDF_BYTES } from '../src/services/pdf/renderSummaryPdf.js';

const fontsPresent = Object.values(FONT_FILES).every((file) => existsSync(`${FONT_DIR}${file}`));

const layout = (text, width = 1000) => layoutParagraph(text, {
  bidi: bidiFactory(),
  fontFor: (c) => (/\p{Script=Arabic}/u.test(c) ? 'arabic' : 'latin'),
  measure: (piece) => Array.from(piece).length,
  width,
});
const visual = (line) => line.pieces.map((p) => p.text).join('|');

describe('bidirectional line layout', () => {
  it('leaves left-to-right text as a single piece', () => {
    const result = layout('Hello (world) 12');
    expect(result.rtl).toBe(false);
    expect(visual(result.lines[0])).toBe('Hello (world) 12');
  });

  it('places an English name to the left of the Urdu that precedes it logically', () => {
    const result = layout('علی Ali');
    expect(result.rtl).toBe(true);
    const texts = result.lines[0].pieces.map((p) => p.text);
    expect(texts[0]).toBe('Ali');
    // Arabic stays in logical order for the shaper.
    expect(texts.at(-1)).toContain('علی');
  });

  it('keeps Latin and Urdu digits in left-to-right order', () => {
    expect(layout('علی 2026').lines[0].pieces[0].text).toBe('2026');
    const urduDigits = layout('علی ۱۲۳').lines[0].pieces.slice(0, 3).map((p) => p.text);
    expect(urduDigits).toEqual(['۱', '۲', '۳']);
  });

  it('wraps in logical order and breaks an over-long word', () => {
    const wrapped = layout('one two three', 7);
    expect(wrapped.lines.map(visual)).toEqual(['one two', 'three']);
    expect(layout('abcdefgh', 3).lines.map(visual)).toEqual(['abc', 'def', 'gh']);
    expect(layout('').lines).toHaveLength(1);
  });
});

const model = (value) => ({
  title: 'Supplier enquiry summary', reference: 'EQ-20261223-ABC123', statusLabel: 'Pending', statusNote: 'Note.',
  generatedAt: 'now', submittedAt: 'then', notice: 'Notice.',
  sections: [{ heading: 'Service requirements', blocks: [{ label: 'Your message', value }] }],
});

describe('Unicode rendering switch', () => {
  afterEach(() => { delete process.env.PDF_UNICODE_TEXT; });

  it('refuses Urdu when switched off, even if fonts are present', async () => {
    delete process.env.PDF_UNICODE_TEXT;
    await expect(renderSummaryPdf(model('گائیڈ چاہیے'))).rejects.toMatchObject({ status: 422 });
  });

  it.skipIf(fontsPresent)('still refuses Urdu when switched on without fonts', async () => {
    process.env.PDF_UNICODE_TEXT = 'enabled';
    await expect(renderSummaryPdf(model('گائیڈ چاہیے'))).rejects.toMatchObject({ status: 422 });
  });
});

describe.skipIf(!fontsPresent)('Unicode rendering with fonts installed', () => {
  afterEach(() => { delete process.env.PDF_UNICODE_TEXT; });
  const render = (value) => { process.env.PDF_UNICODE_TEXT = 'enabled'; return renderSummaryPdf(model(value)); };

  it.each(['ٹ ڈ ڑ ں ھ ہ ے گائیڈ چاہیے', 'Hunza کے لیے 2 guides (۱۲۳) a@example.com', 'Ḥasan Āzād'])(
    'embeds fonts and stays within limits for %s',
    async (value) => {
      const buffer = await render(value);
      expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
      expect(buffer.toString('latin1')).toContain('/FontFile2');
      expect(buffer.length).toBeLessThanOrEqual(MAX_PDF_BYTES);
    },
  );

  it.each(['Trip 🏔', '漢', 'abc\u202Edef', 'a\u0000b'])('refuses uncovered or unsafe text %j', async (value) => {
    await expect(render(value)).rejects.toMatchObject({ status: 422 });
  });

  it('paginates a long Urdu message within the page limit', async () => {
    const buffer = await render('گائیڈ چاہیے '.repeat(80));
    expect(buffer.length).toBeLessThanOrEqual(MAX_PDF_BYTES);
  });
});

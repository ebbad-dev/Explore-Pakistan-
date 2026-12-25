// Optional Urdu/Arabic and extended-Latin support. It is OFF unless
// PDF_UNICODE_TEXT=enabled, the four font files are present and the two
// libraries are installed. Anything missing keeps the previous behaviour: the
// summary is refused (422), never printed with wrong glyphs.
// See server/assets/fonts/README.md.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { ApiError } from '../../middleware/errorHandler.js';
import { UNSUPPORTED_TEXT_MESSAGE } from './textSupport.js';
import { layoutParagraph } from './bidiLayout.js';

export const FONT_DIR = fileURLToPath(new URL('../../../assets/fonts/', import.meta.url));
export const FONT_FILES = {
  'latin-regular': 'NotoSans-Regular.ttf',
  'latin-bold': 'NotoSans-Bold.ttf',
  'arabic-regular': 'NotoNaskhArabic-Regular.ttf',
  'arabic-bold': 'NotoNaskhArabic-Bold.ttf',
};

const ARABIC = /\p{Script=Arabic}/u;
const ALLOWED_INVISIBLE = /^[\n\u200C\u200D\u200E\u200F\u061C]$/u;
// Control characters, and the embedding/override/isolate characters that can
// visually reorder text to mislead a reader.
const FORBIDDEN = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/u;

const unsupported = () => new ApiError(422, UNSUPPORTED_TEXT_MESSAGE);

async function load() {
  const [bidiModule, fontkit] = await Promise.all([import('bidi-js'), import('fontkit')]);
  const create = fontkit.create ?? fontkit.default.create;
  const bidi = bidiModule.default();

  const fonts = {};
  for (const [key, file] of Object.entries(FONT_FILES)) {
    const data = await readFile(`${FONT_DIR}${file}`);
    fonts[key] = { data, font: create(data) };
  }

  const covers = (family, char) => ['regular', 'bold']
    .every((weight) => fonts[`${family}-${weight}`].font.hasGlyphForCodePoint(char.codePointAt(0)));

  // Returns 'latin' or 'arabic', or null when neither family can print it.
  const familyFor = (char) => {
    const order = ARABIC.test(char) ? ['arabic', 'latin'] : ['latin', 'arabic'];
    return order.find((family) => covers(family, char)) ?? null;
  };

  return {
    assertCovered(text) {
      if (FORBIDDEN.test(text)) throw unsupported();
      for (const char of text) {
        if (!ALLOWED_INVISIBLE.test(char) && !familyFor(char)) throw unsupported();
      }
    },
    register(doc) {
      for (const [key, { data }] of Object.entries(fonts)) doc.registerFont(key, data);
    },
    /**
     * Draws `text` at doc.y inside [left, left + width], starting new pages as
     * needed. Right-to-left paragraphs are right-aligned.
     */
    draw(doc, text, { left, width, bottom, size, color, weight }) {
      const metrics = [fonts[`latin-${weight}`].font, fonts[`arabic-${weight}`].font];
      const ascent = Math.max(...metrics.map((f) => f.ascent / f.unitsPerEm)) * size;
      const descent = Math.max(...metrics.map((f) => -f.descent / f.unitsPerEm)) * size;
      const lineHeight = ascent + descent + 2;
      const measure = (piece, family) => doc.font(`${family}-${weight}`).fontSize(size).widthOfString(piece, { features: [] });
      const fontFor = (char) => familyFor(char) ?? 'latin'; // only invisible marks reach the fallback

      for (const paragraph of text.split('\n')) {
        const { rtl, lines } = layoutParagraph(paragraph, { bidi, fontFor, measure, width });
        for (const line of lines) {
          if (doc.y + lineHeight > bottom()) doc.addPage();
          const top = doc.y;
          let x = rtl ? left + width - line.width : left;
          for (const piece of line.pieces) {
            doc.font(`${piece.font}-${weight}`).fontSize(size).fillColor(color)
              .text(piece.text, x, top + ascent, { lineBreak: false, features: [], baseline: 'alphabetic' });
            x += piece.width;
          }
          doc.x = left;
          doc.y = top + lineHeight;
        }
      }
    },
  };
}

let cached;

// Returns null when Unicode support is switched off or unavailable.
export async function getUnicodeSupport() {
  if (process.env.PDF_UNICODE_TEXT !== 'enabled') return null;
  try {
    cached ??= await load();
    return cached;
  } catch (err) {
    console.warn(`[pdf] Unicode text is enabled but unavailable (${err.code || err.name}). See server/assets/fonts/README.md.`);
    return null;
  }
}

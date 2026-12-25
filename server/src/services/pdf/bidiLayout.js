// Pure line layout for text that needs right-to-left or mixed-direction drawing.
// No PDF or font code here: the caller supplies the bidi engine, the font
// choice and the width measurement.
//
// Contract with the shaper (fontkit, via PDFKit): a piece that contains any
// Arabic-script character is passed in *logical* order and the shaper reverses
// it. Every other piece is drawn exactly as given, so right-to-left pieces
// without Arabic characters are reversed here.

const ARABIC = /\p{Script=Arabic}/u;
// Characters that stay with the font of the preceding character, so that they
// never split a joined word.
const FOLLOWS_PREVIOUS = /^[\p{M}\s\u200C\u200D\u200E\u200F\u061C]$/u;
const INVISIBLE_MARKS = /[\u200E\u200F\u061C]/g;

const graphemes = (text) => Array.from(new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text), (s) => s.segment);

// `fontFor(char)` returns a font key, or null when no font covers the character.
function itemize(text, levels, fontFor) {
  const items = [];
  let unit = 0;
  let previous = null;
  for (const char of text) {
    const font = previous && FOLLOWS_PREVIOUS.test(char) ? previous : fontFor(char);
    items.push({ char, level: levels[unit], font });
    previous = font;
    unit += char.length;
  }
  return items;
}

function toRuns(items) {
  const runs = [];
  for (const item of items) {
    const last = runs.at(-1);
    if (last && last.level === item.level && last.font === item.font) last.text += item.char;
    else runs.push({ text: item.char, level: item.level, font: item.font });
  }
  return runs;
}

// Unicode Bidirectional Algorithm rule L2, applied to whole runs.
function reorder(runs) {
  const ordered = [...runs];
  const odd = ordered.filter((r) => r.level % 2).map((r) => r.level);
  if (!odd.length) return ordered;
  const lowestOdd = Math.min(...odd);
  for (let level = Math.max(...ordered.map((r) => r.level)); level >= lowestOdd; level -= 1) {
    let start = 0;
    while (start < ordered.length) {
      if (ordered[start].level < level) { start += 1; continue; }
      let end = start;
      while (end < ordered.length && ordered[end].level >= level) end += 1;
      ordered.splice(start, end - start, ...ordered.slice(start, end).reverse());
      start = end;
    }
  }
  return ordered;
}

function toPieces(run, mirror) {
  const text = run.text.replace(INVISIBLE_MARKS, '');
  if (!text) return [];
  if (run.level % 2) {
    const mirrored = Array.from(text, (c) => mirror(c) || c).join('');
    return [{ text: ARABIC.test(mirrored) ? mirrored : graphemes(mirrored).reverse().join(''), font: run.font }];
  }
  // Left-to-right level with Arabic-script digits: draw one at a time so the
  // shaper cannot reverse the number.
  if (ARABIC.test(text)) return graphemes(text).map((g) => ({ text: g, font: run.font }));
  return [{ text, font: run.font }];
}

/**
 * Lays out one paragraph (no newlines).
 * Returns { rtl, lines: [{ width, pieces: [{ text, font, width }] }] } with
 * pieces in visual (left to right) order.
 */
export function layoutParagraph(text, { bidi, fontFor, measure, width }) {
  const { levels, paragraphs } = bidi.getEmbeddingLevels(text);
  const rtl = Boolean((paragraphs[0]?.level ?? 0) % 2);
  const items = itemize(text, levels, fontFor);

  const build = (start, end) => {
    let last = end;
    while (last > start && /\s/.test(items[last - 1].char)) last -= 1;
    const pieces = reorder(toRuns(items.slice(start, last)))
      .flatMap((run) => toPieces(run, (c) => bidi.getMirroredCharacter(c)))
      .map((piece) => ({ ...piece, width: measure(piece.text, piece.font) }));
    return { pieces, width: pieces.reduce((sum, p) => sum + p.width, 0) };
  };
  const fits = (start, end) => build(start, end).width <= width;

  // Token boundaries as indexes into `items`: words and runs of spaces.
  const boundaries = [0];
  for (let i = 1; i < items.length; i += 1) {
    if (/\s/.test(items[i].char) !== /\s/.test(items[i - 1].char)) boundaries.push(i);
  }
  boundaries.push(items.length);

  const lines = [];
  let start = 0;
  let end = 0;
  for (let t = 1; t < boundaries.length; t += 1) {
    const next = boundaries[t];
    if (fits(start, next)) { end = next; continue; }
    if (end > start) {
      lines.push(build(start, end));
      start = end;
      while (start < next && /\s/.test(items[start].char)) start += 1;
      end = start;
    }
    // A single word wider than the line is broken between characters.
    while (start < next && !fits(start, next)) {
      let cut = start + 1;
      while (cut < next && fits(start, cut + 1)) cut += 1;
      lines.push(build(start, cut));
      start = cut;
    }
    end = next;
  }
  if (end > start || !lines.length) lines.push(build(start, end));

  return { rtl, lines };
}

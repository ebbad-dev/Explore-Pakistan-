import PDFDocument from 'pdfkit';
import { ApiError } from '../../middleware/errorHandler.js';
import { isWinAnsi, normalizeText, printableText } from './textSupport.js';
import { getUnicodeSupport } from './unicodeSupport.js';

export const MAX_PDF_PAGES = 8;
export const MAX_PDF_BYTES = 512 * 1024;

const TOO_LARGE_MESSAGE = 'This summary is too long to produce as a PDF. You can still view the enquiry in your account.';
const MARGINS = { top: 56, bottom: 72, left: 56, right: 56 };
const COLORS = { brand: '#0B3D2E', accent: '#B8892E', text: '#1A1A1A', muted: '#4A4A4A' };
const REGULAR = 'Helvetica';
const BOLD = 'Helvetica-Bold';

// Check every string up front, so nothing is drawn from unsupported input.
function printableModel(model, unicode) {
  const check = (value) => {
    const text = normalizeText(value);
    if (isWinAnsi(text) || !unicode) return printableText(text);
    unicode.assertCovered(text);
    return text;
  };
  return {
    title: check(model.title),
    reference: check(model.reference),
    statusLabel: check(model.statusLabel),
    statusNote: check(model.statusNote),
    generatedAt: check(model.generatedAt),
    submittedAt: check(model.submittedAt),
    notice: check(model.notice),
    sections: model.sections.map((section) => ({
      heading: check(section.heading),
      blocks: section.blocks.map((block) => ({ label: check(block.label), value: check(block.value) })),
    })),
  };
}

const needsUnicode = (model) => [
  model.title, model.reference, model.statusLabel, model.statusNote, model.generatedAt, model.submittedAt, model.notice,
  ...model.sections.flatMap((s) => [s.heading, ...s.blocks.flatMap((b) => [b.label, b.value])]),
].some((value) => !isWinAnsi(normalizeText(value)));

function draw(doc, model, unicode) {
  const width = doc.page.width - MARGINS.left - MARGINS.right;
  const root = doc.struct('Document');
  doc.addStructure(root);

  const tagged = (type, content) => root.add(doc.struct(type, content));
  const decorate = (content) => {
    doc.markContent('Artifact', { type: 'Layout' });
    content();
    doc.endMarkedContent();
  };
  // Keeps a heading or label from being stranded at the foot of a page.
  const reserve = (height) => {
    if (doc.y + height > doc.page.height - MARGINS.bottom) doc.addPage();
  };
  const write = (type, text, { font = REGULAR, size = 10.5, color = COLORS.text, gap = 6 } = {}) => {
    // WinAnsi strings keep the original Helvetica layout.
    if (isWinAnsi(text)) {
      tagged(type, () => {
        doc.font(font).fontSize(size).fillColor(color).text(text, MARGINS.left, doc.y, { width, lineGap: 2 });
      });
    } else {
      // Glyphs are placed in visual order, so record the logical text for
      // copy-paste and assistive technology.
      root.add(doc.struct(type, { actual: text }, () => {
        unicode.draw(doc, text, {
          left: MARGINS.left,
          width,
          bottom: () => doc.page.height - MARGINS.bottom,
          size,
          color,
          weight: font === BOLD ? 'bold' : 'regular',
        });
      }));
    }
    doc.y += gap;
  };

  decorate(() => doc.rect(0, 0, doc.page.width, 10).fill(COLORS.brand));
  write('P', 'Explore Pakistan', { font: BOLD, size: 11, color: COLORS.brand, gap: 4 });
  write('H1', model.title, { font: BOLD, size: 22, color: COLORS.brand, gap: 4 });
  write('P', `Reference: ${model.reference}`, { font: BOLD, size: 12, gap: 10 });
  write('P', `Status: ${model.statusLabel}`, { font: BOLD, size: 14, gap: 2 });
  write('P', model.statusNote, { gap: 8 });
  write('P', `Submitted: ${model.submittedAt}\nGenerated: ${model.generatedAt}\nTimes are Pakistan Standard Time.`, { size: 9, color: COLORS.muted, gap: 8 });
  write('P', model.notice, { size: 9.5, color: COLORS.muted, gap: 10 });

  for (const section of model.sections) {
    reserve(90);
    decorate(() => doc.moveTo(MARGINS.left, doc.y).lineTo(MARGINS.left + width, doc.y).lineWidth(1).stroke(COLORS.accent));
    doc.y += 10;
    write('H2', section.heading, { font: BOLD, size: 13, color: COLORS.brand, gap: 8 });
    for (const block of section.blocks) {
      reserve(48);
      write('P', block.label, { font: BOLD, size: 9, color: COLORS.muted, gap: 1 });
      write('P', block.value, { gap: 8 });
    }
  }

  root.end();
}

function drawFooters(doc, reference) {
  const { start, count } = doc.bufferedPageRange();
  for (let index = 0; index < count; index += 1) {
    doc.switchToPage(start + index);
    // Writing below the bottom margin would otherwise append a new page.
    const { bottom } = doc.page.margins;
    doc.page.margins.bottom = 0;
    doc.markContent('Artifact', { type: 'Pagination' });
    doc.font(REGULAR).fontSize(8.5).fillColor(COLORS.muted).text(
      `Explore Pakistan · ${reference} · Page ${index + 1} of ${count}`,
      MARGINS.left,
      doc.page.height - 44,
      { width: doc.page.width - MARGINS.left - MARGINS.right, align: 'center', lineBreak: false },
    );
    doc.endMarkedContent();
    doc.page.margins.bottom = bottom;
  }
}

// Buffers the whole file so a failure can never leave a partial download.
export async function renderSummaryPdf(input) {
  const unicode = needsUnicode(input) ? await getUnicodeSupport() : null;
  const model = printableModel(input, unicode);

  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: MARGINS,
      bufferPages: true,
      pdfVersion: '1.7',
      tagged: true,
      lang: 'en-GB',
      displayTitle: true,
      info: { Title: `${model.title} ${model.reference}`, Author: 'Explore Pakistan' },
    });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('error', reject);
    doc.on('end', () => {
      const buffer = Buffer.concat(chunks);
      if (buffer.length > MAX_PDF_BYTES) reject(new ApiError(422, TOO_LARGE_MESSAGE));
      else resolve(buffer);
    });

    try {
      unicode?.register(doc);
      draw(doc, model, unicode);
      if (doc.bufferedPageRange().count > MAX_PDF_PAGES) throw new ApiError(422, TOO_LARGE_MESSAGE);
      drawFooters(doc, model.reference);
      doc.end();
    } catch (err) {
      reject(err);
    }
  });
}

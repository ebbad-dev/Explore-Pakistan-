import { ApiError } from '../../middleware/errorHandler.js';

// The summary PDF uses the built-in Helvetica faces, which can only encode
// WinAnsi. PDFKit does not fail on anything outside that set — it writes wrong
// or missing glyphs — so every string is checked here before it is drawn.
//
// Other scripts, including Urdu and Arabic, are handled only by the opt-in
// support in unicodeSupport.js. Without it such text is refused rather than
// printed incorrectly.
const WIN_ANSI_EXTRAS = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
const PRINTABLE = new RegExp(`^[\\n\\x20-\\x7E\\xA0-\\xFF${WIN_ANSI_EXTRAS}]*$`);

export const UNSUPPORTED_TEXT_MESSAGE = 'A PDF summary is not available for this enquiry yet because it contains characters '
  + '(for example Urdu or Arabic script, or emoji) that cannot be printed reliably. '
  + 'Your enquiry is unchanged and you can still view it in your account.';

export function normalizeText(value) {
  return String(value ?? '')
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, ' ')
    .replace(/\u00AD/g, '');
}

export const isWinAnsi = (text) => PRINTABLE.test(text);

// Returns the normalized string, or throws. The offending text is never echoed.
export function printableText(value) {
  const text = normalizeText(value);
  if (!PRINTABLE.test(text)) throw new ApiError(422, UNSUPPORTED_TEXT_MESSAGE);
  return text;
}

// Turns user input into a pattern that only ever matches it as a literal substring.
export function escapeRegex(value) {
  return String(value)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // MongoDB rejects a pattern containing a raw NUL byte.
    .replaceAll('\0', '\\x00');
}

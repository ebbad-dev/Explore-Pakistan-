// Turns user input into a pattern that only ever matches it as a literal
// substring. Every user-supplied value that reaches a MongoDB `$regex` must
// pass through here: unescaped, "." is a wildcard, "[" is a query error and
// "(a+)+" is a catastrophic-backtracking risk.
export function escapeRegex(value) {
  return String(value)
    .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // MongoDB rejects a pattern containing a raw NUL byte.
    .replaceAll('\0', '\\x00');
}

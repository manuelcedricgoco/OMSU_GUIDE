// Comparing two long texts word by word costs (words × words) steps; past this, whole texts are marked instead.
const MAX_CELLS = 2_000_000;

/** Splits text into words and the spaces between them, so joining the parts gives the text back. */
const tokens = (text) => String(text ?? '').match(/\s+|[^\s]+/g) ?? [];

function addPart(parts, type, text) {
  const last = parts.at(-1);
  if (last?.type === type) last.text += text;
  else parts.push({ type, text });
}

/**
 * The differences between two texts, in reading order:
 * [{ type: 'same' | 'removed' | 'added', text }].
 */
export function diffWords(before, after) {
  const a = tokens(before);
  const b = tokens(after);
  if (a.length * b.length > MAX_CELLS) {
    return [
      { type: 'removed', text: a.join('') },
      { type: 'added', text: b.join('') },
    ].filter((part) => part.text);
  }

  // lengths[i][j] = words in common between a from i on and b from j on.
  const width = b.length + 1;
  const lengths = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        a[i] === b[j]
          ? lengths[(i + 1) * width + j + 1] + 1
          : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }

  const parts = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      addPart(parts, 'same', a[i]);
      i += 1;
      j += 1;
    } else if (lengths[(i + 1) * width + j] >= lengths[i * width + j + 1]) {
      addPart(parts, 'removed', a[i]);
      i += 1;
    } else {
      addPart(parts, 'added', b[j]);
      j += 1;
    }
  }
  for (; i < a.length; i += 1) addPart(parts, 'removed', a[i]);
  for (; j < b.length; j += 1) addPart(parts, 'added', b[j]);
  return parts;
}

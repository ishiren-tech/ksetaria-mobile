/*
 * "Qurinoa": finding her name in what speech recognition heard, to wake her.
 * Her name is in no dictionary, so it comes back as Corinna, Karina, Kareena,
 * Carino... A heard word counts as her name when it sounds alike: the same
 * consonants once vowels are dropped (q/c to k, and so on) and close enough
 * spelled out. Her name alone is enough; a "Hey" before it is fine too.
 */

/** The words as written, each with a plain form (lowercased, no punctuation) to match on. */
function words(text: string) {
  return text
    .trim()
    .split(/\s+/)
    .map((written) => ({
      written,
      plain: written.toLowerCase().replace(/[^\p{L}\p{N}']/gu, ''),
    }))
    .filter((word) => word.plain);
}

/** How a word sounds, roughly: consonants only, alike ones made one. */
function skeleton(word: string) {
  return word
    .replace(/qu/g, 'k')
    .replace(/[qc]/g, 'k')
    .replace(/ph/g, 'f')
    .replace(/[^a-z]/g, '')
    .replace(/[aeiouyhw]/g, '')
    .replace(/(.)\1+/g, '$1');
}

function distance(a: string, b: string) {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    let previous = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const kept = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, previous + (a[i - 1] === b[j - 1] ? 0 : 1));
      previous = kept;
    }
  }
  return row[b.length];
}

/** Whether a heard word (or two run together) is her name. */
function soundsLike(heard: string, name: string) {
  if (heard.length < 4) return false;
  const closeness = 1 - distance(heard, name) / Math.max(heard.length, name.length);
  if (closeness >= 0.7) return true;
  return skeleton(heard) === skeleton(name) && closeness >= 0.2;
}

export type WakeMatch = {
  /** What was said after her name ("" when only she was called). */
  rest: string;
};

/**
 * Looks for her name in what was heard; returns what came after it, or null
 * when she wasn't called. `names` are her names, lowercased.
 */
export function findWakePhrase(text: string, names: string[]): WakeMatch | null {
  const heard = words(text);
  for (let i = 0; i < heard.length; i += 1) {
    for (const span of [1, 2]) {
      if (i + span > heard.length) continue;
      const candidate = heard
        .slice(i, i + span)
        .map((word) => word.plain)
        .join('');
      if (!names.some((name) => soundsLike(candidate, name))) continue;
      // What came after her name, as it was heard (its case and punctuation kept).
      const rest = heard
        .slice(i + span)
        .map((word) => word.written)
        .join(' ')
        .replace(/^[\s,.!?;:]+/, '')
        .trim();
      return { rest };
    }
  }
  return null;
}

/** Drops a wake phrase from the start of words said to her, if it is there. */
export function withoutWakePhrase(text: string, names: string[]) {
  const match = findWakePhrase(text, names);
  return match ? match.rest : text.trim();
}

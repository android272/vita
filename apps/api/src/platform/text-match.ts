/**
 * Ranking for command match and record search.
 * Exact text, singular/plural folding, and a short edit distance all count.
 * A score of 0 means the text does not match. Callers omit those rows.
 */

const MAX_FUZZY_LENGTH = 64;

export function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Fold a phrase so "recipes" and "recipe" compare equal. */
export function foldPhrase(value: string): string {
  const normalized = normalizeText(value);
  if (normalized === '') {
    return '';
  }
  return normalized
    .split(' ')
    .map((token) => singularizeToken(token))
    .join(' ');
}

export function singularizeToken(token: string): string {
  if (token.length <= 3) {
    return token;
  }
  if (token.endsWith('ies')) {
    return `${token.slice(0, -3)}y`;
  }
  if (/(?:ses|xes|zes|ches|shes)$/.test(token)) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Higher is a closer match. 1000 is exact.
 * 0 means there is no match.
 */
export function scoreText(query: string, text: string): number {
  const q = normalizeText(query);
  const t = normalizeText(text);
  if (q.length === 0 || t.length === 0) {
    return 0;
  }
  if (q === t) {
    return 1000;
  }
  const qFold = foldPhrase(q);
  const tFold = foldPhrase(t);
  if (qFold.length > 0 && qFold === tFold) {
    return 920;
  }
  if (t.startsWith(q)) {
    return 800;
  }
  if (qFold.length > 0 && tFold.startsWith(qFold)) {
    return 760;
  }
  if (t.includes(q) || (qFold.length > 0 && tFold.includes(qFold))) {
    return 700;
  }
  const qTokens = qFold.split(' ').filter((token) => token.length > 0);
  const tTokens = tFold.split(' ').filter((token) => token.length > 0);
  if (qTokens.length > 1 && qTokens.every((token) => tTokens.includes(token))) {
    return 640;
  }
  const whole = fuzzyScore(qFold, tFold);
  if (whole > 0) {
    return whole;
  }
  if (
    qTokens.length > 0 &&
    qTokens.every((token) =>
      tTokens.some(
        (candidate) => token === candidate || fuzzyScore(token, candidate) > 0,
      ),
    )
  ) {
    return 520;
  }
  return 0;
}

/** Best score across the strings a command or a record can match. */
export function bestScore(query: string, texts: readonly string[]): number {
  let best = 0;
  for (const text of texts) {
    const score = scoreText(query, text);
    if (score > best) {
      best = score;
    }
  }
  return best;
}

function fuzzyScore(left: string, right: string): number {
  if (left.length > MAX_FUZZY_LENGTH || right.length > MAX_FUZZY_LENGTH) {
    return 0;
  }
  const limit = fuzzyLimit(Math.min(left.length, right.length));
  if (limit === 0) {
    return 0;
  }
  const distance = levenshteinWithin(left, right, limit);
  if (distance === null || distance === 0) {
    return 0;
  }
  return 400 - distance * 40;
}

function fuzzyLimit(length: number): number {
  if (length <= 3) {
    return 0;
  }
  if (length <= 6) {
    return 1;
  }
  return 2;
}

/** Edit distance, or null when it is greater than `limit`. */
function levenshteinWithin(
  left: string,
  right: string,
  limit: number,
): number | null {
  if (Math.abs(left.length - right.length) > limit) {
    return null;
  }
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    const current = [i];
    let rowBest = current[0] ?? i;
    for (let j = 1; j <= right.length; j += 1) {
      const cost = left[i - 1] === right[j - 1] ? 0 : 1;
      const insert = (current[j - 1] ?? limit) + 1;
      const remove = (previous[j] ?? limit) + 1;
      const replace = (previous[j - 1] ?? limit) + cost;
      const next = Math.min(insert, remove, replace);
      current[j] = next;
      if (next < rowBest) {
        rowBest = next;
      }
    }
    if (rowBest > limit) {
      return null;
    }
    previous = current;
  }
  const distance = previous[right.length];
  if (distance === undefined || distance > limit) {
    return null;
  }
  return distance;
}

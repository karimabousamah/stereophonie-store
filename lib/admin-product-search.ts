/*
 * ADMIN V94.3 — Advanced product directory search.
 *
 * Independent keyword matching.
 * Case and accent insensitive.
 * Common electronics terminology normalization.
 * Numeric and model-number protection.
 * Controlled spelling mistake tolerance.
 *
 * No external API or AI service is required.
 */

export function normalizeAdminProductSearch(value: string): string {
  return value
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()

    // Separate model numbers and measurement units.
    .replace(/(\p{L})(\d)/gu, "$1 $2")
    .replace(/(\d)(\p{L})/gu, "$1 $2")

    // Normalize punctuation while preserving decimal numbers.
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[^\p{L}\p{N}.]+/gu, " ")
    .replace(/\.(?!\d)|(?<!\d)\./g, " ")

    // Common electronics terminology.
    .replace(/\bps\s+(\d+)\b/g, "playstation $1")
    .replace(/\bplay\s+station\b/g, "playstation")
    .replace(/\bpowerbank(s?)\b/g, "power bank$1")
    .replace(/\bwi\s+fi\b/g, "wifi")
    .replace(/\busb\s+c\b/g, "usbc")
    .replace(/\btype\s+c\b/g, "usbc")
    .replace(/\bwatt(?:s)?\b/g, "w")
    .replace(/\bvolt(?:s)?\b/g, "v")
    .replace(/\bamp(?:s|ere|eres)?\b/g, "a")
    .replace(/\bgigabyte(?:s)?\b/g, "gb")
    .replace(/\bterabyte(?:s)?\b/g, "tb")
    .replace(/\bmegabyte(?:s)?\b/g, "mb")
    .replace(/\bmilliamper(?:e|es)\s+hours?\b/g, "mah")
    .replace(/\bbluetooth\b/g, "bluetooth")

    .replace(/\s+/g, " ")
    .trim();
}

function tokenize(value: string): string[] {
  return normalizeAdminProductSearch(value)
    .split(" ")
    .filter(Boolean);
}

/*
 * Allow one missing, extra, replaced or transposed letter.
 * Never apply spelling correction to numeric identifiers.
 */

function oneEditAway(first: string, second: string): boolean {
  if (first === second) return true;

  if (Math.abs(first.length - second.length) > 1) {
    return false;
  }

  if (first.length === second.length) {
    const differences: number[] = [];

    for (let index = 0; index < first.length; index += 1) {
      if (first[index] !== second[index]) {
        differences.push(index);
      }

      if (differences.length > 2) return false;
    }

    if (differences.length === 1) return true;

    if (differences.length === 2) {
      const [a, b] = differences;

      return (
        b === a + 1 &&
        first[a] === second[b] &&
        first[b] === second[a]
      );
    }

    return false;
  }

  const shorter =
    first.length < second.length ? first : second;

  const longer =
    first.length < second.length ? second : first;

  let shortIndex = 0;
  let longIndex = 0;
  let skipped = 0;

  while (
    shortIndex < shorter.length &&
    longIndex < longer.length
  ) {
    if (shorter[shortIndex] === longer[longIndex]) {
      shortIndex += 1;
      longIndex += 1;
    } else {
      skipped += 1;
      longIndex += 1;

      if (skipped > 1) return false;
    }
  }

  return true;
}

function matchesToken(
  query: string,
  candidate: string,
): boolean {
  if (candidate === query) return true;

  /*
   * Numbers are exact.
   * 140 must not accidentally match 240 or 1400.
   */
  if (/\d/u.test(query) || /\d/u.test(candidate)) {
    return false;
  }

  // Short tokens and measurement units remain precise.
  if (query.length < 2) return false;

  // Partial names and model words.
  if (candidate.startsWith(query)) return true;

  // Singular and plural forms.
  if (
    query.endsWith("s") &&
    query.slice(0, -1) === candidate
  ) {
    return true;
  }

  // Useful partial-word matching.
  if (
    query.length >= 4 &&
    candidate.includes(query)
  ) {
    return true;
  }

  /*
   * Typo tolerance for meaningful alphabetical words.
   * Avoid broad fuzzy matching of short words.
   */
  if (
    query.length >= 5 &&
    candidate.length >= 4 &&
    /^\p{L}+$/u.test(query) &&
    /^\p{L}+$/u.test(candidate)
  ) {
    return oneEditAway(query, candidate);
  }

  return false;
}

export function createAdminProductMatcher(rawQuery: string) {
  const terms = [...new Set(tokenize(rawQuery))];

  if (terms.length === 0) {
    return (_value: string) => true;
  }

  return (value: string): boolean => {
    const candidates = [...new Set(tokenize(value))];

    /*
     * Every meaningful search keyword must match.
     * Keywords can appear anywhere and in any order.
     */
    return terms.every((term) =>
      candidates.some((candidate) =>
        matchesToken(term, candidate),
      ),
    );
  };
}

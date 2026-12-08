const BOUNDARY_CHARS = new Set(["_", "-", "/", "\\", " ", "."]);

export type SubsequenceMatch = {
  score: number;
  indices: number[];
};

export type ReactionMatch = {
  score: number;
  nameIndices: number[];
};

/**
 * Scores a single query token as a subsequence of `text` (case-insensitive)
 * and returns both the score and matched character indices.
 */
export function scoreSubsequence(token: string, text: string): SubsequenceMatch | null {
  if (!token) return { score: 0, indices: [] };
  const q = token.toLowerCase();
  const t = text.toLowerCase();

  let qi = 0;
  let score = 0;
  let prevMatch = -2;
  const indices: number[] = [];

  for (let ti = 0; ti < t.length && qi < q.length; ti++) {
    if (t[ti] !== q[qi]) continue;

    let charScore = 4;
    if (ti === 0 || BOUNDARY_CHARS.has(t[ti - 1])) {
      charScore += 8;
    }
    if (ti === prevMatch + 1) {
      charScore += 7;
    } else if (prevMatch >= 0) {
      charScore -= Math.min(4, ti - prevMatch - 1);
    }

    score += charScore;
    indices.push(ti);
    prevMatch = ti;
    qi++;
  }

  if (qi < q.length) return null;

  // Prefer contiguous substring hits and tighter matches
  const exactIdx = t.indexOf(q);
  if (exactIdx >= 0) {
    score += exactIdx === 0 ? 24 : 14;
    // Use the contiguous range for cleaner character highlighting when exact substring exists
    const contiguous: number[] = [];
    for (let k = 0; k < q.length; k++) contiguous.push(exactIdx + k);
    score -= Math.min(10, Math.floor((t.length - q.length) * 0.25));
    return { score, indices: contiguous };
  }

  score -= Math.min(10, Math.floor((t.length - q.length) * 0.25));
  return { score, indices };
}

/**
 * Scores a multi-token query against a reaction's name, subfolder path, and tags.
 * Supports `tag:<name>` or `#<name>` tokens for explicit tag filtering.
 */
export function scoreReaction(
  query: string,
  name: string,
  relDir: string,
  tags: string[] = [],
  rootName = ""
): ReactionMatch | null {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return { score: 0, nameIndices: [] };

  const dirPart = [rootName, relDir].filter(Boolean).join("/");
  const combined = dirPart ? `${dirPart}/${name}` : name;
  let total = 0;
  const matchedNameSet = new Set<number>();

  for (const tok of tokens) {
    if (tok.startsWith("tag:") || tok.startsWith("#")) {
      const tagQuery = tok.startsWith("tag:") ? tok.slice(4) : tok.slice(1);
      if (!tagQuery) {
        if (tags.length === 0) return null;
        total += 6;
        continue;
      }
      let bestTagScore: number | null = null;
      for (const tag of tags) {
        const m = scoreSubsequence(tagQuery, tag);
        if (m !== null && (bestTagScore === null || m.score > bestTagScore)) {
          bestTagScore = m.score;
        }
      }
      if (bestTagScore === null) return null;
      total += bestTagScore + 16;
      continue;
    }

    const nameMatch = scoreSubsequence(tok, name);
    const fullMatch = scoreSubsequence(tok, combined);
    let bestTagScore: number | null = null;
    for (const tag of tags) {
      const m = scoreSubsequence(tok, tag);
      if (m !== null && (bestTagScore === null || m.score > bestTagScore)) {
        bestTagScore = m.score;
      }
    }

    if (nameMatch === null && fullMatch === null && bestTagScore === null) {
      return null;
    }

    let bestTokScore = -Infinity;
    if (nameMatch !== null) {
      bestTokScore = Math.max(bestTokScore, nameMatch.score + 12);
      for (const idx of nameMatch.indices) matchedNameSet.add(idx);
    }
    if (fullMatch !== null) {
      bestTokScore = Math.max(bestTokScore, fullMatch.score);
    }
    if (bestTagScore !== null) {
      bestTokScore = Math.max(bestTokScore, bestTagScore + 8);
    }
    total += bestTokScore;
  }

  return {
    score: total,
    nameIndices: Array.from(matchedNameSet).sort((a, b) => a - b),
  };
}

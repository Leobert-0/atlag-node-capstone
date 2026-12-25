// Counts for the library report and each release. Suggestions are never classes.
const classes = ['CLEAR', 'PARTIAL', 'SEVERE'];
export const labels = [...classes, 'UNASSESSABLE'];
const contexts = ['site', 'camera', 'lighting', 'weather', 'water_context'];
const target = 600;

function tally(rows) {
  const counts = Object.fromEntries(labels.map((label) => [label, 0]));
  for (const row of rows) counts[row.final]++;
  return counts;
}

function groups(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!map.has(value)) map.set(value, []);
    map.get(value).push(row);
  }
  return [...map].sort(([a], [b]) => (a < b ? -1 : 1));
}

// First and second reviewers vary by photo, so chance agreement uses the pooled
// label shares (Fleiss' kappa for two raters).
function agreement(rows) {
  const pairs = rows.filter((r) => r.choices.length >= 2).map((r) => r.choices);
  const votes = Object.fromEntries(labels.map((a) => [a, Object.fromEntries(labels.map((b) => [b, 0]))]));
  const shares = Object.fromEntries(labels.map((label) => [label, 0]));
  let matching = 0;
  for (const [first, second] of pairs) {
    const [a, b] = [first, second].sort((x, y) => labels.indexOf(x) - labels.indexOf(y));
    votes[a][b]++;
    shares[a]++;
    shares[b]++;
    matching += a === b;
  }
  const total = pairs.length;
  const observed = total ? matching / total : null;
  const chance = total ? labels.reduce((sum, label) => sum + (shares[label] / (2 * total)) ** 2, 0) : null;
  return {
    pairs: total,
    matching,
    fraction: observed,
    kappa: total && chance < 1 ? (observed - chance) / (1 - chance) : null,
    votes,
  };
}

export function summarize(rows, collection) {
  const complete = rows.filter((r) => r.final);
  const counts = tally(complete);
  const session = (r) => [r.site, r.deployment, r.session].join(' / ');
  const suggested = rows.filter((r) => r.similar);
  return {
    collection,
    originals: rows.length,
    complete: complete.length,
    pending: {
      unreviewed: rows.filter((r) => !r.choices.length).length,
      one_review: rows.filter((r) => r.choices.length === 1).length,
      disagreement: rows.filter((r) => r.choices.length === 2 && !r.final).length,
    },
    classes: counts,
    remaining_to_target:
      collection === 'study'
        ? Object.fromEntries(classes.map((label) => [label, Math.max(0, target - counts[label])]))
        : null,
    sessions_per_class: Object.fromEntries(
      labels.map((label) => [label, new Set(complete.filter((r) => r.final === label).map(session)).size]),
    ),
    sessions: groups(rows, session).map(([name, members]) => ({
      name,
      originals: members.length,
      complete: members.filter((r) => r.final).length,
    })),
    by_context: Object.fromEntries(
      contexts.map((field) => [
        field,
        groups(complete, (r) => r[field]).map(([value, members]) => ({ value, ...tally(members) })),
      ]),
    ),
    agreement: agreement(rows),
    quality: {
      flagged: rows.filter((r) => r.flags.length).length,
      flagged_with_class: complete.filter((r) => r.flags.length && r.final !== 'UNASSESSABLE').length,
      unassessable: counts.UNASSESSABLE,
    },
    duplicates: {
      suggested: suggested.length,
      related: suggested.filter((r) => r.comparison === 'RELATED').length,
      distinct: suggested.filter((r) => r.comparison === 'DISTINCT').length,
      unreviewed: suggested.filter((r) => !r.comparison).length,
    },
  };
}

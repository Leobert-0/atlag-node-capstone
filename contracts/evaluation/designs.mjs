// Chapter 3 Tables 3.12–3.16 and 3.19. Design 2 uses duty-cycled power.
export const criteria = [
  'cost_php', 'performance', 'reliability', 'load_wh_day', 'maintainability_scalability',
];
const designs = [
  [7275, 2, 3, 0.58, 5],
  [15700, 5, 2, 1.44, 2],
  [8000, 4, 4, 0.71, 4],
];
export const baseline = Object.fromEntries(criteria.map((key, i) => [key, designs[2][i]]));
const primary = [20, 33, 27, 13, 7];
const sensitivity = [
  [10, 9, 8, 7, 6], [6, 7, 8, 9, 10], [6, 8, 10, 7, 9], [9, 7, 10, 8, 6],
  [8, 7, 6, 9, 10], [10, 9, 6, 7, 8], [7, 9, 8, 6, 10], [8, 6, 9, 10, 7],
  [9, 10, 8, 6, 7], [7, 10, 9, 6, 8],
];

export function compareDesigns(values = {}) {
  const inputs = [designs[0], designs[1], criteria.map(key => values[key] ?? baseline[key])];
  // Match the published products by rounding each ratio before weighting.
  // Keep integer hundredths through ranking, including tied totals.
  const normalized = inputs.map(row => row.map((value, i) => {
    const rating = !['cost_php', 'load_wh_day'].includes(criteria[i]);
    if (!Number.isFinite(value) || value <= 0 || (rating && (!Number.isInteger(value) || value > 5))) {
      throw new Error('Invalid ' + criteria[i]);
    }
    if (rating) return value * 20;
    const minimum = Math.min(...inputs.map(design => design[i]));
    return Math.round(100 * minimum / value);
  }));
  function score(weights) {
    const totals = normalized.map(row => row.reduce((sum, n, i) => sum + n * weights[i], 0));
    const order = [...new Set(totals)].sort((a, b) => b - a);
    const ranking = order.map(total => totals.flatMap((n, i) =>
      n === total ? ['D' + (i + 1)] : []).join(' = ')).join(' > ');
    const [first, second] = totals.toSorted((a, b) => b - a);
    return { weights, totals: totals.map(n => n / 100), ranking, margin: (first - second) / 100 };
  }
  return { normalized, main: score(primary), runs: sensitivity.map(score) };
}

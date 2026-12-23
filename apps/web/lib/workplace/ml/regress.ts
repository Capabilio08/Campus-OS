/** Root mean squared error: how far off predictions typically are, in the units of what is predicted. */
export function rmse(actual: readonly number[], predicted: readonly number[]): number {
  if (actual.length === 0 || actual.length !== predicted.length) return Number.POSITIVE_INFINITY;
  const sum = actual.reduce((s, a, i) => s + (a - predicted[i]) ** 2, 0);
  return Math.sqrt(sum / actual.length);
}

/** Ordinary least squares by the normal equations (with a whisper of ridge so a flat column cannot break it). Returns the coefficients, in column order. */
export function ols(x: readonly (readonly number[])[], y: readonly number[]): number[] {
  const k = x[0].length;
  const a = Array.from({ length: k }, (_, i) => Array.from({ length: k + 1 }, (_, j) => (j < k ? x.reduce((s, r) => s + r[i] * r[j], 0) + (i === j ? 1e-8 : 0) : x.reduce((s, r, n) => s + r[i] * y[n], 0))));
  for (let i = 0; i < k; i++) {
    const pivot = a.slice(i).reduce((best, row, n) => (Math.abs(row[i]) > Math.abs(a[best][i]) ? i + n : best), i);
    [a[i], a[pivot]] = [a[pivot], a[i]];
    for (let r = 0; r < k; r++) {
      if (r === i) continue;
      const f = a[r][i] / a[i][i];
      for (let c = i; c <= k; c++) a[r][c] -= f * a[i][c];
    }
  }
  return a.map((row, i) => row[k] / row[i]);
}

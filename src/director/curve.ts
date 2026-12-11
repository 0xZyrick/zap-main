export type V2 = [number, number];
/** Catmull-Rom through the points, u in 0..1 along the whole curve. Pure. */
export function lanePoint(pts: V2[], u: number): V2 {
  const n = pts.length - 1, x = Math.max(0, Math.min(1, u)) * n, i = Math.min(n - 1, Math.floor(x)), t = x - i;
  const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(n, i + 2)];
  const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
  return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
}
export function laneSamples(pts: V2[], count: number): V2[] { return Array.from({ length: count + 1 }, (_, k) => lanePoint(pts, k / count)); }

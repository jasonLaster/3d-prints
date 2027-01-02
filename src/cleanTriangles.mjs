/** Twice the area, squared, below which a triangle counts as a sliver. */
export const MIN_AREA_SQUARED = 1e-12;

/** Edges without exactly one matching edge the other way. 0 means the mesh is closed. */
export function countOpenEdges(positions) {
  const ids = new Map();
  const corner = (i) => {
    const key = `${positions[i]},${positions[i + 1]},${positions[i + 2]}`;
    if (!ids.has(key)) ids.set(key, ids.size);
    return ids.get(key);
  };
  const corners = Array.from({ length: positions.length / 3 }, (_, i) => corner(i * 3));
  const edges = new Map();
  for (let i = 0; i < corners.length; i += 3) {
    for (let side = 0; side < 3; side += 1) {
      const from = corners[i + side];
      const to = corners[i + ((side + 1) % 3)];
      if (from === to) continue;
      const key = Math.min(from, to) * ids.size + Math.max(from, to);
      edges.set(key, (edges.get(key) ?? 0) + (from < to ? 1 : -1));
    }
  }
  let open = 0;
  for (const balance of edges.values()) open += Math.abs(balance);
  return open;
}

/**
 * Drops zero-area triangles from a flat list of corners, for STL export.
 * A sliver can be the only thing joining its neighbors, so if dropping the
 * slivers would open a closed mesh, only fully collapsed triangles are dropped.
 */
export function cleanTriangles(positions) {
  const withoutSlivers = [];
  const withoutCollapsed = [];
  for (let i = 0; i < positions.length; i += 9) {
    const t = positions.slice(i, i + 9);
    const same = (a, b) => t[a] === t[b] && t[a + 1] === t[b + 1] && t[a + 2] === t[b + 2];
    if (same(0, 3) || same(3, 6) || same(6, 0)) continue;
    withoutCollapsed.push(...t);
    const [ux, uy, uz] = [t[3] - t[0], t[4] - t[1], t[5] - t[2]];
    const [vx, vy, vz] = [t[6] - t[0], t[7] - t[1], t[8] - t[2]];
    const areaSquared = (uy * vz - uz * vy) ** 2 + (uz * vx - ux * vz) ** 2 + (ux * vy - uy * vx) ** 2;
    if (areaSquared > MIN_AREA_SQUARED) withoutSlivers.push(...t);
  }
  const opened = withoutSlivers.length < withoutCollapsed.length &&
    countOpenEdges(withoutSlivers) > 0 && countOpenEdges(withoutCollapsed) === 0;
  return opened ? withoutCollapsed : withoutSlivers;
}

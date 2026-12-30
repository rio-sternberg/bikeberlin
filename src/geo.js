import * as THREE from 'three/webgpu';

// World data is x east, y north, z up. Three is y up, so north becomes -z.
export const v3 = p => new THREE.Vector3(p[0], p[2], -p[1]);

export function newell(ring) {
  const n = new THREE.Vector3();
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length];
    n.x += (a.y - b.y) * (a.z + b.z);
    n.y += (a.z - b.z) * (a.x + b.x);
    n.z += (a.x - b.x) * (a.y + b.y);
  }
  return n.normalize();
}

// Collects flat polygons into one buffer, with uv in metres.
export class Soup {
  pos = []; nor = []; uv = []; col = [];
  poly(rings, color, normal) {
    const pts = rings.map(r => r.map(v3)), n = normal ?? newell(pts[0]);
    const u = Math.abs(n.y) > 0.98 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0).cross(n).normalize();
    const v = n.clone().cross(u), flat = pts.map(r => r.map(p => new THREE.Vector2(p.dot(u), p.dot(v))));
    const all = pts.flat(), uvs = flat.flat();
    for (const t of THREE.ShapeUtils.triangulateShape(flat[0], flat.slice(1))) {
      const [a, b, c] = t.map(i => all[i]);
      const flip = b.clone().sub(a).cross(c.clone().sub(a)).dot(n) < 0;
      for (const i of flip ? [t[0], t[2], t[1]] : t) {
        this.pos.push(all[i].x, all[i].y, all[i].z); this.nor.push(n.x, n.y, n.z);
        this.uv.push(uvs[i].x, uvs[i].y); this.col.push(color.r, color.g, color.b);
      }
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.col, 3]])
      g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    return g;
  }
}

// Ground height, blended from the feet of nearby buildings.
export function makeGround(buildings) {
  const foot = new Map();
  for (const b of buildings) {
    const p = b.walls[0][0][0], o = foot.get(b.id);
    if (!o || b.z0 < o[2]) foot.set(b.id, [p[0], p[1], b.z0]);
  }
  const f = [...foot.values()].sort((a, b) => a[2] - b[2]).slice(foot.size * .03 | 0, foot.size * .97 | 0);
  return (x, y) => {
    let s = 0, w = 0;
    for (const p of f) { const d = 1 / (((p[0] - x) ** 2 + (p[1] - y) ** 2 + 400) ** 1.5); s += d * p[2]; w += d; }
    return s / w;
  };
}

// Only the active stretches use this view. They share one material and one
// indexed draw, but terrain, loading and walls still belong to each stretch.
import { retire } from './assemble.js';

const lines = new WeakMap();

function packet(THREE, parts) {
  const first = parts[0], ref = first.data;
  if (parts.length === 1) return ref;
  let length = 0, count = 0;
  for (const {data} of parts) { length += data.pos.length; count += data.indices.length; }
  if (length / 3 > 65535) throw new RangeError('Wolmi line vertex budget');
  const pos = new Float32Array(length), normals = new Int8Array(length), colors = new Uint8Array(length);
  const indices = new Uint16Array(count);
  const bounds = new THREE.Sphere(), part = new THREE.Sphere();
  let at = 0, k = 0;
  for (const {x, z, data: d} of parts) {
    // Translate in the small local frame. Positions in national coordinates
    // lose the precision needed along the joints of the two tracks.
    const dx = x - first.x, dy = d.y - ref.y, dz = z - first.z;
    part.center.set(d.center[0] + dx, d.center[1] + dy, d.center[2] + dz);
    part.radius = d.radius;
    bounds.union(part);
    normals.set(d.normals, at);
    colors.set(d.colors, at);
    const base = at / 3;
    for (let i = 0; i < d.indices.length; ++i) indices[k++] = base + d.indices[i];
    const p = d.pos;
    for (let j = 0; j < p.length; j += 3) {
      pos[at++] = p[j] + dx;
      pos[at++] = p[j+1] + dy;
      pos[at++] = p[j+2] + dz;
    }
  }
  return { pos, normals, colors, indices, y: ref.y, side: ref.side, roughness: ref.roughness,
    center: bounds.center.toArray(), radius: bounds.radius };
}

function line(THREE, scene, draw) {
  const parts = new Map();
  let clear, shown = [];
  const active = part => parts.get(part.section) === part;
  function redraw() {
    const group = [...parts.values()];
    const merged = group.length && packet(THREE, group);
    const next = group.length ? draw(THREE, scene, group[0], merged, [...parts.keys()]) : null;
    // Only a one-part view uses the original arrays directly. While that
    // part is still on the island we may have to assemble it again.
    clear?.(shown.length === 1 && active(shown[0]));
    for (const part of shown) if (!active(part)) retire(part.data);
    shown = group;
    clear = next;
    if (!clear) lines.delete(scene);
  }
  return {parts, redraw};
}

export function joinLine(THREE, scene, {section, x, z}, data, draw) {
  const track = lines.get(scene) ?? line(THREE, scene, draw);
  const current = {id:'line', section, x, z, data};
  const last = track.parts.get(section);
  track.parts.set(section, current);
  try { track.redraw(); }
  catch (e) {
    if (last) track.parts.set(section, last);
    else track.parts.delete(section);
    throw e;
  }
  lines.set(scene, track);
  return leaving => {
    // A better terrain reading can replace this stretch before its old visit retires.
    if (track.parts.get(section) !== current) return;
    track.parts.delete(section);
    if (leaving) leaving.redraw.add(track.redraw);
    else track.redraw();
  };
}

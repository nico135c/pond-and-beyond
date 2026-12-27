// The shapes of everything that grows or lies around in the world. terrain.js puts many copies of them on the ground.
// Each function returns a list of [geometry, colour] that together make up one copy, with the ground at y = 0.
import * as THREE from "three";
import { COLORS } from "./look.js";
import { loft } from "./shapes.js";

const CIRCLE = Math.PI * 2;

// Goes from one colour to another between two heights.
function fade(from, to, low, high) {
  const [a, b] = [new THREE.Color(from), new THREE.Color(to)];
  return (x, y) => a.clone().lerp(b, THREE.MathUtils.smoothstep(y, low, high));
}

// A trunk that gets wider at the roots.
function trunk(height, width) {
  const outline = [[2.1, 0], [1.3, 0.12], [1, 0.4], [0.7, height]].map(([wide, y]) => new THREE.Vector2(wide * width, y));
  return new THREE.LatheGeometry(outline, 7).translate(0, -0.08, 0);
}

export function pine() {
  // Layers of branches that hang down in points. Every second point is shorter.
  const layer = (radius, bottom, height, turn) => {
    const cone = new THREE.ConeGeometry(radius, height, 18, 2, true).translate(0, height / 2, 0);
    const points = cone.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const outward = Math.hypot(points.getX(i), points.getZ(i)) / radius;
      const point = Math.round(Math.atan2(points.getZ(i), points.getX(i)) / CIRCLE * 18) % 2 === 0;
      const reach = 1 - (point ? 0 : 0.28) * outward ** 2;
      points.setXYZ(i, points.getX(i) * reach, points.getY(i) - (point ? 0.2 : -0.08) * outward ** 2, points.getZ(i) * reach);
    }
    cone.computeVertexNormals();
    return cone.rotateY(turn).translate(0, bottom, 0);
  };
  return [
    [trunk(1.6, 0.14), COLORS.trunk],
    [layer(1.3, 0.95, 1.5, 0), fade(COLORS.lily, COLORS.pine, 0.8, 1.5)],
    [layer(1.08, 1.75, 1.4, 0.3), fade(COLORS.lily, COLORS.pine, 1.6, 2.3)],
    [layer(0.82, 2.55, 1.3, 0.6), fade(COLORS.blade, COLORS.pine, 2.2, 3.1)],
    [layer(0.52, 3.3, 1.2, 0.9), fade(COLORS.blade, COLORS.pineTop, 3.1, 3.8)],
  ];
}

export function leafyTree() {
  // Lumps of leaves with a bumpy surface, light on top and dark below.
  const leaves = (size, x, y, z) => {
    const lump = new THREE.IcosahedronGeometry(size, 2);
    const points = lump.attributes.position;
    const point = new THREE.Vector3();
    for (let i = 0; i < points.count; i++) {
      point.fromBufferAttribute(points, i);
      const bump = Math.sin(point.x * 9 / size * 0.8 + x) * Math.sin(point.y * 8 / size * 0.8 + y) * Math.sin(point.z * 9 / size * 0.8);
      point.multiplyScalar(1 + 0.13 * bump);
      points.setXYZ(i, point.x, point.y * 0.88, point.z);
    }
    return [lump.translate(x, y, z), fade(COLORS.ballShade, size > 0.7 ? COLORS.ball : COLORS.ballTop, y - size * 0.7, y + size * 0.3)];
  };
  const branch = (x, z, lean) => new THREE.CylinderGeometry(0.05, 0.08, 1, 5).translate(0, 0.5, 0).rotateZ(lean).translate(x, 1.1, z);
  return [
    [trunk(1.9, 0.15), COLORS.trunk],
    [branch(0, 0, 0.75), COLORS.trunk],
    [branch(0, 0, -0.75), COLORS.trunk],
    leaves(0.95, 0, 2.55, 0),
    leaves(0.68, 0.85, 2.15, 0.1),
    leaves(0.62, -0.85, 2.25, 0.15),
    leaves(0.6, 0.1, 2.15, 0.75),
    leaves(0.6, -0.1, 2.3, -0.75),
    leaves(0.66, 0.3, 3.25, 0.1),
  ];
}

// Three stones with flat sides, and moss where they face up.
export function rocks() {
  const stone = (size, x, z, turn) => {
    const shape = new THREE.IcosahedronGeometry(1, 1);
    const points = shape.attributes.position;
    for (let i = 0; i < points.count; i++) {
      const [px, py, pz] = [points.getX(i), points.getY(i), points.getZ(i)];
      const bump = 1 + 0.22 * Math.sin(px * 3.1 + turn) * Math.cos(pz * 2.7 - turn) + 0.1 * Math.sin(py * 5 + turn);
      points.setXYZ(i, px * bump * 1.2, Math.min(py * bump, 0.72) * 0.85, pz * bump);
    }
    shape.computeVertexNormals(); // every triangle has its own corners, so its side stays flat
    return shape.scale(size, size, size).rotateY(turn).translate(x, size * 0.3, z);
  };
  const mossy = (x, y, z, up) => (up > 0.86 ? COLORS.blade : up > 0.2 ? COLORS.rock : COLORS.rockShade);
  return [
    [stone(0.95, 0, 0, 0.4), mossy],
    [stone(0.5, 1.05, 0.45, 2), COLORS.rock],
    [stone(0.34, -0.75, 0.85, 4), COLORS.rock],
  ];
}

// A blade that bends over. "lean" is how far.
const blade = (height, width, lean) => loft([[0, 0, width, width * 0.4], [height * 0.6, lean * 0.3, width * 0.8, width * 0.35], [height, lean, 0.004, 0.004]], 3, 1);

export function grass() {
  const colors = fade(COLORS.pineTop, COLORS.blade, 0, 0.25);
  return [[0.42, 0.14, 0], [0.32, 0.18, 2.1], [0.36, 0.16, 4.2]].map(([height, lean, turn]) => [
    blade(height, 0.055, lean).rotateY(turn).translate(Math.sin(turn) * 0.05, 0, Math.cos(turn) * 0.05), colors,
  ]);
}

const stem = height => [new THREE.CylinderGeometry(0.018, 0.024, height, 4, 1, true).translate(0, height / 2, 0), COLORS.pineTop];
const stemLeaf = turn => [blade(0.24, 0.05, 0.16).rotateY(turn), COLORS.blade];

// Flat petals around a round heart.
export function daisy(petals, heart) {
  const petal = i => new THREE.SphereGeometry(0.1, 6, 4).scale(0.6, 0.3, 1).translate(0, 0, 0.12).rotateX(-0.25).rotateY(i / 6 * CIRCLE);
  return [
    stem(0.4), stemLeaf(1), stemLeaf(4),
    ...Array.from({ length: 6 }, (_, i) => [petal(i).rotateX(0.35).translate(0, 0.41, 0), petals]),
    [new THREE.SphereGeometry(0.065, 7, 5).scale(1, 0.7, 1).rotateX(0.35).translate(0, 0.44, 0.01), heart],
  ];
}

// A closed cup of three petals.
export function tulip(petals, inside) {
  const petal = i => loft([[0, 0, 0.03, 0.02], [0.09, 0.075, 0.085, 0.025], [0.2, 0.07, 0.06, 0.02], [0.27, 0.05, 0.006, 0.006]], 6, 2).rotateY(i / 3 * CIRCLE);
  return [
    stem(0.42), stemLeaf(0.5), stemLeaf(3.4),
    ...[0, 1, 2].map(i => [petal(i).translate(0, 0.4, 0), petals]),
    [new THREE.SphereGeometry(0.075, 6, 5).scale(1, 1.3, 1).translate(0, 0.5, 0), inside],
  ];
}

export function reed() {
  return [
    [new THREE.CylinderGeometry(0.02, 0.03, 1.5, 4, 1, true).translate(0, 0.65, 0), COLORS.pineTop],
    [new THREE.CapsuleGeometry(0.07, 0.26, 3, 8).translate(0, 1.2, 0), COLORS.reed],
    [new THREE.ConeGeometry(0.02, 0.2, 4).translate(0, 1.48, 0), COLORS.sand],
    [blade(1.15, 0.055, 0.35), fade(COLORS.pineTop, COLORS.blade, 0.2, 0.9)],
    [blade(0.9, 0.05, 0.4).rotateY(2.6), fade(COLORS.pineTop, COLORS.blade, 0.2, 0.8)],
  ];
}

// A leaf on the water with a raised edge. Some have a flower.
export function lily(withFlower) {
  const pad = new THREE.CylinderGeometry(0.3, 0.27, 0.035, 18, 1, false, 0.3, CIRCLE - 0.6);
  const vein = i => new THREE.BoxGeometry(0.014, 0.01, 0.2).translate(0, 0.022, 0.14).rotateY(0.9 + i * 0.9);
  const petal = (i, count, length, up) => new THREE.SphereGeometry(length, 6, 4).scale(0.42, 0.25, 1).translate(0, 0, length * 0.8)
    .rotateX(-up).rotateY((i / count) * CIRCLE).translate(-0.06, 0.05, 0);
  return [
    [pad, COLORS.lily],
    ...[0, 1, 2, 3, 4, 5].map(i => [vein(i), COLORS.blade]),
    ...(withFlower ? [
      ...[0, 1, 2, 3, 4, 5, 6].map(i => [petal(i, 7, 0.1, 0.35), COLORS.blossom]),
      ...[0, 1, 2, 3, 4].map(i => [petal(i, 5, 0.075, 0.95), COLORS.foam]),
      [new THREE.SphereGeometry(0.035, 6, 5).translate(-0.06, 0.09, 0), COLORS.heart],
    ] : []),
  ];
}

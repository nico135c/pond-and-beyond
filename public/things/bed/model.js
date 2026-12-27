// A nest bed, braided from twigs. The middle is at 0,0 and the ground is at y = 0.
import * as THREE from "three";
import { part } from "/shapes.js";

const BROWNS = ["#a9744a", "#c9935f", "#8a5a3c"];
const CIRCLE = Math.PI * 2;

export function makeModel() {
  const bed = new THREE.Group();
  part(bed, new THREE.CylinderGeometry(0.95, 0.85, 0.2, 28), "#6f4638", 0, 0.1, 0);

  // Three thick strands that wind around each other, all the way round.
  BROWNS.forEach((color, strand) => part(bed, new THREE.TubeGeometry(new Braid(strand / 3), 110, 0.115, 6, true), color, 0, 0.22, 0));
  for (let i = 0; i < 13; i++) { // loose twigs that stick out
    const twig = part(bed, new THREE.CylinderGeometry(0.015, 0.025, 0.42, 5), BROWNS[i % 3]);
    const angle = i * 2.4;
    twig.position.set(Math.cos(angle) * 1.02, 0.2 + (i % 4) * 0.06, Math.sin(angle) * 1.02);
    twig.rotation.set(Math.PI / 2 - 0.35, 0, angle + (i % 2 ? 0.5 : -0.4), "YXZ");
    twig.rotation.y = -angle;
  }

  part(bed, new THREE.SphereGeometry(0.86, 32, 12).scale(1, 0.2, 1), "#fff0d4", 0, 0.12, 0); // mattress
  // A blanket over the front half, with a folded edge and patches.
  part(bed, new THREE.SphereGeometry(0.88, 24, 12, 0, Math.PI).scale(1, 0.22, 1), "#f2694b", 0, 0.125, 0.12);
  part(bed, new THREE.CapsuleGeometry(0.05, 1.5, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.7, 1.5), "#ffe2ab", 0, 0.27, 0.12);
  for (const [x, z, y] of [[-0.42, 0.42, 0.262], [0.05, 0.55, 0.267], [0.45, 0.36, 0.265]]) {
    part(bed, new THREE.SphereGeometry(0.1, 10, 6).scale(1, 0.2, 1), "#ffe2ab", x, y, z);
  }
  const pillow = part(bed, cushion(0.46, 0.13, 0.26), "#8fb8de", 0, 0.34, -0.52);
  pillow.rotation.x = 0.25;
  for (const side of [-1, 1]) part(pillow, cushion(0.05, 0.137, 0.262), "#fffaf0", side * 0.27, 0, 0); // stripes
  return bed;
}

class Braid extends THREE.Curve {
  constructor(start) {
    super();
    this.start = start;
  }
  getPoint(t, point = new THREE.Vector3()) {
    const turn = (t * 11 + this.start) * CIRCLE;
    const radius = 0.94 + Math.cos(turn) * 0.1;
    return point.set(Math.cos(t * CIRCLE) * radius, Math.sin(turn) * 0.1, Math.sin(t * CIRCLE) * radius);
  }
}

// A ball pushed towards a box, so it looks stuffed.
function cushion(width, height, depth) {
  const shape = new THREE.SphereGeometry(1, 20, 14);
  const points = shape.attributes.position;
  const square = value => Math.sign(value) * Math.abs(value) ** 0.55;
  for (let i = 0; i < points.count; i++) {
    points.setXYZ(i, square(points.getX(i)) * width, points.getY(i) * height, square(points.getZ(i)) * depth);
  }
  shape.computeVertexNormals();
  return shape;
}

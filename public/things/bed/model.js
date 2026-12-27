// A simple round nest bed. The middle is at 0,0 and the ground is at y = 0.
import * as THREE from "three";
import { part } from "/shapes.js";

export function makeModel() {
  const bed = new THREE.Group();
  part(bed, new THREE.TorusGeometry(0.92, 0.2, 14, 40).rotateX(Math.PI / 2), "#a9744a", 0, 0.17, 0); // rim
  part(bed, new THREE.TorusGeometry(0.92, 0.09, 10, 40).rotateX(Math.PI / 2), "#c08a5c", 0, 0.36, 0);
  part(bed, new THREE.SphereGeometry(0.88, 32, 16).scale(1, 0.2, 1), "#f3e6d0", 0, 0.1, 0); // mattress
  part(bed, new THREE.SphereGeometry(0.36, 24, 16).scale(1.25, 0.4, 0.7), "#8fb8de", 0, 0.32, -0.55); // pillow
  return bed;
}

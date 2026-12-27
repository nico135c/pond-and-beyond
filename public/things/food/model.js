// A bowl of seeds. The middle is at 0,0 and the ground is at y = 0.
import * as THREE from "three";
import { part } from "/shapes.js";

export function makeModel() {
  const food = new THREE.Group();
  part(food, new THREE.CylinderGeometry(0.45, 0.32, 0.28, 32), "#d8574a", 0, 0.14, 0);
  part(food, new THREE.TorusGeometry(0.43, 0.045, 10, 32).rotateX(Math.PI / 2), "#e8776a", 0, 0.28, 0);
  part(food, new THREE.SphereGeometry(0.4, 24, 12).scale(1, 0.3, 1), "#c99a4b", 0, 0.27, 0);
  for (let i = 0; i < 24; i++) { // seeds in a spiral, so they are spread evenly
    const distance = 0.35 * Math.sqrt(i / 24);
    const seed = part(food, new THREE.SphereGeometry(0.04, 8, 6).scale(1, 0.6, 1.6), i % 3 ? "#e7c272" : "#8a5f2c",
      Math.cos(i * 2.4) * distance, 0.39 - distance * 0.22, Math.sin(i * 2.4) * distance);
    seed.rotation.y = i;
  }
  return food;
}

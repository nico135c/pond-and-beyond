// A painted bowl of seeds. The middle is at 0,0 and the ground is at y = 0.
import * as THREE from "three";
import { part } from "/shapes.js";

const lathe = outline => new THREE.LatheGeometry(outline.map(([x, y]) => new THREE.Vector2(x, y)), 32);

export function makeModel() {
  const food = new THREE.Group();
  part(food, lathe([[0, 0], [0.27, 0], [0.28, 0.04], [0.28, 0.07], [0.36, 0.14], [0.44, 0.24], [0.47, 0.34], [0.45, 0.365], [0.42, 0.34], [0.4, 0.27]]), "#d8574a");
  part(food, lathe([[0.4, 0.17], [0.417, 0.18], [0.455, 0.245], [0.45, 0.26]]), "#fff0d4"); // painted band
  for (let i = 0; i < 9; i++) { // dots on the band
    const angle = (i / 9) * Math.PI * 2;
    part(food, new THREE.SphereGeometry(0.032, 8, 6), "#2fa58d", Math.cos(angle) * 0.432, 0.215, Math.sin(angle) * 0.432);
  }
  part(food, new THREE.SphereGeometry(0.42, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.32, 1), "#a8713a", 0, 0.29, 0); // the pile
  for (let i = 0; i < 46; i++) { // seeds in a spiral, so they are spread evenly
    const distance = 0.4 * Math.sqrt((i + 0.5) / 46);
    const y = 0.29 + 0.134 * Math.sqrt(1 - (distance / 0.42) ** 2) + 0.012;
    addSeed(i, Math.cos(i * 2.4) * distance, y, Math.sin(i * 2.4) * distance);
  }
  [[0.58, 0.12], [0.5, 0.36], [-0.3, 0.54], [-0.62, -0.1]].forEach(([x, z], i) => addSeed(i, x, 0.025, z)); // some fell out
  return food;

  function addSeed(i, x, y, z) {
    const seed = part(food, new THREE.SphereGeometry(0.052, 7, 5).scale(0.62, 0.55, 1.15), ["#f2cf7e", "#e3a94e", "#fff0c8", "#6b4231"][i % 4], x, y, z);
    seed.rotation.y = i * 1.7;
  }
}

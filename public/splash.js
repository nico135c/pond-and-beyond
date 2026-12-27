// Drops of water that fly up when the duck lands in the pond.
import * as THREE from "three";
import { COLORS } from "./look.js";

const GRAVITY = 6;

export function makeSplash(scene) {
  const drops = [];
  const material = new THREE.MeshBasicMaterial({ color: COLORS.foam });
  for (let i = 0; i < 24; i++) {
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.05 + Math.random() * 0.05, 8, 6), material);
    mesh.visible = false;
    scene.add(mesh);
    drops.push({ mesh, speed: new THREE.Vector3() });
  }

  return {
    start(x, z) {
      for (const { mesh, speed } of drops) {
        const angle = Math.random() * Math.PI * 2;
        const out = 0.6 + Math.random() * 1.2;
        speed.set(Math.cos(angle) * out, 1.8 + Math.random() * 1.8, Math.sin(angle) * out);
        mesh.position.set(x + Math.cos(angle) * 0.4, 0, z + Math.sin(angle) * 0.4);
        mesh.visible = true;
      }
    },
    // Call this every frame.
    move(seconds) {
      for (const { mesh, speed } of drops) {
        if (!mesh.visible) continue;
        speed.y -= GRAVITY * seconds;
        mesh.position.addScaledVector(speed, seconds);
        if (mesh.position.y < 0) mesh.visible = false; // back in the water
      }
    },
  };
}

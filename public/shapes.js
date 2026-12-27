// A helper for building models out of simple shapes. Pip and the things use it.
import * as THREE from "three";
import { paint } from "./look.js";

export function part(parent, geometry, color, x = 0, y = 0, z = 0) {
  const mesh = new THREE.Mesh(geometry, paint({ color }));
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// Turns a whole model into one mesh that looks the same, because drawing one big shape is much faster than many small ones.
// Only parts made with part() are joined. Anything else in the model is left as it is.
export function join(model) {
  model.updateMatrixWorld(true);
  const parts = [];
  model.traverse(mesh => mesh.isMesh && mesh.material.isMeshToonMaterial && !mesh.material.transparent && parts.push(mesh));
  const joined = new THREE.Mesh(
    joinShapes(parts.map(mesh => [mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mesh.material.color])),
    paint({ vertexColors: true }),
  );
  joined.castShadow = joined.receiveShadow = true;
  for (const mesh of parts) mesh.removeFromParent();
  model.updateMatrixWorld(true);
  return new THREE.Group().add(model, joined);
}

// One geometry out of a list of [geometry, colour].
export function joinShapes(shapes) {
  const lists = { position: [], normal: [], color: [] };
  for (const [geometry, color] of shapes) {
    const { position, normal } = (geometry.index ? geometry.toNonIndexed() : geometry).attributes;
    const { r, g, b } = new THREE.Color(color);
    for (const value of position.array) lists.position.push(value);
    for (const value of normal.array) lists.normal.push(value);
    for (let i = 0; i < position.count; i++) lists.color.push(r, g, b);
  }
  const all = new THREE.BufferGeometry();
  for (const name in lists) all.setAttribute(name, new THREE.Float32BufferAttribute(lists[name], 3));
  return all;
}

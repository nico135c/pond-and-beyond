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
const isPlain = material => material.isMeshToonMaterial && !material.transparent && !material.map && !material.vertexColors;
export function join(model) {
  model.updateMatrixWorld(true);
  const parts = [];
  model.traverse(mesh => mesh.isMesh && isPlain(mesh.material) && !mesh.isSkinnedMesh && parts.push(mesh));
  const joined = new THREE.Mesh(
    joinShapes(parts.map(mesh => [mesh.geometry.clone().applyMatrix4(mesh.matrixWorld), mesh.material.color])),
    paint({ vertexColors: true }),
  );
  joined.castShadow = joined.receiveShadow = true;
  for (const mesh of parts) mesh.removeFromParent();
  model.updateMatrixWorld(true);
  return new THREE.Group().add(model, joined);
}

// A smooth, rounded shape along a curved line, for bodies, feathers and leaves. Each ring is [y, z, width, height],
// measured from its middle, and the shape flows from one ring to the next. Make the last ring small to close it.
export function loft(rings, sides = 12, steps = 4) {
  const line = new THREE.CatmullRomCurve3(rings.map(([y, z]) => new THREE.Vector3(0, y, z)));
  const sizes = new THREE.CatmullRomCurve3(rings.map(([, , width, height]) => new THREE.Vector3(width, height, 0)));
  const count = (rings.length - 1) * steps;
  const points = [];
  const faces = [];
  for (let i = 0; i <= count; i++) {
    const middle = line.getPoint(i / count);
    const ahead = line.getTangent(i / count);
    const size = sizes.getPoint(i / count);
    for (let j = 0; j < sides; j++) {
      const angle = (j / sides) * Math.PI * 2;
      const up = Math.sin(angle) * Math.max(0.001, size.y);
      points.push(Math.cos(angle) * Math.max(0.001, size.x), middle.y + ahead.z * up, middle.z - ahead.y * up);
      if (i === count) continue;
      const a = i * sides + j;
      const b = i * sides + (j + 1) % sides;
      faces.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  const shape = new THREE.BufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shape.setIndex(faces);
  shape.computeVertexNormals();
  return shape;
}

// One geometry out of a list of [geometry, colour]. The colour can also be a function of a point and
// how much the surface faces up there (-1 to 1), for tips and moss in another colour.
export function joinShapes(shapes) {
  const lists = { position: [], normal: [], color: [] };
  for (const [geometry, color] of shapes) {
    const { position, normal } = (geometry.index ? geometry.toNonIndexed() : geometry).attributes;
    for (const value of position.array) lists.position.push(value);
    for (const value of normal.array) lists.normal.push(value);
    for (let i = 0; i < position.count; i++) {
      const own = typeof color === "function" ? color(position.getX(i), position.getY(i), position.getZ(i), normal.getY(i)) : color;
      const { r, g, b } = new THREE.Color(own);
      lists.color.push(r, g, b);
    }
  }
  const all = new THREE.BufferGeometry();
  for (const name in lists) all.setAttribute(name, new THREE.Float32BufferAttribute(lists[name], 3));
  return all;
}

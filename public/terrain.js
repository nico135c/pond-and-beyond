// Everything that doesn't move: hills, pond, trees, rocks, grass and flowers.
import * as THREE from "three";
import { PIP_SIZE, POND, WORLD_RADIUS } from "./pip.js";

const LAND_SIZE = WORLD_RADIUS + 100; // from the middle to the edge. The fog hides the edge.
const TILE_SIZE = 40;

// Trees, rocks and things Pip has to walk around: { x, z, radius, tall }.
export const obstacles = [];
const WATER_LEVEL = 0;

// 0 below "from", 1 above "to", and a soft curve in between.
const { smoothstep } = THREE.MathUtils;

// How high the ground is at a spot. Everything that stands on the ground asks this.
export function heightAt(x, z) {
  const toPond = Math.hypot(x - POND.x, z - POND.z);
  // A bowl that meets the water exactly at the pond's edge.
  if (toPond < POND.radius) return WATER_LEVEL - 0.9 * (1 - (toPond / POND.radius) ** 2);

  // Overlapping waves give bumps that don't visibly repeat. Never below 0.
  const waves = 1.5 + Math.sin(x * 0.21 + 1) * Math.cos(z * 0.17) + 0.5 * Math.sin(x * 0.43 + z * 0.31 + 2);
  // Nearly flat around the pond, rolling hills further out, and big ones where Pip can't go.
  const distance = Math.hypot(x, z);
  const steepness = 0.15 + 0.75 * smoothstep(distance, 10, 45) + 2 * smoothstep(distance, WORLD_RADIUS, LAND_SIZE);
  const bank = 0.2 * smoothstep(toPond, POND.radius, POND.radius + 1.5);
  return WATER_LEVEL + bank + waves * steepness * smoothstep(toPond, POND.radius, POND.radius + 6);
}

// Moves a position out of any tree or rock it is inside. Pip slides around them this way.
export function pushOut(position) {
  for (const { x, z, radius } of obstacles) {
    const dx = position.x - x;
    const dz = position.z - z;
    const distance = Math.hypot(dx, dz);
    const closest = radius + PIP_SIZE;
    if (distance >= closest) continue;
    const grow = closest / (distance || 1);
    position.x = x + (distance ? dx : 1) * grow;
    position.z = z + dz * grow;
  }
  return position;
}

// Random numbers that come out the same every time, so the trees don't move when you reload.
let seed = 7;
function random(min = 0, max = 1) {
  seed = (seed * 16807) % 2147483647;
  return min + (seed / 2147483647) * (max - min);
}

// No grass, flowers or reeds grow through "things".
export function addTerrain(scene, things) {
  addGround(scene);
  addPond(scene);

  const awayFromThings = findSpot => {
    while (true) {
      const place = findSpot();
      if (things.every(({ x, z, radius }) => Math.hypot(place.x - x, place.z - z) > radius + 0.1)) return place;
    }
  };

  const trunk = new THREE.CylinderGeometry(0.14, 0.24, 1.4, 7).translate(0, 0.6, 0);
  scatter(scene, 700, () => spot(18, LAND_SIZE, 0.35, true), [0.8, 1.7], [
    [trunk, "#7b5538"],
    [new THREE.ConeGeometry(1.25, 1.9, 9).translate(0, 1.9, 0), "#3f7d4a"],
    [new THREE.ConeGeometry(1, 1.7, 9).translate(0, 2.9, 0), "#4a8c52"],
    [new THREE.ConeGeometry(0.68, 1.4, 9).translate(0, 3.85, 0), "#5a9c5c"],
  ]);
  scatter(scene, 400, () => spot(18, LAND_SIZE, 0.35, true), [0.8, 1.5], [
    [trunk, "#80603f"],
    [new THREE.IcosahedronGeometry(1.15, 1).translate(0, 2.2, 0), "#6fae4e"],
    [new THREE.IcosahedronGeometry(0.8, 1).translate(0.7, 1.8, 0.3), "#7dbb58"],
    [new THREE.IcosahedronGeometry(0.75, 1).translate(-0.6, 2.7, -0.2), "#86c25f"],
  ]);
  scatter(scene, 250, () => spot(9, LAND_SIZE, 1), [0.2, 0.9], [
    [new THREE.DodecahedronGeometry(1).scale(1.2, 0.7, 1), "#98a09c"],
  ]);
  scatter(scene, 14000, () => awayFromThings(() => spot(0, WORLD_RADIUS + 10)), [0.6, 1.4], [
    [new THREE.ConeGeometry(0.05, 0.35, 3, 1, true).rotateX(0.2).translate(0, 0.15, 0), "#6fae49"],
    [new THREE.ConeGeometry(0.05, 0.28, 3, 1, true).rotateZ(0.35).translate(-0.07, 0.12, 0), "#7dba52"],
  ], false);
  for (const petals of ["#ffffff", "#ffd1e3", "#ffe27a"]) {
    scatter(scene, 700, () => awayFromThings(() => spot(0, WORLD_RADIUS)), [0.7, 1.2], [
      [new THREE.CylinderGeometry(0.012, 0.012, 0.3, 4).translate(0, 0.15, 0), "#5f9a45"],
      [new THREE.SphereGeometry(0.085, 8, 5).scale(1, 0.45, 1).translate(0, 0.3, 0), petals],
      [new THREE.SphereGeometry(0.035, 6, 4).translate(0, 0.335, 0), "#f0a92e"],
    ], false);
  }
  scatter(scene, 70, () => awayFromThings(reedSpot), [0.7, 1.2], [
    [new THREE.CylinderGeometry(0.02, 0.03, 1.3, 5).translate(0, 0.6, 0), "#6b9a48"],
    [new THREE.CapsuleGeometry(0.055, 0.22, 3, 7).translate(0, 1.25, 0), "#7a4f2d"],
  ]);
}

function addGround(scene) {
  const ground = new THREE.PlaneGeometry(2, 2, 280, 280).rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  const colors = [];
  const color = new THREE.Color();
  const lightGrass = new THREE.Color("#93c95f");
  const sandColor = new THREE.Color("#d9c58c");
  for (let i = 0; i < points.count; i++) {
    // Squaring packs the points close together near the pond, where you see the detail.
    const x = POND.x + LAND_SIZE * points.getX(i) * Math.abs(points.getX(i));
    const z = POND.z + LAND_SIZE * points.getZ(i) * Math.abs(points.getZ(i));
    points.setXYZ(i, x, heightAt(x, z), z);

    // Sand by the water, grass everywhere else, in slightly different greens.
    const sand = 1 - smoothstep(Math.hypot(x - POND.x, z - POND.z), POND.radius + 0.1, POND.radius + 0.7);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.5 + Math.sin(z * 0.4) * 2) * Math.cos(z * 0.6);
    color.set("#79b84f").lerp(lightGrass, patch).lerp(sandColor, sand);
    colors.push(color.r, color.g, color.b);
  }
  ground.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  ground.computeVertexNormals();
  const mesh = new THREE.Mesh(ground, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addPond(scene) {
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(POND.radius + 0.05, 64).rotateX(-Math.PI / 2),
    new THREE.MeshStandardMaterial({ color: "#3f9fd0", transparent: true, opacity: 0.8, roughness: 0.15 }),
  );
  water.position.set(POND.x, WATER_LEVEL, POND.z);
  water.receiveShadow = true;
  scene.add(water);

  // Lily pads: circles with a slice missing.
  const pad = new THREE.CircleGeometry(0.3, 20, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2);
  const green = new THREE.MeshLambertMaterial({ color: "#4f9a4a" });
  for (let i = 0; i < 9; i++) {
    const angle = random(0, Math.PI * 2);
    // Near the edge, outside the part where Pip swims to.
    const distance = POND.radius * random(0.8, 0.9);
    const lily = new THREE.Mesh(pad, green);
    lily.position.set(POND.x + Math.cos(angle) * distance, WATER_LEVEL + 0.015, POND.z + Math.sin(angle) * distance);
    lily.rotation.y = random(0, Math.PI * 2);
    lily.scale.setScalar(random(0.6, 1.1));
    scene.add(lily);
  }
}

// A random dry spot between two distances from the middle.
// Give a radius for things Pip has to walk around. Those also keep a gap between them, so nobody gets stuck.
function spot(from, to, radius = 0, tall = false) {
  while (true) {
    const angle = random(0, Math.PI * 2);
    const distance = Math.sqrt(random(from ** 2, to ** 2)); // the root spreads them evenly
    const x = Math.cos(angle) * distance;
    const z = Math.sin(angle) * distance;
    const wet = Math.hypot(x - POND.x, z - POND.z) < POND.radius + 0.6;
    const crowded = radius > 0 && obstacles.some(other =>
      Math.hypot(x - other.x, z - other.z) < radius + other.radius + PIP_SIZE * 3);
    if (wet || crowded) continue;
    if (radius > 0) obstacles.push({ x, z, radius, tall });
    return { x, z };
  }
}

// Reeds stand in clumps at the back of the pond, so they don't hide Pip.
function reedSpot() {
  const angle = -Math.PI / 2 + random(-1, 1) ** 3 * 1.5 + (random() < 0.5 ? -0.7 : 0.6);
  const distance = POND.radius + random(-0.25, 0.25);
  return { x: POND.x + Math.cos(angle) * distance, z: POND.z + Math.sin(angle) * distance };
}

// Puts many copies of a thing on the ground. "parts" are the shapes that make up one copy, each with a colour.
// The world is split into square tiles, so tiles out of view or lost in the fog are not drawn at all.
function scatter(scene, count, findSpot, [smallest, largest], parts, castShadow = true) {
  const tiles = new Map();
  for (let i = 0; i < count; i++) {
    const { x, z } = findSpot();
    const tile = `${Math.floor(x / TILE_SIZE)},${Math.floor(z / TILE_SIZE)}`;
    if (!tiles.has(tile)) tiles.set(tile, []);
    tiles.get(tile).push({ x, z });
  }

  const copy = new THREE.Object3D();
  const shade = new THREE.Color();
  const materials = parts.map(([, color]) => new THREE.MeshLambertMaterial({ color, flatShading: true }));
  for (const spots of tiles.values()) {
    // An InstancedMesh draws all its copies at once, which is much faster than one by one.
    const meshes = parts.map(([geometry], i) => new THREE.InstancedMesh(geometry, materials[i], spots.length));
    spots.forEach(({ x, z }, i) => {
      copy.position.set(x, heightAt(x, z), z);
      copy.rotation.y = random(0, Math.PI * 2);
      copy.scale.setScalar(random(smallest, largest));
      copy.updateMatrix();
      shade.setScalar(random(0.85, 1.1)); // some a bit darker, some a bit lighter
      for (const mesh of meshes) {
        mesh.setMatrixAt(i, copy.matrix);
        mesh.setColorAt(i, shade);
      }
    });
    for (const mesh of meshes) {
      mesh.castShadow = castShadow;
      mesh.receiveShadow = castShadow;
      scene.add(mesh);
    }
  }
}

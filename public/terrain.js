// Everything that doesn't move: hills, pond, trees, rocks, grass and flowers.
import * as THREE from "three";
import { COLORS, paint } from "./look.js";
import { joinShapes } from "./shapes.js";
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

  const trunk = new THREE.CylinderGeometry(0.13, 0.2, 1.6, 6).translate(0, 0.7, 0);
  scatter(scene, 700, () => spot(18, LAND_SIZE, 0.35, true), [0.8, 1.7], [
    [trunk, COLORS.trunk],
    [new THREE.ConeGeometry(1.15, 2.4, 8).translate(0, 2, 0), COLORS.pine],
    [new THREE.ConeGeometry(0.8, 2, 8).translate(0, 3.4, 0), COLORS.pineTop],
  ]);
  scatter(scene, 400, () => spot(18, LAND_SIZE, 0.35, true), [0.8, 1.5], [
    [trunk, COLORS.trunk],
    [new THREE.SphereGeometry(1.2, 12, 9).translate(0, 2.4, 0), COLORS.ball],
    [new THREE.SphereGeometry(0.75, 10, 7).translate(0.35, 3.4, 0.1), COLORS.ballTop],
  ]);
  scatter(scene, 250, () => spot(9, LAND_SIZE, 1), [0.2, 0.9], [
    [new THREE.DodecahedronGeometry(1).scale(1.2, 0.7, 1), COLORS.rock],
  ]);
  scatter(scene, 5000, () => awayFromThings(() => spot(0, WORLD_RADIUS + 10)), [0.7, 1.4], [
    [new THREE.ConeGeometry(0.07, 0.4, 3, 1, true).rotateX(0.2).translate(0, 0.17, 0), COLORS.blade],
  ], false);
  for (const petals of [COLORS.foam, COLORS.ballTop, COLORS.sand]) {
    scatter(scene, 500, () => awayFromThings(() => spot(0, WORLD_RADIUS)), [0.8, 1.3], [
      [new THREE.CylinderGeometry(0.02, 0.02, 0.35, 3).translate(0, 0.17, 0), COLORS.blade],
      [new THREE.OctahedronGeometry(0.12).scale(1, 0.7, 1).translate(0, 0.38, 0), petals],
    ], false);
  }
  scatter(scene, 36, () => awayFromThings(reedSpot), [0.7, 1.2], [
    [new THREE.CylinderGeometry(0.03, 0.04, 1.3, 4).translate(0, 0.6, 0), COLORS.blade],
    [new THREE.CylinderGeometry(0.06, 0.06, 0.35, 6).translate(0, 1.25, 0), COLORS.trunk],
  ]);

  return {
    // Call this every frame.
    move(seconds, duck, swimming) {
      clock.time.value = seconds;
      clock.duck.value.set(duck.x, duck.z);
      clock.swimming.value = swimming ? 1 : 0;
    },
  };
}

// What the moving patterns on the ground and the water need to know.
const clock = { time: { value: 0 }, duck: { value: new THREE.Vector2() }, swimming: { value: 0 } };

// Lets a material colour each pixel by its spot in the world. "code" changes diffuseColor.
function colorBySpot(material, code) {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, clock);
    for (const name of ["grass", "stripe", "sand", "water", "shine", "foam"]) shader.uniforms[name] = { value: new THREE.Color(COLORS[name]) };
    shader.vertexShader = `varying vec2 at;\n${shader.vertexShader}`
      .replace("#include <begin_vertex>", "#include <begin_vertex>\n at = (modelMatrix * vec4(position, 1.0)).xz;");
    shader.fragmentShader = `varying vec2 at;
      uniform vec2 duck;
      uniform float time, swimming;
      uniform vec3 grass, stripe, sand, water, shine, foam;
      const vec2 pond = vec2(${POND.x.toFixed(2)}, ${POND.z.toFixed(2)});
      const float radius = ${POND.radius.toFixed(2)};
      ${shader.fragmentShader}`.replace("#include <color_fragment>", code);
  };
  return material;
}

// The ripples of the pond go on through the grass, over the whole planet.
function addGround(scene) {
  const ground = new THREE.PlaneGeometry(2, 2, 220, 220).rotateX(-Math.PI / 2);
  const points = ground.attributes.position;
  for (let i = 0; i < points.count; i++) {
    // Squaring packs the points close together near the pond, where you see the detail.
    const x = POND.x + LAND_SIZE * points.getX(i) * Math.abs(points.getX(i));
    const z = POND.z + LAND_SIZE * points.getZ(i) * Math.abs(points.getZ(i));
    points.setXYZ(i, x, heightAt(x, z), z);
  }
  ground.computeVertexNormals();
  const mesh = new THREE.Mesh(ground, colorBySpot(paint({}), `
    float away = distance(at, pond) + 0.35 * sin(at.x * 0.45 + 1.5 * sin(at.y * 0.35));
    diffuseColor.rgb = fract((away - time * 0.12) / 2.6) < 0.5 ? grass : stripe;
    if (distance(at, pond) < radius + 0.5) diffuseColor.rgb = sand;
  `));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addPond(scene) {
  const water = new THREE.Mesh(
    new THREE.CircleGeometry(POND.radius + 0.05, 64).rotateX(-Math.PI / 2),
    colorBySpot(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.88 }), `
      float fromShore = radius - distance(at, pond);
      float fromDuck = distance(at, duck);
      diffuseColor.rgb = mix(water, shine, smoothstep(0.0, -radius, at.y - pond.y) * 0.8); // the sky, on the far side
      bool ripple = swimming > 0.0 && fromDuck < 2.6 && fract(fromDuck * 1.2 - time * 0.7) < 0.12;
      if (ripple || abs(fromShore - 0.3 - 0.08 * sin(time + at.x * 3.0)) < 0.04) diffuseColor.rgb = foam;
    `),
  );
  water.position.set(POND.x, WATER_LEVEL, POND.z);
  scene.add(water);

  // Lily pads: circles with a slice missing.
  const pad = new THREE.CircleGeometry(0.3, 20, 0.3, Math.PI * 2 - 0.6).rotateX(-Math.PI / 2);
  const green = paint({ color: COLORS.pineTop });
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
  const shape = joinShapes(parts);
  const material = paint({ vertexColors: true });
  for (const spots of tiles.values()) {
    // An InstancedMesh draws all its copies at once, which is much faster than one by one.
    const mesh = new THREE.InstancedMesh(shape, material, spots.length);
    spots.forEach(({ x, z }, i) => {
      copy.position.set(x, heightAt(x, z), z);
      copy.rotation.y = random(0, Math.PI * 2);
      copy.scale.setScalar(random(smallest, largest));
      copy.updateMatrix();
      shade.setScalar(random(0.85, 1.1)); // some a bit darker, some a bit lighter
      mesh.setMatrixAt(i, copy.matrix);
      mesh.setColorAt(i, shade);
    });
    mesh.castShadow = castShadow;
    mesh.receiveShadow = castShadow;
    scene.add(mesh);
  }
}

// Pip's model, and how its parts move. The model faces +z and its feet are at y = 0.
import * as THREE from "three";
import { paint as makeMaterial } from "./look.js";
import { loft, part } from "./shapes.js";

export const FLOAT_HEIGHT = -0.28; // how deep the duck sits in the water

// The colours a duck can choose from. brain.js has the same names.
const COLORS = {
  yellow: "#ffd43b", white: "#f7f5ef", brown: "#9a6a42", blue: "#6db3f2", pink: "#ff9ec4", green: "#7ccf6b",
  purple: "#a98bea", black: "#3a3a42", red: "#e8574c", orange: "#f08a24",
};

const CREAM = new THREE.Color("#fff3dc");

export function makeDuck() {
  const duck = new THREE.Group();
  const body = new THREE.Group(); // everything except the legs, so it can waddle
  duck.add(body);

  // Which parts get which colour, see paint below.
  const colored = { feathers: [], band: [], wing: [], tip: [], bill: [], underbill: [] };
  const add = (color, parent, geometry, x, y, z) => {
    const mesh = part(parent, geometry, "#ffffff", x, y, z);
    colored[color].push(mesh);
    return mesh;
  };

  const soft = [ // the body fades into a pale belly, see paint
    part(body, loft([ // from the tail to the chest
    [0.93, -0.86, 0.02, 0.01], [0.84, -0.72, 0.14, 0.07], [0.7, -0.52, 0.28, 0.19], [0.58, -0.25, 0.4, 0.31],
    [0.53, 0.05, 0.455, 0.385], [0.56, 0.32, 0.41, 0.39], [0.6, 0.5, 0.3, 0.31], [0.61, 0.6, 0.17, 0.18], [0.61, 0.645, 0.01, 0.01],
    ], 28), "#ffffff"),
    part(body, loft([[0.55, 0.18, 0.36, 0.34], [0.8, 0.29, 0.25, 0.26], [0.98, 0.37, 0.2, 0.2], [1.15, 0.4, 0.2, 0.2]], 24), "#ffffff"), // neck
  ];
  for (const mesh of soft) mesh.material = makeMaterial({ vertexColors: true });
  for (const side of [-1, 0, 1]) { // tail feathers
    const feather = loft([[0.76, -0.55, 0.05, 0.04], [0.86, -0.78, 0.08, 0.035], [0.97, -0.92, 0.06, 0.025], [1.04, -0.95, 0.01, 0.01]], 8);
    add(side ? "wing" : "tip", body, feather, side * 0.07, side ? 0 : 0.03, 0).rotation.y = side * -0.14;
  }

  const head = new THREE.Group();
  head.position.set(0, 1.16, 0.4);
  body.add(head);
  add("feathers", head, new THREE.SphereGeometry(0.34, 28, 20).scale(1, 0.96, 1.02));
  for (const lean of [-1, 0, 1]) { // a tuft that curls back
    const feather = loft([[0.27, 0.04, 0.06, 0.06], [0.37, 0.01, 0.055, 0.055], [0.44, -0.07, 0.04, 0.035], [0.45, -0.14, 0.008, 0.008]], 8);
    const tuft = add(lean ? "feathers" : "wing", head, feather);
    tuft.rotation.z = lean * 0.3;
    tuft.scale.y = lean ? 0.92 : 1.05;
  }
  // The bill is wide and flat, and turns up a little at the end.
  add("bill", head, loft([[0, 0.24, 0.12, 0.1], [-0.02, 0.35, 0.11, 0.07], [-0.06, 0.45, 0.135, 0.035], [-0.05, 0.55, 0.12, 0.028], [-0.035, 0.6, 0.03, 0.012]], 16));
  add("underbill", head, loft([[-0.07, 0.24, 0.1, 0.05], [-0.085, 0.42, 0.1, 0.035], [-0.07, 0.52, 0.08, 0.025], [-0.065, 0.55, 0.01, 0.01]], 12));

  const eyes = [];
  const wings = [];
  const legs = [];
  for (const side of [-1, 1]) {
    eyes.push(part(head, new THREE.SphereGeometry(0.07, 14, 12).scale(0.85, 1.15, 0.7), "#1d1d2b", side * 0.185, 0.07, 0.265));
    part(eyes.at(-1), new THREE.SphereGeometry(0.026, 8, 6), "#ffffff", 0.02, 0.035, 0.04); // glint
    part(head, new THREE.SphereGeometry(0.07, 12, 8).scale(1, 0.6, 0.4), "#ff9b6a", side * 0.225, -0.055, 0.225).rotation.y = side * 0.7; // cheek
    part(head, new THREE.SphereGeometry(0.016, 6, 5), "#5b3a4e", side * 0.045, 0.02, 0.385); // nostril

    // Wings and legs hang from their top end, so rotating them looks right.
    const wing = new THREE.Group();
    wing.position.set(side * 0.4, 0.72, 0.08);
    body.add(wing);
    for (const [low, back, color] of [[-0.21, -0.45, "tip"], [-0.13, -0.57, "wing"], [-0.05, -0.68, "tip"]]) { // long feathers
      add(color, wing, loft([[low - 0.02, 0, 0.03, 0.07], [low, back * 0.6, 0.04, 0.075], [low + 0.05, back, 0.008, 0.02]], 8), side * 0.03);
    }
    add("band", wing, loft([[-0.11, 0.1, 0.03, 0.1], [-0.12, -0.12, 0.062, 0.21], [-0.1, -0.3, 0.05, 0.17], [-0.07, -0.42, 0.028, 0.1], [-0.05, -0.47, 0.006, 0.03]], 14), side * 0.03); // band
    add("wing", wing, loft([[-0.08, 0.2, 0.01, 0.03], [-0.1, 0.08, 0.07, 0.16], [-0.11, -0.1, 0.085, 0.19], [-0.1, -0.25, 0.06, 0.14], [-0.09, -0.32, 0.01, 0.05]], 14), side * 0.03);
    wings.push(wing);

    const leg = new THREE.Group();
    leg.position.set(side * 0.17, 0.26, 0.05);
    duck.add(leg);
    add("bill", leg, new THREE.CylinderGeometry(0.045, 0.035, 0.24, 8), 0, -0.12, 0);
    add("bill", leg, makeFoot(), 0, -0.222, 0.02).rotation.y = side * 0.15;
    legs.push(leg);
  }

  // A webbed foot: three toes with skin between them.
  function makeFoot() {
    const outline = [[0, -0.07], [0.05, 0], [0.15, 0.19], [0.075, 0.175], [0, 0.25], [-0.075, 0.175], [-0.15, 0.19], [-0.05, 0]];
    const shape = new THREE.Shape(outline.map(([x, y]) => new THREE.Vector2(x, y)));
    return new THREE.ExtrudeGeometry(shape, { depth: 0.035, bevelEnabled: false }).rotateX(Math.PI / 2);
  }

  // Call this every frame. "time" is in seconds, and "pose" is "sleep", "eat", "slide" or nothing.
  // "slope" is how steep the slide is.
  function animate(time, moving, swimming, pose, slope = 0) {
    const stride = moving ? Math.sin(time * 11) : 0;
    legs[0].rotation.x = stride * 0.6;
    legs[1].rotation.x = -stride * 0.6;
    body.rotation.z = swimming ? Math.sin(time * 2) * 0.03 : stride * 0.09;
    body.position.y = swimming ? 0 : Math.abs(stride) * 0.04;
    body.rotation.x = 0;
    body.scale.setScalar(1);
    head.rotation.set(0, moving ? 0 : Math.sin(time * 0.7) * 0.5, 0); // looks around
    for (const eye of eyes) eye.scale.y = pose === "sleep" ? 0.15 : 1;
    for (const leg of legs) leg.visible = pose !== "sleep";

    if (pose === "sleep") {
      body.position.y = -0.2; // lies down
      body.scale.y = 1 + Math.sin(time * 1.6) * 0.02; // breathes
      head.rotation.set(0.25, 0, 0.15);
    }
    if (pose === "eat") {
      body.rotation.x = 0.45 + Math.max(0, Math.sin(time * 7)) * 0.2; // bends down and pecks
      head.rotation.set(0.4, 0, 0);
    }
    if (pose === "slide") {
      body.position.y = -0.14; // sits down, with the feet in front
      body.rotation.x = -slope;
      for (const leg of legs) leg.rotation.x = -1.4;
      head.rotation.set(-0.15, 0, 0);
    }
    const flap = pose === "slide" ? 0.9 + Math.sin(time * 20) * 0.2 : moving && !swimming ? 0.15 + Math.abs(stride) * 0.2 : 0.05;
    wings[0].rotation.z = -flap;
    wings[1].rotation.z = flap;
  }

  // Gives the duck new colours, such as paint("blue", "orange"). The feet match the bill.
  function paint(feathers, bill) {
    const shades = {
      feathers: [feathers, 1, 0], band: [feathers, 1, 0.4], wing: [feathers, 0.8, 0], tip: [feathers, 0.55, 0],
      bill: [bill, 1, 0], underbill: [bill, 0.7, 0],
    };
    const back = new THREE.Color(COLORS[feathers]);
    const belly = back.clone().lerp(CREAM, 0.6);
    for (const { geometry } of soft) {
      const { position } = geometry.attributes;
      const colors = [];
      for (let i = 0; i < position.count; i++) {
        const edge = 0.42 + 0.3 * position.getZ(i); // the pale part is higher at the chest than at the tail
        colors.push(...belly.clone().lerp(back, THREE.MathUtils.smoothstep(position.getY(i), edge - 0.06, edge + 0.06)));
      }
      geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    }
    for (const [name, [color, brightness, white]] of Object.entries(shades)) {
      for (const mesh of colored[name]) mesh.material.color.set(COLORS[color]).multiplyScalar(brightness).lerp(CREAM, white);
    }
  }
  paint("yellow", "orange");

  return { duck, animate, paint };
}

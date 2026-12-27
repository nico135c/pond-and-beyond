// Pip's model, and how its parts move. The model faces +z and its feet are at y = 0.
import * as THREE from "three";
import { part } from "./shapes.js";

export const FLOAT_HEIGHT = -0.28; // how deep the duck sits in the water

const FEATHERS = "#ffd43b";
const WINGS = "#f7bf23";
const BILL = "#f08a24";
const LOWER_BILL = "#d97316";

// The colours a duck can choose from. brain.js has the same names.
const COLORS = {
  yellow: "#ffd43b", white: "#f7f5ef", brown: "#9a6a42", blue: "#6db3f2", pink: "#ff9ec4", green: "#7ccf6b",
  purple: "#a98bea", black: "#3a3a42", red: "#e8574c", orange: "#f08a24",
};

export function makeDuck() {
  const duck = new THREE.Group();
  const body = new THREE.Group(); // everything except the legs, so it can waddle
  duck.add(body);

  // The body is a ball with the back end pulled up and narrowed into a tail.
  const ball = new THREE.SphereGeometry(0.5, 40, 28).scale(0.9, 0.78, 1.2);
  const points = ball.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const back = Math.max(0, -points.getZ(i));
    points.setX(i, points.getX(i) * (1 - back * 0.65));
    points.setY(i, points.getY(i) * (1 - back * 0.5) + back ** 2 * 0.85);
    points.setZ(i, points.getZ(i) - back ** 2 * 0.25);
  }
  ball.computeVertexNormals();
  part(body, ball, FEATHERS, 0, 0.55, 0);

  part(body, new THREE.SphereGeometry(0.28, 24, 16).scale(1, 1.2, 1), FEATHERS, 0, 0.88, 0.31); // neck
  const head = new THREE.Group();
  head.position.set(0, 1.16, 0.4);
  body.add(head);
  part(head, new THREE.SphereGeometry(0.33, 32, 24), FEATHERS, 0, 0, 0);
  part(head, new THREE.SphereGeometry(0.15, 20, 12).scale(1, 0.32, 1.25), BILL, 0, -0.04, 0.38); // upper bill
  part(head, new THREE.SphereGeometry(0.12, 20, 12).scale(1, 0.3, 1.2), LOWER_BILL, 0, -0.09, 0.35); // lower bill
  for (const tilt of [-0.5, 0, 0.5]) { // a tuft of feathers
    part(head, new THREE.ConeGeometry(0.035, 0.2, 8), FEATHERS, tilt * 0.1, 0.38, -0.06).rotation.set(-0.5, 0, -tilt);
  }

  const eyes = [];
  const wings = [];
  const legs = [];
  for (const side of [-1, 1]) {
    eyes.push(part(head, new THREE.SphereGeometry(0.055, 16, 12), "#1d1d1f", side * 0.17, 0.08, 0.265));
    part(eyes.at(-1), new THREE.SphereGeometry(0.018, 8, 6), "#ffffff", side * -0.005, 0.025, 0.048); // glint
    part(head, new THREE.SphereGeometry(0.06, 12, 8).scale(1, 0.6, 0.4), "#ffae5c", side * 0.215, -0.04, 0.235); // cheek

    // Wings and legs hang from their top end, so rotating them looks right.
    const wing = new THREE.Group();
    wing.position.set(side * 0.4, 0.72, 0.08);
    body.add(wing);
    part(wing, new THREE.SphereGeometry(0.3, 24, 16).scale(0.25, 0.65, 1.15), WINGS, side * 0.03, -0.13, -0.14).rotation.x = 0.3;
    wings.push(wing);

    const leg = new THREE.Group();
    leg.position.set(side * 0.17, 0.26, 0.05);
    duck.add(leg);
    part(leg, new THREE.CylinderGeometry(0.035, 0.035, 0.24, 8), BILL, 0, -0.12, 0);
    part(leg, new THREE.SphereGeometry(0.13, 16, 8).scale(0.85, 0.2, 1.2), BILL, 0, -0.235, 0.07);
    legs.push(leg);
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
  const parts = [];
  duck.traverse(mesh => mesh.isMesh && parts.push({ mesh, original: `#${mesh.material.color.getHexString()}` }));
  function paint(feathers, bill) {
    const swap = {
      [FEATHERS]: [COLORS[feathers], 1], [WINGS]: [COLORS[feathers], 0.85],
      [BILL]: [COLORS[bill], 1], [LOWER_BILL]: [COLORS[bill], 0.8],
    };
    for (const { mesh, original } of parts) {
      const [color, brightness] = swap[original] ?? [];
      if (color) mesh.material.color.set(color).multiplyScalar(brightness);
    }
  }

  return { duck, animate, paint };
}

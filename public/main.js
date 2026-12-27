// Draws the world and walks Pip to wherever pip.js says to go.
import * as THREE from "three";
import { pip, act, live, addThing, inPond, onPath } from "./pip.js";
import { askNow, become, build, decline, mind, pronouns, say, startOver, think, wakeUp } from "./think.js";
import { addTerrain, heightAt, obstacles, pushOut } from "./terrain.js";
import { makeDuck, FLOAT_HEIGHT } from "./duck.js";
import { makeSplash } from "./splash.js";

const SPEED = 2.5; // units per second
const SWING_SPEED = 1.2; // how fast the camera goes round Pip, in radians per second
const HORIZON = "#d5e8ec"; // the fog and the bottom of the sky share this, so the land fades into the sky

// A Three.js world needs a scene (what exists), a camera (where you look from)
// and a renderer (what draws it onto the page).
const scene = new THREE.Scene();
scene.fog = new THREE.Fog(HORIZON, 18, 75); // starts at 18 units away, hides everything past 75
const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 80);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.shadowMap.enabled = true;
document.body.append(renderer.domElement);

scene.add(new THREE.HemisphereLight("#e8f4ff", "#8aa860", 1.7));
const sun = new THREE.DirectionalLight("#fff0d0", 2.6);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.normalBias = 0.03;
// Shadows are only drawn inside this box. The sun moves along with Pip, so the box does too.
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 70 });
scene.add(sun, sun.target);

const sky = makeSky();
scene.add(sky);
const floating = []; // models in the pond, which bob on the water
const things = await loadThings();
addTerrain(scene, things);

const { duck, animate, paint } = makeDuck();
duck.position.set(pip.x, heightAt(pip.x, pip.z), pip.z);
scene.add(duck);

// Puts the things from public/things in the world, and teaches Pip to use them.
async function loadThings() {
  const loaded = [];
  try {
    for (const thing of await (await fetch("/things.json")).json()) {
      try {
        const { makeModel } = await import(`/things/${thing.id}/model.js`);
        const model = makeModel();
        model.position.set(thing.x, heightAt(thing.x, thing.z), thing.z);
        if (inPond(thing.x, thing.z)) floating.push(model);
        scene.add(model);
        addThing(thing);
        loaded.push(thing);
      } catch (error) {
        console.error(`Skipped ${thing.id}:`, error); // the other things still work
      }
    }
  } catch (error) {
    console.error("Could not load the things. Is the server up to date?", error);
  }
  return loaded;
}
// Pip walks around things, unless they have a height. Pip climbs on those.
obstacles.push(...things.filter(thing => !thing.height));
function climb(x, z) {
  return Math.max(0, ...things.map(thing => (thing.height ?? 0)
    * (1 - THREE.MathUtils.smoothstep(Math.hypot(x - thing.x, z - thing.z), thing.radius - 0.2, thing.radius + 0.2))));
}

// One meter for each need. The browser colours them green, yellow or red.
const meters = {};
for (const need in pip.needs) {
  const label = document.createElement("label");
  meters[need] = Object.assign(document.createElement("meter"), { min: 0, max: 100, low: 25, high: 50, optimum: 100 });
  label.append(need, meters[need]);
  document.getElementById("needs").append(label);
}

// A huge ball around the camera, coloured on the inside from horizon to blue.
function makeSky() {
  const ball = new THREE.SphereGeometry(78, 32, 32);
  const points = ball.attributes.position;
  const colors = [];
  for (let i = 0; i < points.count; i++) {
    const up = THREE.MathUtils.smoothstep(points.getY(i) / 78, 0.02, 0.45);
    const color = new THREE.Color(HORIZON).lerp(new THREE.Color("#5fb0e6"), up);
    colors.push(color.r, color.g, color.b);
  }
  ball.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false }));
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setSize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

// The camera drifts after Pip instead of copying every step.
const watching = duck.position.clone();
let angle = 0; // which side of Pip the camera is on
let swing = 0; // how fast it is going round Pip
let direction = 0; // 1 or -1 while it is avoiding a tree, otherwise 0
function moveCamera(seconds) {
  watching.lerp(duck.position, 1 - Math.exp(-1.5 * seconds));
  const back = 11 * Math.min(Math.max(1, 1.2 / camera.aspect), 1.6); // further away on narrow screens

  // Circle around Pip while a tree is in the way, starting on the side with the shorter way round.
  const side = sideOfTreeInView(back);
  if (side === 0) direction = 0;
  else if (direction === 0) direction = -side;
  swing = THREE.MathUtils.lerp(swing, direction * SWING_SPEED, 1 - Math.exp(-4 * seconds));
  angle += swing * seconds;

  camera.position.set(watching.x + Math.sin(angle) * back, 0, watching.z + Math.cos(angle) * back);
  camera.position.y = Math.max(watching.y + 4.2, heightAt(camera.position.x, camera.position.z) + 2);
  camera.lookAt(watching.x, watching.y + 1.3, watching.z);
  sky.position.copy(camera.position);

  sun.target.position.copy(watching).round();
  sun.position.copy(sun.target.position).add({ x: -14, y: 20, z: 10 });
}

// Looks for a tree close to the line from Pip to the camera.
// Returns 1 or -1 for the side of the line it is on, or 0 if the view is clear.
function sideOfTreeInView(back) {
  for (const { x, z, tall } of obstacles) {
    if (!tall) continue;
    const dx = x - watching.x;
    const dz = z - watching.z;
    const along = dx * Math.sin(angle) + dz * Math.cos(angle);
    const aside = dx * Math.cos(angle) - dz * Math.sin(angle);
    if (along > 0 && along < back + 3 && Math.abs(aside) < 3) return aside < 0 ? -1 : 1;
  }
  return 0;
}

// Runs before every frame. "seconds" makes Pip's speed the same on every screen.
let last = 0;
let inAir = false; // on a slide, before Pip hits the water
const splash = makeSplash(scene);
let thinking = false;
let started = false; // life starts once the duck has a name, see begin
renderer.setAnimationLoop(now => {
  const seconds = Math.min((now - last) / 1000, 0.1);
  last = now;

  for (const model of floating) model.position.y = Math.sin(now / 500 + model.position.x) * 0.02;
  splash.move(seconds);

  const ride = onPath(pip);
  const moving = ride ? false : walk(seconds);
  if (ride) {
    // Things like a slide decide where Pip is, and where Pip ends up.
    pip.x = duck.position.x = ride.x;
    pip.z = duck.position.z = ride.z;
    turnTowards(ride.dx, ride.dz, seconds);
  }

  // Pip is on the ground until it is deep enough to float.
  const ground = heightAt(duck.position.x, duck.position.z);
  let swimming = ground < FLOAT_HEIGHT;
  duck.position.y = swimming ? FLOAT_HEIGHT + Math.sin(now / 400) * 0.02 : ground + climb(duck.position.x, duck.position.z);
  if (ride) {
    const height = heightAt(pip.doing.thing.x, pip.doing.thing.z) + ride.y;
    if (height > duck.position.y) { // still up on it
      duck.position.y = height;
      swimming = false;
      inAir = true;
    } else if (inAir && swimming) {
      splash.start(duck.position.x, duck.position.z);
      inAir = false;
    }
  }
  const climbing = ride?.slope > 0.2;
  const pose = ride ? (climbing || swimming ? null : "slide") : moving ? null : pip.doing?.pose;
  animate(now / 1000, moving || climbing, swimming, pose, ride?.slope);

  if (started) live(pip, seconds, !moving);
  for (const need in meters) meters[need].value = pip.needs[need];
  if (started && !pip.doing && !thinking) decide();

  moveCamera(seconds);
  renderer.render(scene, camera);
});

// Walks Pip a bit towards the goal. Returns false once there.
function walk(seconds) {
  const goal = pushOut({ x: pip.x, z: pip.z }); // nobody can stand inside a tree
  const dx = goal.x - duck.position.x;
  const dz = goal.z - duck.position.z;
  const distance = Math.hypot(dx, dz);
  if (distance > 0.01) {
    const step = Math.min(SPEED * seconds, distance);
    duck.position.x += (dx / distance) * step;
    duck.position.z += (dz / distance) * step;
    pushOut(duck.position);
    turnTowards(dx, dz, seconds);
    return true;
  }
  if (pip.doing?.thing && !pip.doing.thing.height) {
    turnTowards(pip.doing.thing.x - duck.position.x, pip.doing.thing.z - duck.position.z, seconds);
  }
  return false;
}

// Turns Pip a bit, the short way round.
function turnTowards(dx, dz, seconds) {
  const turn = Math.atan2(dx, dz) - duck.rotation.y;
  duck.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, seconds * 8);
}

// Shows the name, colours, gender, traits and the chat. Runs whenever any of them may have changed.
const nameOf = () => mind.duck.name ?? "Pip";
function showDuck() {
  const { colors, gender, traits, chat } = mind.duck;
  if (colors) paint(colors.feathers, colors.bill);
  document.getElementById("name").textContent = nameOf();
  document.getElementById("gender").textContent = gender ? `${gender} (${pronouns().both})` : "";
  document.getElementById("traits").textContent = traits.join(", ");
  document.getElementById("mind").textContent = mind.status;
  document.getElementById("ai").textContent = `AI: ${mind.ai}`;
  const lines = chat.map(({ from, text }) => {
    const line = document.createElement("p");
    line.className = from;
    line.textContent = text;
    return line;
  });
  const log = document.getElementById("log");
  log.replaceChildren(...lines);
  log.scrollTop = log.scrollHeight;
  showRequests();
}

// The list of things the duck asked for.
function showRequests() {
  const list = document.getElementById("requests");
  list.replaceChildren(...mind.duck.requests.map(({ name, why }) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = name;
    const reason = document.createElement("p");
    reason.textContent = `“${why}”`;
    item.append(title, reason,
      button("Start building", async () => note(`Made public/things/${await build(name)}. Shape it in model.js, then reload the page.`)),
      button("No", () => decline(name)));
    return item;
  }));
  document.getElementById("no-requests").hidden = list.children.length > 0;
}

function button(text, action) {
  const element = document.createElement("button");
  element.textContent = text;
  element.onclick = async () => {
    element.disabled = true;
    try {
      await action();
    } catch (error) {
      note(`That didn't work: ${error.message}`);
    }
    showRequests();
  };
  return element;
}

function note(text) {
  const line = document.getElementById("request-note");
  line.textContent = text;
  if (text) line.scrollIntoView({ block: "nearest" });
}

document.getElementById("chat").onsubmit = async event => {
  event.preventDefault();
  const { message, send } = event.target.elements;
  const text = message.value.trim();
  if (!text) return;
  send.disabled = true;
  send.textContent = "…";
  try {
    const decision = await say(pip, text);
    message.value = "";
    if (decision && act(pip, decision)) { // this replaces what the duck was doing
      document.getElementById("status").textContent = `You asked ${nameOf()} to ${pip.doing.text}.`;
    }
    showDuck();
  } catch (error) {
    document.getElementById("mind").textContent = `${nameOf()} can't talk now: ${error.message}`;
  }
  send.disabled = false;
  send.textContent = "Say";
};

// THE INTRO: a new duck hatches and picks a name, colours and a gender before life starts.
const intro = document.getElementById("intro");
const [introText, meetButton, retryButton, skipButton] = ["intro-text", "meet", "retry", "skip"].map(id => document.getElementById(id));

async function hatch(withoutAI) {
  introText.textContent = "An egg is hatching. The duck is choosing a name, colours and a gender…";
  meetButton.hidden = retryButton.hidden = skipButton.hidden = true;
  try {
    await become(withoutAI);
    showDuck();
    const { name, colors, gender } = mind.duck;
    introText.textContent = `Hello, I'm ${name}! ${gender ? `My gender: ${gender} (${pronouns().both}). ` : ""}My feathers are ${colors.feathers} and my bill is ${colors.bill}.`;
    meetButton.textContent = `Meet ${name}`;
    meetButton.hidden = false;
    meetButton.focus();
  } catch (error) {
    introText.textContent = `The duck can't choose right now. ${error.message}`;
    retryButton.hidden = skipButton.hidden = false;
  }
}
meetButton.onclick = begin;
retryButton.onclick = () => hatch(false);
skipButton.onclick = () => hatch(true);

function begin() {
  intro.close();
  started = true;
}

async function open() {
  try {
    await wakeUp();
  } catch (error) {
    console.error("Could not load the duck. Is the server up to date?", error);
    started = true;
    return;
  }
  showDuck();
  if (mind.duck.name) return begin();
  intro.showModal();
  hatch(false);
}
intro.oncancel = event => event.preventDefault(); // Escape doesn't skip it
open();

const askButton = document.getElementById("ask-now");
askButton.onclick = async () => {
  askButton.disabled = true;
  note(`${nameOf()} is thinking of something…`);
  try {
    await askNow(pip);
    note("");
  } catch (error) {
    note(`No new request: ${error.message}`);
  }
  askButton.disabled = false;
  showRequests();
};

document.getElementById("start-over").onclick = async () => {
  const warning = `Delete ${nameOf()} for good? ${pronouns().their} name, colours, gender, traits, chat and requests can't be brought back.\n\n`
    + `Everything you added to the world is permanently deleted too, including your code for it in public/things. Only the bed and food stay.`;
  if (!confirm(warning)) return;
  try {
    await startOver();
    location.reload();
  } catch (error) {
    alert(`That didn't work: ${error.message}`);
  }
};

// Asks Pip's mind what to do next.
async function decide() {
  thinking = true;
  document.getElementById("status").textContent = `${nameOf()} is thinking.`;
  let text;
  try {
    const decision = await think(pip);
    if (pip.doing) { // you asked for something in the meantime
      thinking = false;
      return;
    }
    text = act(pip, decision) ? `${nameOf()} decided to ${pip.doing.text}.` : `${nameOf()} looks confused.`;
  } catch (error) {
    console.error(error);
    text = `${nameOf()} spaced out.`;
  }
  if (!pip.doing) act(pip, { action: "rest" }); // no good answer, so wait a bit before asking again
  document.getElementById("status").textContent = text;
  showDuck();
  thinking = false;
}

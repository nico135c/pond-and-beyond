// Draws the world and walks Pip to wherever pip.js says to go.
import * as THREE from "three";
import { pip, act, actions, live, addThing, catchUp, emergency, idle, inPond, onPath, shortlist, stayUp } from "./pip.js";
import { describe, startStep } from "./plan.js";
import { isBedtime, nextNight } from "./sleep.js";
import { askNow, become, build, create, decline, forget, hello, instinct, mind, pronouns, saveLife, say, startOver, think, throwAway, wakeUp } from "./think.js";
import { addTerrain, heightAt, obstacles, pushOut } from "./terrain.js";
import { makeDuck, FLOAT_HEIGHT } from "./duck.js";
import { hasSound, loadThing, setSound, startUse } from "./stage.js";
import { makeSplash } from "./splash.js";
import { lookAt, makePicture, makeSky } from "./look.js";

const SPEED = 2.5; // units per second
const RUNNING = 2.2; // how many times faster that is
const BORED = 3 * 60; // after this many seconds without a plan, instinct finds something to do
const SWING_SPEED = 1.2; // how fast the camera goes round Pip, in radians per second
const VIEW = 62; // nothing further away is drawn. The planet curves out of sight before that.

// A Three.js world needs a scene (what exists), a camera (where you look from)
// and a renderer (what draws it onto the page).
const scene = new THREE.Scene();
scene.fog = new THREE.Fog("white", 18, VIEW - 4); // showTime gives it the colour of the sky behind it
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, VIEW + 2);
const renderer = new THREE.WebGLRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap; // hard edges
document.body.append(renderer.domElement);
const picture = makePicture(renderer);

const air = new THREE.HemisphereLight();
const sun = new THREE.DirectionalLight(); // or the moon
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = 0.03;
// Shadows are only drawn inside this box. The sun moves along with Pip, so the box does too.
Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, far: 70 });
scene.add(air, sun, sun.target);

const sky = makeSky(VIEW);
scene.add(sky);
const floating = []; // models in the pond, which bob on the water
const stages = {}; // each thing, ready to use
const things = await loadThings();
const terrain = addTerrain(scene, things);

// Gives the sky and the light the real time of day.
let look;
function showTime(date) {
  look = lookAt(date.getHours() + date.getMinutes() / 60);
  scene.fog.color.copy(look.horizon);
  sun.color.copy(look.light.color);
  sun.intensity = look.light.strength;
  air.color.copy(look.air.color);
  air.groundColor.set("#b9a7d6").multiply(look.air.color);
  air.intensity = look.air.strength;
  terrain.showTime(look);
}
showTime(new Date());
setInterval(() => showTime(new Date()), 30 * 1000);

const { duck, animate, paint } = makeDuck();
duck.position.set(pip.x, heightAt(pip.x, pip.z), pip.z);
scene.add(duck);

// Puts the things from public/things in the world, and teaches Pip to use them.
async function loadThings() {
  const loaded = [];
  try {
    for (const thing of await (await fetch("/things.json")).json()) {
      try {
        stages[thing.id] = await loadThing(thing);
        const { model } = stages[thing.id];
        model.position.set(thing.x, heightAt(thing.x, thing.z), thing.z);
        if (inPond(thing.x, thing.z)) floating.push(model);
        scene.add(model);
        addThing(thing);
        loaded.push(thing);
      } catch (error) {
        console.error(`Skipped ${thing.id}:`, error); // the other things still work
        note(`${thing.name} doesn't work: ${error.message}.`);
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

// One meter for each need.
const meters = {};
for (const need in pip.needs) {
  const label = document.createElement("label");
  meters[need] = Object.assign(document.createElement("meter"), { min: 0, max: 100 });
  label.append(need, meters[need]);
  document.getElementById("needs").append(label);
}
function showNeeds() {
  for (const need in meters) fill(meters[need], Math.round(pip.needs[need]));
}
function fill(meter, value) {
  if (meter.value === value && meter.style.length) return;
  meter.value = value;
  meter.style.setProperty("--full", `${value}%`);
  meter.style.setProperty("--color", `var(--${value < 25 ? "red" : value < 50 ? "yellow" : "teal"})`);
}

// The mood is the one to keep an eye on. The rest of the page shows what the duck needs right now.
function showMood({ value, word, going, good, bad, attached, opinions } = {}) {
  if (value === undefined) return; // an older server
  fill(document.querySelector("#mood meter"), Math.round(value));
  document.getElementById("why").textContent = `${word[0].toUpperCase()}${word.slice(1)}, ${going}${[...bad.map(text => `\n− ${text}`), ...good.map(text => `\n+ ${text}`)].join("")}`;
  document.getElementById("mood").title = attached && `${nameOf()} is ${attached}`;
  pip.likings = Object.fromEntries(Object.entries(opinions).map(([name, { liking }]) => [name, liking]));
  pip.gloomy = value < 35;
  const list = document.getElementById("opinions");
  list.replaceChildren(...Object.entries(opinions).map(([name, { liking, why }]) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = `${name} ${liking}/10`;
    item.append(title, ` “${why}”`);
    return item;
  }));
  document.getElementById("opinion-box").hidden = !list.children.length;
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  picture.resize(innerWidth, innerHeight);
}
addEventListener("resize", resize);
resize();

// The camera drifts after Pip instead of copying every step.
const watching = duck.position.clone();
let angle = 0; // which side of Pip the camera is on
let swing = 0; // how fast it is going round Pip
let lift = 0; // how much higher it is, to look over the trees while Pip moves through a forest
let direction = 0; // 1 or -1 while it is avoiding a tree, otherwise 0
function moveCamera(seconds) {
  watching.lerp(duck.position, 1 - Math.exp((pip.doing?.run ? -3 : -1.5) * seconds));
  const back = 11 * Math.min(Math.max(1, 1.2 / camera.aspect), 1.6); // further away on narrow screens

  // Circle around Pip while a tree is in the way, starting on the side with the shorter way round.
  const side = sideOfTreeInView(back);
  if (side === 0) direction = 0;
  else if (direction === 0) direction = -side;
  lift = THREE.MathUtils.lerp(lift, side === 0 ? 0 : 7, 1 - Math.exp((side === 0 ? -0.4 : -2) * seconds));
  swing = THREE.MathUtils.lerp(swing, direction * SWING_SPEED, 1 - Math.exp(-4 * seconds));
  angle += swing * seconds;

  camera.position.set(watching.x + Math.sin(angle) * back, 0, watching.z + Math.cos(angle) * back);
  camera.position.y = Math.max(watching.y + 4.2, heightAt(camera.position.x, camera.position.z) + 2) + lift;
  camera.lookAt(watching.x, watching.y + 1.3, watching.z);
  sky.position.copy(camera.position);
  sky.rotation.y = angle; // the sun stays behind Pip

  sun.target.position.copy(watching).round();
  sun.position.copy(sun.target.position).add({ x: 12 * Math.cos(angle) - 16 * Math.sin(angle), y: 17, z: -12 * Math.sin(angle) - 16 * Math.cos(angle) });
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
let steps = 0; // the time for the duck's movements, which goes faster while it runs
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
  steps += seconds * (moving && pip.doing?.run ? 1.8 : 1);
  animate(steps, moving || climbing, swimming, pose, ride?.slope);

  use(moving);
  if (started) live(pip, seconds, !moving);
  showNeeds();
  if (started && !thinking) decide(seconds);

  moveCamera(seconds);
  terrain.move(now / 1000, duck.position, swimming);
  sky.show(look, now / 1000);
  picture.draw(scene, camera);
});

// Runs the code of the thing that Pip is using now, and stops it when Pip does something else.
let show = null;
function use(moving) {
  const doing = pip.doing;
  if (show && show.doing !== doing) {
    show.stop();
    show = null;
  }
  if (!doing?.thing || (!show && (moving || doing.waiting))) return;
  if (!show) {
    const failed = error => {
      console.error(error);
      note(`${doing.thing.name} has a mistake: ${error.message}. You can fix it in the workshop.`);
    };
    show = { doing, ...startUse(stages[doing.thing.id], doing.made, text => { document.getElementById("mind").textContent = text; }, failed) };
    if (show.seconds) pip.secondsLeft = doing.seconds = show.seconds;
  }
  show.frame(doing.seconds - pip.secondsLeft);
}

// Some things need an idea first, such as what to draw. The duck thinks of it on the way there.
async function getIdea() {
  const doing = pip.doing;
  if (!doing?.waiting) return;
  const wish = doing.step?.wish;
  if (wish) delete doing.step.wish; // only for the first one, because every idea takes a request
  try {
    doing.made = await create(pip, doing.name, wish);
  } catch (error) {
    console.error(error);
    doing.made = { title: "", content: doing.create.example };
  }
  doing.waiting = false;
  if (pip.doing !== doing) return;
  if (doing.made.title) showMaking(doing.made);
  showDuck();
}
function showMaking({ title, again }) {
  document.getElementById("status").textContent = `${nameOf()} is making “${title}”${again ? " again" : ""}.`;
}

// Walks Pip a bit towards the goal. Returns false once there.
function walk(seconds) {
  const goal = pushOut({ x: pip.x, z: pip.z }); // nobody can stand inside a tree
  const dx = goal.x - duck.position.x;
  const dz = goal.z - duck.position.z;
  const distance = Math.hypot(dx, dz);
  if (pip.route.length && (distance < 0.7 || isStuck(distance, seconds))) { // the next corner
    Object.assign(pip, pip.route.shift());
    closest = Infinity;
    return true;
  }
  if (distance > 0.01 && !isStuck(distance, seconds)) {
    const step = Math.min(SPEED * (pip.doing?.run ? RUNNING : pip.gloomy ? 0.7 : 1) * seconds, distance);
    duck.position.x += (dx / distance) * step;
    duck.position.z += (dz / distance) * step;
    pushOut(duck.position);
    turnTowards(dx, dz, seconds);
    return true;
  }
  const facing = pip.doing?.facing ?? (pip.doing?.thing?.height ? null : pip.doing?.thing);
  if (facing) turnTowards(facing.x - duck.position.x, facing.z - duck.position.z, seconds);
  return false;
}

// Is Pip not getting any closer? Then this spot can't be reached, and Pip has to make do with being near it.
let closest = Infinity;
let goingFor = null;
let without = 0; // seconds without getting closer
function isStuck(distance, seconds) {
  if (goingFor !== pip.doing || distance < closest - 0.1) {
    if (goingFor !== pip.doing) closest = Infinity;
    goingFor = pip.doing;
    closest = Math.min(closest, distance);
    without = 0;
  }
  without += seconds;
  return without > 4;
}

// Turns Pip a bit, the short way round.
function turnTowards(dx, dz, seconds) {
  const turn = Math.atan2(dx, dz) - duck.rotation.y;
  duck.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * Math.min(1, seconds * 8);
}

// Shows the name, colours, gender, traits and the chat. Runs whenever any of them may have changed.
const nameOf = () => mind.duck.name ?? "Pip";
function showDuck() {
  const { colors, gender, traits, chat, sleep } = mind.duck;
  if (colors) paint(colors.feathers, colors.bill);
  document.getElementById("name").textContent = nameOf();
  document.getElementById("gender").textContent = gender ? `${gender} (${pronouns().both})` : "";
  showMood(mind.duck.mood);
  document.getElementById("traits").textContent = [mind.duck.mood?.attached, ...traits].filter(Boolean).join(", ");
  if (sleep) pip.bedtime = sleep.bedtime;
  const { from, to } = nextNight(pip.bedtime, new Date());
  const clock = time => new Date(time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  document.getElementById("bedtime").textContent = from <= Date.now() ? `Sleeps until ${clock(to)}` : `Goes to bed at ${clock(from)}`;
  document.getElementById("mind").textContent = mind.status;
  document.getElementById("ai").textContent = `AI: ${[mind.ai, mind.budget].filter(Boolean).join(", ")}`;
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
  showMade();
  showMemories();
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
      button("Start building", async () => { location.href = `/workshop.html#${await build(name)}`; }),
      button("No", () => decline(name)));
    return item;
  }));
  document.getElementById("no-requests").hidden = list.children.length > 0;
}

// What the duck made with things, newest first.
function showMade() {
  const made = (mind.duck.made ?? []).filter(({ action }) => actions[action]?.create).toReversed();
  document.getElementById("made").replaceChildren(...made.map(one => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = one.title;
    const about = document.createElement("small");
    about.textContent = `${dayOf(one.at)}, ${actions[one.action].thing.name}`;
    item.append(title, about, button("Again", () => {
      Object.assign(pip, { x: duck.position.x, z: duck.position.z });
      act(pip, { action: one.action });
      Object.assign(pip.doing, { made: one, waiting: false });
      showMaking({ ...one, again: true });
    }), button("Throw away", () => throwAway(one)));
    return item;
  }));
  document.getElementById("made-box").hidden = !made.length;
}
const dayOf = time => new Date(time).toLocaleDateString(undefined, { day: "numeric", month: "short" });

// What the duck remembers, newest first.
function showMemories() {
  const list = document.getElementById("memories");
  list.replaceChildren(...(mind.duck.memories ?? []).toReversed().map(({ text, at }) => {
    const item = document.createElement("li");
    const day = document.createElement("small");
    day.textContent = dayOf(at);
    item.append(day, ` ${text} `, button("Forget", () => forget(text)));
    return item;
  }));
  document.getElementById("no-memories").hidden = list.children.length > 0;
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
    showMade();
    showMemories();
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
    const { plan, sulks } = await say({ ...pip, x: duck.position.x, z: duck.position.z }, text, obstacles);
    message.value = "";
    if (plan.length) { // this replaces what the duck was doing
      const first = plan.find(({ kind }) => kind === "use");
      if (first) first.wish = text; // what you said, in case the duck creates something with it
      pip.plan = plan;
      pip.doing = null;
    } else if (!sulks && isBedtime(pip.bedtime, new Date())) {
      stayUp(pip);
      document.getElementById("status").textContent = `You woke ${nameOf()} up.`;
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
  if (mind.duck.name) {
    const { seenAt } = mind.duck;
    continueLife();
    begin();
    await hello(seenAt).catch(error => console.error("The duck didn't notice you:", error));
    return showDuck();
  }
  intro.showModal();
  hatch(false);
}
// Picks up where the duck was when you closed the page.
function continueLife() {
  const { needs, place, plan, seenAt } = mind.duck;
  if (needs) Object.assign(pip.needs, needs);
  if (!place) return;
  Object.assign(pip, place);
  catchUp(pip, seenAt, Date.now());
  // Goes on with the plan if you were only gone for a moment.
  if (Date.now() - seenAt < 10 * 60 * 1000) pip.plan = (plan ?? []).filter(({ kind, action }) => kind !== "use" || actions[action]);
  if (isBedtime(pip.bedtime, new Date()) && !pip.plan.length) { // in bed already
    act(pip, { action: shortlist(pip)[0] });
    document.getElementById("status").textContent = `${nameOf()} is asleep.`;
  }
  duck.position.set(pip.x, heightAt(pip.x, pip.z), pip.z);
  watching.copy(duck.position);
}
addEventListener("pagehide", () => started && saveLife(pip, duck.position));

// The mood also changes when nothing happens.
setInterval(async () => {
  if (!started) return;
  await saveLife(pip, duck.position);
  showMood(mind.duck.mood);
}, 60 * 1000);

intro.oncancel = event => event.preventDefault(); // Escape doesn't skip it
open();

const soundBox = document.getElementById("sound");
soundBox.checked = hasSound();
soundBox.onchange = () => setSound(soundBox.checked);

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
  const warning = `Delete ${nameOf()} for good? ${pronouns().their} name, colours, gender, traits, memories, chat and requests can't be brought back.\n\n`
    + `Everything you added to the world is permanently deleted too, including your code for it in public/things. Only the bed and food stay.`;
  if (!confirm(warning)) return;
  try {
    await startOver();
    location.reload();
  } catch (error) {
    alert(`That didn't work: ${error.message}`);
  }
};

// Runs before every frame, and finds something to do when Pip has nothing to do.
let unplanned = 0; // seconds since Pip last did something
async function decide(seconds) {
  const tell = text => { document.getElementById("status").textContent = `${nameOf()} ${text}.`; };
  const begin = (start, text) => {
    Object.assign(pip, { x: duck.position.x, z: duck.position.z }); // from where Pip really is
    start();
    unplanned = 0;
    if (!pip.doing) return;
    tell(text ?? `decided to ${pip.doing.text}`);
    getIdea();
    saveLife(pip, duck.position, pip.doing.text);
    showDuck();
  };
  unplanned += seconds;

  // Being very hungry or tired goes first, also in the middle of a plan. The plan goes on after that.
  const urgent = emergency(pip);
  if (urgent) {
    return begin(() => act(pip, { action: urgent }), `really has to ${actions[urgent].text}${pip.plan.length ? " first" : ""}`);
  }
  if (pip.doing && !(pip.doing.idle && pip.plan.length)) return;
  if (pip.plan.length) return begin(() => startStep(pip), `decided to ${describe(pip.plan[0])}`);
  if (isBedtime(pip.bedtime, new Date())) return begin(() => act(pip, { action: shortlist(pip)[0] }));

  thinking = true;
  const plan = await think({ ...pip, x: duck.position.x, z: duck.position.z }, obstacles);
  thinking = false;
  showDuck();
  if (pip.doing || pip.plan.length) return; // you asked for something in the meantime
  if (plan.length) pip.plan = plan;
  else if (unplanned > BORED) begin(() => act(pip, instinct(pip)));
  else {
    idle(pip);
    tell("is looking around");
  }
}

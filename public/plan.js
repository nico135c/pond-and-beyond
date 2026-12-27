// The duck's senses, and its plans. The senses tell the AI in words where the duck is and what is around it.
// The AI answers with steps, and this turns them into places to walk to. Only data here, no drawing.
import { act, actions, inPond, POND, WORLD_RADIUS } from "./pip.js";
import { isBedtime } from "./sleep.js";

const DIRECTIONS = { north: [0, -1], "north-east": [1, -1], east: [1, 0], "south-east": [1, 1], south: [0, 1], "south-west": [-1, 1], west: [-1, 0], "north-west": [-1, -1] };
const EDGE = WORLD_RADIUS - 6; // how far from the middle a lap around the world is
const LAP_GAP = 1.3; // how far from something the duck walks around it
const MOST = { steps: 12, times: 100, meters: 2 * WORLD_RADIUS, seconds: 10 * 60 };
const MOVING = { walk: { fun: 0.08, food: -0.01 }, run: { fun: 0.12, food: -0.03 } }; // what it does to the needs, per second

// THE SENSES
// Every place the duck knows: the pond, your things, and the nearest tree of each kind. "obstacles" are the trees and rocks.
export function placesFor(pet, obstacles) {
  const things = [...new Set(Object.values(actions).map(({ thing }) => thing).filter(Boolean))];
  const nearest = {};
  for (const spot of obstacles) {
    if (!spot.kind || Math.hypot(spot.x, spot.z) > WORLD_RADIUS - 2) continue;
    if (!nearest[spot.kind] || awayFrom(pet, spot) < awayFrom(pet, nearest[spot.kind])) nearest[spot.kind] = spot;
  }
  return [
    { name: "the pond", ...POND },
    ...things.map(({ name, x, z, radius }) => ({ name: `the ${name.toLowerCase()}`, x, z, radius })),
    ...Object.entries(nearest).map(([kind, { x, z, radius }]) => ({ name: `the nearest ${kind}`, x, z, radius })),
    { name: "the middle of the world", x: 0, z: 0, radius: 0 },
    { name: "the edge of the world", x: 0, z: 0, radius: EDGE, edge: true },
  ];
}

const awayFrom = (pet, { x, z, radius }) => Math.hypot(x - pet.x, z - pet.z) - radius;

function directionTo(dx, dz) {
  return Object.keys(DIRECTIONS)[(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];
}

function whereIs(pet, place) {
  if (place.edge) return `${place.name} ${Math.round(EDGE - Math.hypot(pet.x, pet.z))} m to the ${directionTo(pet.x, pet.z)}`;
  const away = Math.round(awayFrom(pet, place));
  return away < 2 ? `${place.name} right next to you` : `${place.name} ${away} m to the ${directionTo(place.x - pet.x, place.z - pet.z)}`;
}

// What the duck notices, in words for the AI.
export function senses(pet, places, date = new Date()) {
  const time = date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const wet = inPond(pet.x, pet.z);
  const [now, ...later] = pet.plan ?? [];
  return `It is ${time}${isBedtime(pet.bedtime, date) ? ", at night" : ""}. You are ${wet ? "swimming in the pond" : "standing on the grass"}. `
    + `The world is a round land, ${2 * WORLD_RADIUS} m wide. You sense: ${places.filter(place => !(wet && place.name === "the pond")).map(place => whereIs(pet, place)).join(", ")}. `
    + (now ? `You are busy with this: ${describe(now)}. ${later.length ? `After that: ${later.map(describe).join(", ")}. ` : ""}`
      : pet.doing?.text ? `You are busy with this: ${pet.doing.text}. ` : "");
}

// THE PLAN
// What the AI can choose from for each step, see brain.js. "go for a walk" picks a random spot, and the AI can do better than that.
export const abilities = () => Object.entries(actions).filter(([name]) => !["wander", "rest"].includes(name)).map(([, { text }]) => text);
export const targets = places => [...places.map(place => place.name), ...Object.keys(DIRECTIONS)];

// Turns the AI's steps into steps the duck can do, and drops what is impossible.
export function toPlan(answer, places) {
  const between = (value, least, most) => Math.min(most, Math.max(least, Number(value) || least));
  return (answer ?? []).slice(0, MOST.steps).flatMap(({ do: what, target, times, amount, run }) => {
    const left = Math.round(between(times, 1, MOST.times));
    const place = places.find(({ name }) => name === target);
    const action = Object.keys(actions).find(name => actions[name].text === what);
    if (action) return { kind: "use", action, left, times: left };
    if (what === "wait") return { kind: "wait", seconds: between(amount, 3, MOST.seconds), left: 1 };
    if (place) {
      const kind = { "go to": "go", "walk towards": "go", "lap around": "lap", "look at": "look" }[what];
      return kind ? { kind, place, run: Boolean(run), left: kind === "lap" ? left : 1, times: left } : [];
    }
    if (DIRECTIONS[target] && ["go to", "walk towards"].includes(what)) {
      return { kind: "walk", direction: target, meters: Math.round(between(amount || 15, 1, MOST.meters)), run: Boolean(run), left: 1 };
    }
    return [];
  });
}

// Finishes the sentence "The duck decided to ...".
export function describe({ kind, place, run, times, left, direction, meters, action }) {
  const goes = run ? "run" : "walk";
  if (kind === "use") return actions[action].text + (times > 1 ? `, ${times - left + 1} of ${times}` : "");
  if (kind === "lap") return `${goes} around ${place.edge ? "the whole world" : place.name}${times > 1 ? `, lap ${times - left + 1} of ${times}` : ""}`;
  if (kind === "go") return `${goes} to ${place.name}`;
  if (kind === "walk") return `${goes} ${meters} m to the ${direction}`;
  if (kind === "look") return `look at ${place.name}`;
  return "wait";
}

// Starts the first step of the plan, or goes on with it. pip.js takes the step off the plan when it is done.
export function startStep(pet) {
  const step = pet.plan[0];
  if (step.kind === "use") {
    if (!act(pet, { action: step.action })) return pet.plan.shift(); // the thing is gone
    pet.doing = { ...pet.doing, step };
    return;
  }
  const { place, run } = step;
  pet.doing = { text: describe(step).replace(/, lap .*/, ""), seconds: 0.1, effects: {}, step, run, moving: MOVING[run ? "run" : "walk"] };
  pet.route = [];
  if (step.kind === "lap") pet.route = lapAround(pet, place);
  if (step.kind === "go") pet.route = [besides(pet, place)];
  if (step.kind === "walk") {
    const [dx, dz] = DIRECTIONS[step.direction];
    const long = step.meters / Math.hypot(dx, dz);
    pet.route = [inside({ x: pet.x + dx * long, z: pet.z + dz * long })];
  }
  if (step.kind === "wait") pet.doing.seconds = step.seconds;
  if (step.kind === "look") Object.assign(pet.doing, { seconds: 4, facing: place.edge ? { x: pet.x * 9, z: pet.z * 9 } : place });
  pet.secondsLeft = pet.doing.seconds;
  if (pet.route.length) Object.assign(pet, pet.route.shift());
}

// The closest spot next to a place.
function besides(pet, { x, z, radius, edge }) {
  const angle = Math.atan2(pet.z - z, pet.x - x);
  const away = edge ? radius : radius && radius + 0.7;
  return inside({ x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away });
}

// One time all the way round, starting at the closest spot.
function lapAround(pet, { x, z, radius, edge }) {
  const away = edge ? radius : Math.max(2, radius + LAP_GAP);
  const start = Math.atan2(pet.z - z, pet.x - x);
  const points = Math.max(12, Math.ceil((away * 2 * Math.PI) / 4));
  return Array.from({ length: points + 1 }, (_, i) => {
    const angle = start + (i / points) * 2 * Math.PI;
    return inside({ x: x + Math.cos(angle) * away, z: z + Math.sin(angle) * away });
  });
}

function inside({ x, z }) {
  const part = Math.min(1, WORLD_RADIUS / (Math.hypot(x, z) || 1));
  return { x: x * part, z: z * part };
}

// Pip's body and brain. Only data here, no drawing, so this can move to the server later.
import { helps } from "./mood.js";
import { BEDTIME, SLEEP_HOURS, isBedtime, secondsUntilMorning } from "./sleep.js";

export const WORLD_RADIUS = 100; // how far from the middle Pip can go
const WANDER_DISTANCE = 25; // how far one walk goes
export const PIP_SIZE = 0.5;
export const POND = { x: 3, z: -1, radius: 3 };

// How much of each need Pip loses per second while awake. Food and fun last about an hour, but sleep lasts a day.
const HOUR = 60 * 60;
const NEEDS_FALL = { sleep: 75 / ((24 - SLEEP_HOURS) * HOUR), food: 80 / HOUR, fun: 100 / HOUR };
const CRITICAL = 15; // below this Pip really needs food or sleep, and does something about it without asking the AI
const SUPPER = 40; // Pip doesn't go to bed with less food than this
const NIGHT = { sleep: 100, food: -30 }; // what a whole night of sleep does

export const pip = {
  x: -3, z: 2, // where to go. main.js does the walking.
  needs: { sleep: 70, food: 70, fun: 70 }, // 100 is great, 0 is terrible
  doing: null, // the action that is going on
  bedtime: BEDTIME, // the hour when the night starts for Pip, see sleep.js
  secondsLeft: 0, // how long it still takes once Pip is there
  route: [], // where to go after x and z, for walks with corners such as a lap
  plan: [], // the steps the AI came up with, see plan.js
  likings: {}, // how much Pip likes each thing, by its name, from 0 to 10
};

// THE BODY: everything Pip can do. Things add their own actions, see addThing.
//   text     what to do, as in "Pip decided to go to bed"
//   go       picks the place to do it. Without it, Pip stays put.
//   seconds  how long it takes once Pip is there
//   effects  what it does to Pip's needs. A negative number is a cost.
export const actions = {
  wander: {
    text: "go for a walk",
    go(pet) {
      const around = { x: pet.x, z: pet.z, radius: WANDER_DISTANCE };
      do goSomewhereIn(pet, around);
      while (Math.hypot(pet.x, pet.z) > WORLD_RADIUS); // outside the world, so pick again
    },
    seconds: 3,
    effects: { fun: 10 },
  },
  swim: {
    text: "swim in the pond",
    go(pet) { goSomewhereIn(pet, { ...POND, radius: POND.radius * 0.7 }); },
    seconds: 8,
    effects: { fun: 30, food: -5 },
  },
  rest: { text: "take a break", seconds: 5, effects: { sleep: 0.2 } },
};

function goSomewhereIn(pet, circle) {
  const angle = Math.random() * Math.PI * 2;
  const distance = Math.random() * circle.radius;
  pet.x = circle.x + Math.cos(angle) * distance;
  pet.z = circle.z + Math.sin(angle) * distance;
}

// Teaches Pip to use a thing. "thing" is what its thing.json says, plus the folder name as its id.
// The bed in things/bed becomes the action "bed.sleep".
export function addThing(thing) {
  for (const [name, use] of Object.entries(thing.uses)) {
    actions[`${thing.id}.${name}`] = {
      effects: {},
      ...use,
      thing,
      go(pet) {
        if (use.path) { // start at the beginning of the path
          pet.x = thing.x + use.path[0].x;
          pet.z = thing.z + use.path[0].z;
          return;
        }
        // Pip gets on things that have a height, and stands beside the others: in front to create something, or else on the nearest side.
        const away = thing.height ? 0 : thing.radius + PIP_SIZE;
        const angle = use.create ? Math.PI / 2 : Math.atan2(pet.z - thing.z, pet.x - thing.x);
        pet.x = thing.x + Math.cos(angle) * away;
        pet.z = thing.z + Math.sin(angle) * away;
      },
    };
  }
}

// INSTINCT: what Pip does without an AI.
// The action that Pip can't do without any longer, if there is one. It goes before everything else, also before a plan.
export function emergency(pet, date = new Date()) {
  if (isAsleep(pet)) return null;
  for (const need of ["food", "sleep"]) {
    const least = need === "food" && isBedtime(pet.bedtime, date) ? SUPPER : CRITICAL;
    if (pet.needs[need] >= least || pet.doing?.effects?.[need] > 1) continue; // fine, or working on it
    if (need === "sleep") return sleepAction();
    const best = Object.keys(actions).sort((a, b) => (actions[b].effects.food ?? 0) - (actions[a].effects.food ?? 0))[0];
    if (actions[best].effects.food > 0) return best;
  }
  return null;
}

// Up to three actions that make the most sense right now, best first. The local AI is too small to make plans, so it picks
// one of these. Eating and sleeping are only in it when Pip needs them.
export function shortlist(pet, date = new Date()) {
  if (isBedtime(pet.bedtime, date)) return [sleepAction()];
  const score = ({ effects }) => {
    let total = Math.random() * 500; // so Pip isn't too predictable
    for (const [need, value] of Object.entries(pet.needs)) {
      const change = limit(value + (effects[need] ?? 0)) - value;
      total += change * (100 - value); // the lower a need is, the more it counts
    }
    return total;
  };
  const scored = Object.entries(actions)
    .filter(([, { pose, effects }]) => (pose !== "sleep" || pet.needs.sleep < 25) && (!(effects.food > 0) || pet.needs.food < 25))
    .map(([name, action]) => ({ name, score: score(action) }))
    .sort((a, b) => b.score - a.score);
  return scored
    .slice(0, 3)
    .filter(option => option.score > scored[0].score - 1500) // when a need is urgent, only what helps is left
    .map(({ name }) => name);
}

// Where to sleep: in the first thing made for that, or else on the spot.
const sleepAction = () => Object.keys(actions).find(name => actions[name].pose === "sleep") ?? "rest";

// Returns false for unknown actions, because an AI can answer with anything.
export function act(pet, decision, date = new Date()) {
  if (!Object.hasOwn(actions, decision?.action)) return false;
  // Pip waits with a thing that needs an idea first, see main.js.
  pet.doing = { ...actions[decision.action], name: decision.action, waiting: Boolean(actions[decision.action].create) };
  const help = helps(pet.likings?.[pet.doing.thing?.name]);
  const liked = (effects, least = 0) => Object.fromEntries(Object.entries(effects).map(([need, amount]) => [need, amount > 0 ? amount * Math.max(least, help) : amount]));
  pet.doing.effects = liked(pet.doing.effects);
  if (isBedtime(pet.bedtime, date) && decision.action === sleepAction()) {
    const seconds = secondsUntilMorning(pet.bedtime, date);
    const part = seconds / (SLEEP_HOURS * HOUR);
    const effects = liked(Object.fromEntries(Object.entries(NIGHT).map(([need, amount]) => [need, amount * part])), 0.7);
    pet.doing = { ...pet.doing, text: "sleep until the morning", pose: "sleep", seconds, effects, allNight: true };
  }
  pet.secondsLeft = pet.doing.seconds;
  pet.route = [];
  pet.doing.go?.(pet);
  return true;
}

export const isAsleep = pet => Boolean(pet.doing?.allNight);

// Pip stands around and looks at the world, until it is time for another plan.
export function idle(pet) {
  pet.doing = { text: "look around", seconds: 15, effects: {}, idle: true };
  pet.secondsLeft = pet.doing.seconds;
}

// Keeps Pip up for a while at night, because you are talking.
export function stayUp(pet) {
  pet.doing = { text: "stay up for a bit", seconds: 45, effects: {} };
  pet.secondsLeft = pet.doing.seconds;
}

// What happened to Pip's needs while nobody was looking: sleeping at night, and eating and playing when needed.
export function catchUp(pet, from, to) {
  const step = 10 * 60;
  if (to - from < step * 1000) return;
  for (let time = from; time < to; time += step * 1000) {
    const asleep = isBedtime(pet.bedtime, new Date(time));
    pet.needs.sleep = limit(pet.needs.sleep + (asleep ? NIGHT.sleep / (SLEEP_HOURS * HOUR) : -NEEDS_FALL.sleep) * step);
  }
  for (const need of ["food", "fun"]) pet.needs[need] = Math.max(60, pet.needs[need]);
}

// Lets time pass. "arrived" says whether Pip has reached the goal, because actions only work there.
export function live(pet, seconds, arrived) {
  if (pet.doing?.waiting) arrived = false;
  if (!isAsleep(pet) || !arrived) {
    for (const need in pet.needs) pet.needs[need] = limit(pet.needs[need] - NEEDS_FALL[need] * seconds);
  }
  if (!pet.doing) return;
  if (!arrived) {
    for (const need in pet.doing.moving) pet.needs[need] = limit(pet.needs[need] + pet.doing.moving[need] * seconds);
    return;
  }

  // The effects come in bit by bit, so the meters move smoothly.
  const time = Math.min(seconds, pet.secondsLeft);
  for (const need in pet.needs) {
    const effect = pet.doing.effects[need] ?? 0;
    pet.needs[need] = limit(pet.needs[need] + effect * (time / pet.doing.seconds));
  }
  pet.secondsLeft -= time;
  if (pet.secondsLeft > 0) return;
  const { step } = pet.doing;
  if (step && --step.left <= 0) pet.plan = pet.plan.filter(other => other !== step);
  pet.doing = null; // done, time for the next step or a new decision
}

// Where Pip is on the path of the thing in use, such as a slide. Null when not on one.
// "y" is the height above the ground at the thing, and "slope" is how steep it goes up or down.
export function onPath(pet) {
  const { path, thing, seconds } = pet.doing ?? {};
  const time = seconds - pet.secondsLeft;
  if (!path || time <= 0) return null; // no path, or still walking to it
  const next = path.find(point => point.at > time) ?? path.at(-1);
  const last = path[Math.max(0, path.indexOf(next) - 1)];
  const part = Math.min(1, (time - last.at) / (next.at - last.at));
  const between = axis => last[axis] + (next[axis] - last[axis]) * part;
  const [dx, dz] = [next.x - last.x, next.z - last.z];
  return {
    x: thing.x + between("x"), y: between("y"), z: thing.z + between("z"),
    dx, dz, slope: Math.atan2(next.y - last.y, Math.hypot(dx, dz)),
  };
}

function limit(value) {
  return Math.min(100, Math.max(0, value));
}

export function inPond(x, z) {
  return Math.hypot(x - POND.x, z - POND.z) < POND.radius;
}

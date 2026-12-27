// Pip's body and brain. Only data here, no drawing, so this can move to the server later.

export const WORLD_RADIUS = 100; // how far from the middle Pip can go
const WANDER_DISTANCE = 25; // how far one walk goes
export const PIP_SIZE = 0.5;
export const POND = { x: 3, z: -1, radius: 3 };

// How much of each need Pip loses per second.
const NEEDS_FALL = { sleep: 0.15, food: 0.2, fun: 0.25 };

export const pip = {
  x: -3, z: 2, // where to go. main.js does the walking.
  needs: { sleep: 70, food: 70, fun: 70 }, // 100 is great, 0 is terrible
  doing: null, // the action that is going on
  secondsLeft: 0, // how long it still takes once Pip is there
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
    effects: { fun: 30, sleep: -5 },
  },
  rest: { text: "take a break", seconds: 5, effects: { sleep: 3 } },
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
        // Pip gets on things that have a height, and stands beside the others, on the nearest side.
        const away = thing.height ? 0 : thing.radius + PIP_SIZE;
        const angle = Math.atan2(pet.z - thing.z, pet.x - thing.x);
        pet.x = thing.x + Math.cos(angle) * away;
        pet.z = thing.z + Math.sin(angle) * away;
      },
    };
  }
}

// INSTINCT: up to three actions that make the most sense right now, best first.
// The AI picks one of them, see think.js. A tiny AI choosing from everything would forget to eat.
export function shortlist(pet) {
  const score = ({ effects }) => {
    let total = Math.random() * 500; // so Pip isn't too predictable
    for (const [need, value] of Object.entries(pet.needs)) {
      const change = limit(value + (effects[need] ?? 0)) - value;
      total += change * (100 - value); // the lower a need is, the more it counts
    }
    return total;
  };
  const scored = Object.entries(actions)
    .map(([name, action]) => ({ name, score: score(action) }))
    .sort((a, b) => b.score - a.score);
  return scored
    .slice(0, 3)
    .filter(option => option.score > scored[0].score - 1500) // when a need is urgent, only what helps is left
    .map(({ name }) => name);
}

// Returns false for unknown actions, because an AI can answer with anything.
export function act(pet, decision) {
  if (!Object.hasOwn(actions, decision?.action)) return false;
  pet.doing = actions[decision.action];
  pet.secondsLeft = pet.doing.seconds;
  pet.doing.go?.(pet);
  return true;
}

// Lets time pass. "arrived" says whether Pip has reached the goal, because actions only work there.
export function live(pet, seconds, arrived) {
  for (const need in pet.needs) pet.needs[need] = limit(pet.needs[need] - NEEDS_FALL[need] * seconds);
  if (!pet.doing || !arrived) return;

  // The effects come in bit by bit, so the meters move smoothly.
  const time = Math.min(seconds, pet.secondsLeft);
  for (const need in pet.needs) {
    const effect = pet.doing.effects[need] ?? 0;
    pet.needs[need] = limit(pet.needs[need] + effect * (time / pet.doing.seconds));
  }
  pet.secondsLeft -= time;
  if (pet.secondsLeft <= 0) pet.doing = null; // done, time for a new decision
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

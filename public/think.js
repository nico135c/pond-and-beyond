// Talks to the duck's mind on the server. The server answers with the duck as it is now,
// so the name, colours, gender, traits and chat are always up to date here.
import { actions, isAsleep, shortlist } from "./pip.js";
import { abilities, placesFor, senses, targets, toPlan } from "./plan.js";

export const mind = {
  duck: { name: null, colors: null, gender: null, pronouns: null, traits: [], memories: [], made: [], chat: [], requests: [] },
  ai: "", // which AI the duck uses
  budget: "", // how many requests are used today
  status: "", // shown on the page, so you can see who is deciding
};

// The words for this duck, and neutral ones until it has chosen.
const PRONOUNS = {
  she: { both: "she/her", their: "Her" },
  he: { both: "he/him", their: "His" },
  they: { both: "they/them", their: "Their" },
};
export const pronouns = () => PRONOUNS[mind.duck.pronouns] ?? PRONOUNS.they;

// "leaving" lets the message arrive even when the page is closing.
async function send(path, data, leaving = false) {
  const response = await fetch(path, data && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
    keepalive: leaving,
  });
  const answer = await response.json();
  if (answer.duck) mind.duck = answer.duck;
  if (answer.ai) mind.ai = answer.ai;
  mind.budget = answer.budget ?? mind.budget;
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

export async function wakeUp() {
  await send("/duck");
}

// Tells the duck that you are here. It may say something if you were away for long.
export async function hello(since) {
  await send("/hello", { since });
}

// A new duck picks a name, colours and a gender.
export async function become(withoutAI = false) {
  await send("/become", { withoutAI });
}

// Deletes everything about this duck, and the things you added.
export async function startOver() {
  await send("/reset", {});
}

// What the AI has to know to make a plan.
function situation(pet, places) {
  return { needs: pet.needs, senses: senses(pet, places), abilities: abilities(), targets: targets(places) };
}

// The AI looks at the duck's senses and makes a plan. Returns an empty one when it isn't time for that yet, or it didn't work.
export async function think(pet, obstacles) {
  const places = placesFor(pet, obstacles);
  try {
    const options = shortlist(pet).map(name => actions[name].text);
    const { plan, thought, why } = await send("/think", { ...situation(pet, places), options });
    whyNot = why ?? "";
    if (plan) mind.status = thought ? `“${thought}”` : `Decided by ${mind.ai}`;
    return toPlan(plan, places);
  } catch (error) {
    whyNot = `because ${error.message}`;
    return [];
  }
}

// For when there is no plan for a long time: the best thing to do right now.
let whyNot = "";
export function instinct(pet) {
  mind.status = `Decided by instinct${whyNot && `, ${whyNot}`}`;
  return { action: shortlist(pet)[0] };
}

// Saves how the duck is doing. "did" is what it just started doing.
export async function saveLife({ needs, plan }, { x, z }, did) {
  try {
    await send("/life", { needs, plan, place: { x, z }, did }, true);
  } catch (error) {
    console.error("Could not save the duck:", error);
  }
}

// The duck comes up with something to make, or repeats something. "wish" is what you said, if you asked for it.
export async function create(pet, action, wish) {
  return (await send("/create", { needs: pet.needs, action, wish })).made;
}

export async function throwAway({ action, title }) {
  await send("/throw-away", { action, title });
}

export async function forget(text) {
  await send("/forget", { text });
}

// Makes the duck ask for something right now.
export async function askNow(pet) {
  await send("/ask", { needs: pet.needs });
}

// Makes the starter files for something the duck asked for, and returns the name of their folder.
export async function build(name) {
  const { folder } = await send("/build", { name });
  return folder;
}

export async function decline(name) {
  await send("/decline", { name });
}

// Says something to the duck. Returns the plan the duck makes because of it, if any,
// and whether it "sulks" because it is out of requests.
export async function say(pet, message, obstacles) {
  const places = placesFor(pet, obstacles);
  const { by, plan, sulks } = await send("/chat", { ...situation(pet, places), message, asleep: isAsleep(pet) });
  mind.status = `Answered by ${by}`;
  return { plan: toPlan(plan, places), sulks };
}

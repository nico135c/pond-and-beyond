// Talks to the duck's mind on the server. The server answers with the duck as it is now,
// so the name, colours, gender, traits and chat are always up to date here.
import { actions, shortlist } from "./pip.js";

export const mind = {
  duck: { name: null, colors: null, gender: null, pronouns: null, traits: [], chat: [], requests: [] },
  ai: "", // which AI the duck uses
  status: "", // shown on the page, so you can see who is deciding
};

// The words for this duck, and neutral ones until it has chosen.
const PRONOUNS = {
  she: { both: "she/her", their: "Her" },
  he: { both: "he/him", their: "His" },
  they: { both: "they/them", their: "Their" },
};
export const pronouns = () => PRONOUNS[mind.duck.pronouns] ?? PRONOUNS.they;

async function send(path, data) {
  const response = await fetch(path, data && {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const answer = await response.json();
  if (answer.duck) mind.duck = answer.duck;
  if (answer.ai) mind.ai = answer.ai;
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

export async function wakeUp() {
  await send("/duck");
}

// A new duck picks a name, colours and a gender.
export async function become(withoutAI = false) {
  await send("/become", { withoutAI });
}

// Deletes everything about this duck, and the things you added.
export async function startOver() {
  await send("/reset", {});
}

// The AI picks from a few actions that make sense right now. If it doesn't, instinct takes the first one.
export async function think(pet) {
  const options = shortlist(pet);
  try {
    const texts = options.map(name => actions[name].text);
    const { action } = await send("/think", { needs: pet.needs, options: texts });
    if (!action) {
      mind.status = "Decided by instinct, to save the free AI limit";
      return { action: options[0] };
    }
    mind.status = `Decided by ${mind.ai}`;
    return { action: options[texts.indexOf(action)] };
  } catch (error) {
    mind.status = `Decided by instinct: ${error.message}`;
    return { action: options[0] };
  }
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

// Says something to the duck. Returns the action the duck wants to do because of it, or null.
export async function say(pet, message) {
  const names = Object.keys(actions);
  const options = names.map(name => actions[name].text);
  const { by, action } = await send("/chat", { needs: pet.needs, message, options });
  mind.status = `Answered by ${by}`;
  return action && { action: names[options.indexOf(action)] };
}

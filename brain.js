// The duck's mind: what we ask the AI, and what we do with its answers.
// The local model is tiny, so every question is short and has examples or a fixed list of answers.
import { ask, askWithBackup } from "./ai.js";

export const FEATHERS = ["yellow", "white", "brown", "blue", "pink", "green", "purple", "black", "red"];
export const BILLS = ["orange", "yellow", "red", "pink", "black", "blue"];
const PRONOUNS = ["she", "he", "they"];
const MAX_TRAITS = 5;
const MOMENTS_PER_TRAIT = 10;
const NOTHING = "nothing";
const MAX_REQUESTS = 3; // open at the same time
const ASK_EVERY = 10 * 60 * 1000; // milliseconds
const NEEDS = ["sleep", "food", "fun"];

const object = properties => ({ type: "object", properties, required: Object.keys(properties) });
const oneOf = list => ({ type: "string", enum: list });
const user = content => ({ role: "user", content });
const answered = content => ({ role: "assistant", content: JSON.stringify(content) });

// What the AI fills in when a duck chooses a gender.
const GENDER = {
  gender: { type: "string", description: "The gender, in one or two words. Not a pronoun, and duckling is not a gender" },
  pronouns: oneOf(PRONOUNS),
};
// In a random order, because an AI likes to pick the first one.
const anyGender = () => `For example: ${shuffled(["girl", "boy", "neither", "both"]).join(", ")}, or another gender that feels like you.`;
const shuffled = list => list.toSorted(() => Math.random() - 0.5);

// Turns the numbers into words, which small models understand better.
function feeling({ sleep, food, fun }) {
  const word = (value, low, middle, high) => (value < 30 ? low : value < 60 ? middle : high);
  return `${word(sleep, "very tired", "a bit tired", "wide awake")}, `
    + `${word(food, "very hungry", "a bit hungry", "full")} and ${word(fun, "very bored", "a bit bored", "happy")}`;
}

// Only what bothers the duck, because small models mention everything we tell them.
function complaint({ sleep, food, fun }) {
  const problems = [sleep < 40 && "tired", food < 40 && "hungry", fun < 40 && "bored"].filter(Boolean);
  return problems.length ? `You are ${problems.join(" and ")}. ` : "";
}

function personality(duck) {
  return (duck.gender ? `Your gender: ${duck.gender}. ` : "")
    + (duck.traits.length ? `You are ${duck.traits.join(", ")}. ` : "");
}

// Picks one of the options, such as "swim in the pond".
export async function decide(duck, needs, options) {
  const question = feels => user(`I am ${feels}. What will I do?`);
  const { action } = await ask([
    { role: "system", content: `You decide what a little duck does next.${duck.traits.length ? ` The duck is ${duck.traits.join(", ")}.` : ""}` },
    question("wide awake, very hungry and happy"), answered({ action: "eat some seeds" }),
    question("very tired, full and happy"), answered({ action: "go to bed" }),
    question("wide awake, full and very bored"), answered({ action: "swim in the pond" }),
    question("wide awake, full and a bit bored"), answered({ action: "go for a walk" }),
    question(feeling(needs)),
  ], object({ action: oneOf(options) }));
  if (!options.includes(action)) throw new Error("the AI picked something the duck can't do");
  duck.moments.push({ did: action });
  return action;
}

// Answers a chat message. When asked to do something that is possible, the duck also picks that action.
export async function reply(duck, needs, message, options, wanted = []) {
  const { answer, by } = await askWithBackup([
    {
      role: "system",
      content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. `
        + personality(duck)
        + `${complaint(needs)}You are talking to your human friend. "say" is your answer as the duck, in one short sentence. `
        + `"action" is "${NOTHING}", unless your friend tells you to do something now. Only talking about it doesn't count. You can: ${options.join(", ")}. `
        + "If you are asked for something else, say that you can't."
        + (wanted.length ? ` You asked your friend to build you: ${wanted.join(", ")}.` : ""),
    },
    ...duck.chat.slice(-4).map(({ from, text, did }) => (
      from === "you" ? user(text) : answered({ say: text, action: did ?? NOTHING }))),
    user(message),
  ], object({ say: { type: "string" }, action: oneOf([NOTHING, ...options]) }));

  const text = String(answer.say);
  const action = options.includes(answer.action) ? answer.action : null; // only things the duck really can do
  duck.chat.push({ from: "you", text: message }, { from: "duck", text, ...(action && { did: action }) });
  duck.chat = duck.chat.slice(-30);
  duck.moments.push({ heard: message, said: text });
  if (action) duck.moments.push({ did: action });
  return { by, action };
}

// A new duck picks a name, colours and a gender. The random letter and colours stop every duck from being the same.
export async function becomeSomeone(duck) {
  const letter = "ABCDEFGHJKLMNOPRSTWZ"[Math.floor(Math.random() * 20)];
  const some = list => shuffled(list).slice(0, 4);
  const { name, feathers, bill, ...identity } = await ask([
    { role: "system", content: "You are a newborn duck. You choose who you want to be." },
    user(`Choose a cute name that starts with ${letter}, your colors, and your gender. ${anyGender()}`),
  ], object({ name: { type: "string" }, feathers: oneOf(some(FEATHERS)), bill: oneOf(some(BILLS)), ...GENDER }));
  if (!/^\p{L}[\p{L} '-]{1,11}$/u.test(name)) throw new Error("the AI picked a strange name");
  duck.name = name;
  duck.colors = { feathers, bill };
  setGender(duck, identity);
}

// For a duck that has a name but no gender yet, such as one that hatched without an AI. Changes nothing else.
export async function chooseGender(duck) {
  setGender(duck, await ask([
    { role: "system", content: `You are ${duck.name}, a little duck. ${personality(duck)}You choose who you want to be.` },
    user(`Choose your gender. ${anyGender()}`),
  ], object(GENDER)));
}

// A strange answer is skipped, so the duck chooses again later.
function setGender(duck, { gender, pronouns }) {
  const word = String(gender).toLowerCase().replace(/\bduck(ling)?\b/g, "").trim(); // "girl duckling" is just a girl
  if (!/^\p{L}[\p{L} '-]{1,19}$/u.test(word) || PRONOUNS.includes(word) || !PRONOUNS.includes(pronouns)) return;
  duck.gender = word;
  duck.pronouns = pronouns;
}

// Such as: The duck did: swim in the pond 7x. The duck heard "Hi!" and said "Quack!"
// Short, because reading takes a small laptop longer than anything else.
function summary(moments) {
  const times = {};
  for (const { did } of moments) if (did) times[did] = (times[did] ?? 0) + 1;
  const deeds = Object.entries(times).map(([did, count]) => `${did} ${count}x`);
  const talks = moments.filter(moment => moment.heard).slice(-2)
    .map(({ heard, said }) => `The duck heard "${heard.slice(0, 80)}" and said "${said.slice(0, 80)}"`);
  return [...(deeds.length ? [`The duck did: ${deeds.join(", ")}.`] : []), ...talks].join(" ");
}

// The same without an AI, for when it can't be reached. The gender is left for the duck to choose later.
export function becomeAnyone(duck) {
  const any = list => list[Math.floor(Math.random() * list.length)];
  duck.name = any(["Pebble", "Waddles", "Biscuit", "Puddle", "Maple", "Noodle", "Sunny", "Button"]);
  duck.colors = { feathers: any(FEATHERS), bill: any(BILLS) };
}

// Once enough has happened, the duck gets a new trait from it. The oldest trait fades when there are too many.
export async function grow(duck) {
  if (duck.moments.length < MOMENTS_PER_TRAIT) return;
  const moments = duck.moments.slice(-MOMENTS_PER_TRAIT);
  duck.moments = [];
  const question = what => user(`${what} Which one word describes this duck?`);
  const { trait } = await ask([
    { role: "system", content: "You describe a duck's personality with one adjective." },
    question("The duck did: go to bed 5x, take a break 3x."), answered({ trait: "lazy" }),
    question('The duck heard "Are you scared?" and said "No, never!"'), answered({ trait: "brave" }),
    question(summary(moments)),
  ], object({ trait: { type: "string" } }));
  const word = trait.toLowerCase().trim();
  if (!/^[a-z-]{3,14}$/.test(word)) return;
  duck.traits = [...duck.traits.filter(old => old !== word), word].slice(-MAX_TRAITS);
}

// The duck asks for things now and then without being told to, but not while there is enough to build.
export function wantsToAsk(duck, open) {
  return open.length < MAX_REQUESTS && Date.now() - duck.askedAt >= ASK_EVERY;
}

// Asks for something new. "open" are the names of the requests that aren't built yet.
export async function askForSomething(duck, needs, things, open) {
  if (open.length >= MAX_REQUESTS) throw new Error(`there are ${MAX_REQUESTS} open requests already, so build one or say no first`);
  const had = [...things, ...duck.requests.map(request => request.name)];
  const text = description => ({ type: "string", description });
  duck.askedAt = Date.now(); // before asking, so a failed request also waits its turn
  const { name, use, why } = await ask([
    {
      role: "system",
      content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. ${personality(duck)}`
        + "Your human friend can build things for you. Ask for one new object that you can use.",
    },
    user(`Your needs, where 100 is great and 0 is terrible: ${JSON.stringify(rounded(needs))}. `
      + `You already have or asked for: ${had.join(", ")}. Ask for something else that suits your needs and personality.`),
  ], object({
    name: text("The object in one to three words, such as: beach ball"),
    use: text("What you do with it, in a few words that start with a verb, such as: kick the beach ball"),
    why: text("Why you want it. One short sentence, said by you as the duck"),
  }));
  if (!/[a-z0-9]/i.test(name) || !use) throw new Error("that request made no sense");
  if (had.some(old => old.toLowerCase() === name.toLowerCase())) throw new Error(`the duck asked for something that was there already: ${name}`);
  duck.requests.push({ name: name.slice(0, 40), use: use.slice(0, 60), why: String(why).slice(0, 200) });
}

// Decides what one use of a new thing does to the duck's needs, such as { sleep: 30, food: -20 }.
export async function chooseEffects(name, use) {
  const amount = { type: "integer", minimum: -40, maximum: 70 };
  const answer = await ask([
    { role: "system", content: "You make the rules of a game about a little duck with three needs: sleep, food and fun. 100 is great and 0 is terrible." },
    user(`The duck got this: ${name}. The duck can ${use}. How much does doing that once change each need? Use 0 for no change. `
      + "Help the need it fits best, and cost the duck a bit of another need. "
      + "To compare: sleeping in bed gives 70 sleep and costs 10 food. Eating seeds gives 50 food. A swim gives 30 fun and costs 5 sleep."),
  ], object(Object.fromEntries(NEEDS.map(need => [need, amount]))));
  const effects = {};
  for (const need of NEEDS) {
    const change = Math.round(Number(answer[need]));
    if (change) effects[need] = Math.min(70, Math.max(-40, change));
  }
  return effects;
}

function rounded(needs) {
  return Object.fromEntries(Object.entries(needs).map(([need, value]) => [need, Math.round(value)]));
}

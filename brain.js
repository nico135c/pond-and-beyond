// The duck's mind: what we ask the AI, and what we do with its answers.
// The local model is tiny, so every question is short and has examples or a fixed list of answers.
import { ask, askWithBackup, canPlan, nextDay } from "./ai.js";
import { deeds, keepMade, remember } from "./memory.js";
import { fits, shapeOf } from "./public/check.js";

import { ATTACHMENT, attachmentWord, moodWord, patience, reasons } from "./public/mood.js";

export const FEATHERS = ["yellow", "white", "brown", "blue", "pink", "green", "purple", "black", "red"];
export const BILLS = ["orange", "yellow", "red", "pink", "black", "blue"];
const PRONOUNS = ["she", "he", "they"];
const MAX_TRAITS = 5;
const MOMENTS_PER_TRAIT = 10;
const NOTHING = "nothing";
const MAX_REQUESTS = 3; // open at the same time
const ASK_EVERY = 10 * 60 * 1000; // milliseconds
const CREATE_EVERY = 10 * 60 * 1000; // how often the duck makes something new with the same thing by itself
// The least and most that one use of a thing changes each need. Sleep has to last a whole day, so that changes slowly.
const EFFECTS = { sleep: [-5, 15], food: [-40, 70], fun: [-40, 70] };

const object = properties => ({ type: "object", properties, required: Object.keys(properties) });
const oneOf = list => ({ type: "string", enum: list });
const user = content => ({ role: "user", content });
const answered = content => ({ role: "assistant", content: JSON.stringify(content) });

// What the AI fills in when a duck chooses a gender.
const GENDER = {
  gender: { type: "string", description: "The gender, in one or two plain words. Not a pronoun, and duckling is not a gender" },
  pronouns: oneOf(PRONOUNS),
};
// Only two to choose from. With all of them, an AI gives nearly every duck its favourite, which is "non-binary".
// That is why a third of the ducks get it as an option. A duck can still answer with something else.
function anyGender() {
  const [first, second] = shuffled(["a girl", "a boy"]);
  return `You are ${shuffled([first, Math.random() < 1 / 3 ? "another gender" : second]).join(" or ")}. Choose what feels like you.`;
}
const shuffled = list => list.toSorted(() => Math.random() - 0.5);

// Turns the numbers into words, which small models understand better.
function feeling({ sleep, food, fun }) {
  const word = (value, low, middle, high) => (value < 25 ? low : value < 50 ? middle : high);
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

// How the duck feels about life, and why. Not for the local AI, which would talk about nothing else.
function moodOf(duck, things) {
  if (!canPlan()) return "";
  const { value, opinions } = duck.mood;
  const why = reasons(duck.mood, things, Date.now()).filter(({ points }) => (value < 50 ? points < 0 : points > 0)).slice(0, 3).map(({ text }) => text);
  const thoughts = things.filter(({ name }) => opinions[name]).map(({ name }) => `${name}: ${opinions[name].liking} out of 10, ${opinions[name].why}`);
  return `Your mood is ${moodWord(value)}${why.length ? ` (${why.join(", ")})` : ""}. Let that show a little. `
    + (duck.mood.attachment === null ? "" : `You are ${attachmentWord(duck.mood.attachment)} towards your human friend. `)
    + (thoughts.length ? `What you think of your things: ${thoughts.join("; ")}. ` : "");
}

const HOUR = 60 * 60 * 1000;
function howLong(time) {
  const hours = Math.round((Date.now() - time) / HOUR);
  return hours < 48 ? `${hours} hours` : `${Math.round(hours / 24)} days`;
}
// Whether your visit is special, because you were away longer than the duck likes.
function longAway(duck, since) {
  const { attachment } = duck.mood;
  if (Date.now() - since < patience(attachment ?? 0.4) / 2) return "";
  return `Your friend was away for ${howLong(since)}. You are ${attachmentWord(attachment ?? 0.4)}, so ${attachment >= 0.6 ? "you really missed them" : attachment >= 0.3 ? "you missed them a little" : "you hardly noticed"}. `;
}

// What the duck remembers, for a question to the AI.
function memories(duck) {
  const today = deeds(duck).slice(0, 5);
  const made = duck.made.slice(-3).map(({ title, action, at }) => `"${title}" with the ${action.split(".")[0].replaceAll("-", " ")} (${daysAgo(at)})`);
  return (duck.memories.length ? `You remember, oldest first: ${duck.memories.map(({ text, at }) => `${text} (${daysAgo(at)})`).join("; ")}. ` : "")
    + (made.length ? `You made: ${made.join(", ")}. ` : "")
    + (today.length ? `Today you did: ${today.join(", ")}. ` : "");
}

function daysAgo(time) {
  const midnight = value => new Date(value).setHours(0, 0, 0, 0);
  const days = Math.round((midnight(Date.now()) - midnight(time)) / (24 * 60 * 60 * 1000));
  return days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
}

// THE PLANS
// A plan is a list of steps. This tells the AI what a step can be, and stepsFor gives the exact form.
const howToPlan = abilities => `"plan" is a list of steps that you do in order. "do" is one of these:
"go to" a target. "walk towards" a target or direction, where "amount" is how many meters. "lap around" a target, where "times" is how many laps. "look at" a target. "wait", where "amount" is how many seconds.
Or one of these: ${abilities.join(", ")}. There "times" is how often.
"run" is true for running, and false for walking. When something doesn't matter, "times" is 1, "amount" is 0 and "target" is "none". A lap around the whole world is a "lap around" "the edge of the world". `;

const stepsFor = ({ abilities, targets }) => ({
  type: "array",
  items: object({
    do: oneOf(["go to", "walk towards", "lap around", "look at", "wait", ...abilities]),
    target: oneOf(["none", ...targets]), times: { type: "integer" }, amount: { type: "integer" }, run: { type: "boolean" },
  }),
});

// Such as "lap around the pond", for what the duck remembers about its day.
const inWords = plan => plan.map(step => (step.target === "none" ? step.do : `${step.do} ${step.target}`)).join(", ");

// The duck decides what to do next. "around" has what it senses, what it can do and where it can go, see plan.js.
// It also says what it thinks of a thing it used, and a duck without a level of attachment picks one.
export async function makePlan(duck, needs, around, things) {
  const due = dueOpinions(duck, things);
  const extra = {
    ...(due.length && { opinion: object({ about: oneOf(due.map(({ name }) => name)), liking: { type: "integer", minimum: 0, maximum: 10 }, why: { type: "string" } }) }),
    ...(duck.mood.attachment === null && { attachment: oneOf(shuffled(Object.keys(ATTACHMENT))) }),
  };
  const lately = duck.moments.filter(moment => moment.did).slice(-3).map(moment => moment.did);
  const answer = await ask([
    {
      role: "system",
      content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. ${personality(duck)}${memories(duck)}${moodOf(duck, things)}`
        + `You are ${feeling(needs)}. ${around.senses}You decide what you do next, with 1 to 5 steps. ${howToPlan(around.abilities)}`
        + "You only eat when you are very hungry, and only sleep when you are very tired. Follow your own personality and ideas, explore, and don't do the same thing every time. "
        + '"thought" is what you think about it, in one short sentence. '
        + (due.length ? `"opinion" is what you honestly think now of one of these things that you used: ${due.map(aboutThing).join("; ")}. "liking" is from 0 (awful) to 10 (wonderful), and 5 is just okay. `
          + "Judge it by your own personality and by how it went. Something can grow on you, get boring, or turn out better or worse than you hoped. Don't be polite. \"why\" is a few words, said by you. " : "")
        + (extra.attachment ? '"attachment" is how much you need your human friend around. Pick what fits you.' : ""),
    },
    user(`${lately.length ? `Before this you did: ${lately.join("; ")}. ` : ""}What will you do now?`),
  ], object({ thought: { type: "string" }, plan: stepsFor(around), ...extra }));
  const { thought, plan } = answer;
  if (extra.attachment) duck.mood.attachment = ATTACHMENT[answer.attachment] ?? 0.4;
  if (due.length) changeOpinion(duck, due, answer.opinion);
  if (!plan.length) throw new Error("the AI had no plan");
  duck.moments.push({ did: inWords(plan) });
  return { plan, thought: String(thought).slice(0, 200) };
}

// THE OPINIONS
const THINK_AGAIN = HOUR; // how long an opinion of a thing stays the same

// The things that the duck used since it last thought about them.
function dueOpinions(duck, things) {
  return things.map(({ name, uses }) => {
    const opinion = duck.mood.opinions[name];
    const times = ({ text, pose }) => (duck.used[text] ?? 0) + (pose === "sleep" ? duck.used["sleep until the morning"] ?? 0 : 0);
    const did = Object.values(uses).reduce((sum, use) => sum + times(use), 0);
    const asked = duck.requests.find(request => request.name === name);
    return { name, opinion, did, hope: asked && !opinion ? asked.why : "" };
  }).filter(({ opinion, did }) => did > (opinion?.uses ?? 0) && Date.now() - (opinion?.at ?? 0) > THINK_AGAIN);
}

const aboutThing = ({ name, opinion, did, hope }) => `${name} (used ${did} times${hope ? `, you hoped for this: "${hope}"` : ""}`
  + `${opinion ? `, before this you gave it ${opinion.liking} because: ${opinion.why}` : ", you have no opinion yet"})`;

// An opinion changes bit by bit, except for the first one.
function changeOpinion(duck, due, answer) {
  const thing = due.find(({ name }) => name === answer?.about);
  const wanted = Math.round(Number(answer?.liking));
  if (!thing || !Number.isFinite(wanted)) return;
  const old = thing.opinion?.liking ?? wanted;
  const liking = Math.min(10, Math.max(0, Math.min(old + 2, Math.max(old - 2, wanted))));
  const why = String(answer.why).trim().slice(0, 100);
  duck.mood.opinions[thing.name] = { liking, why, at: Date.now(), uses: thing.did };
  if (thing.hope) remember(duck, `The ${thing.name.toLowerCase()} that I asked for was ${liking < 5 ? "less fun than I hoped" : liking > 7 ? "as good as I hoped" : "okay"}: ${why}`);
}

// Says something when you come back after a long time. Returns nothing if you weren't away long enough for this duck.
export async function welcome(duck, since, things) {
  const away = longAway(duck, since);
  if (!away) return;
  let text = duck.mood.attachment >= 0.6 ? "You're back! I missed you!" : duck.mood.attachment >= 0.3 ? "Oh, hello! It's been a while." : "Oh, you again.";
  try {
    ({ say: text } = await ask([
      { role: "system", content: `You are ${duck.name}, a little duck in a tiny world with a pond. ${personality(duck)}${memories(duck)}${moodOf(duck, things)}${away}` },
      user("Your friend just came back. Say something to them in your own way, in one short sentence."),
    ], object({ say: { type: "string" } }), true));
  } catch (error) {
    console.error(`No welcome from the AI: ${error.message}`);
  }
  duck.chat = [...duck.chat, { from: "duck", text: String(text) }].slice(-30);
}

// For the local AI, which is too small to plan: picks one of the options, such as "swim in the pond".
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
  return { plan: [{ do: action }] };
}

// Answers a chat message. When asked to do something that is possible, the duck also makes a plan for that.
export async function reply(duck, needs, message, around, wanted = [], sleepy = "", things = []) {
  const smart = canPlan();
  const { abilities } = around;
  const doing = smart ? `${around.senses}${howToPlan(abilities)}`
      + "The plan is empty, unless your friend tells you to do something now. Only talking about it doesn't count. You go on by yourself with what you are busy with, so don't repeat that. Do all of what your friend asks, with the right number of times. "
      + "If you are busy with something, you know how far you are and can tell about it. To stop it, the plan is only a short wait. "
      + "All of these steps really work, everywhere and as often as you want, so you never refuse them. Only if your friend asks for something that these steps can't do, such as flying, the plan is empty and you say honestly that you can't. "
    : `"action" is "${NOTHING}", unless your friend tells you to do something now. Only talking about it doesn't count. You can: ${abilities.join(", ")}. `
      + "If you are asked for something else, say that you can't. ";
  const chosen = plan => (smart ? { plan: plan ?? [] } : { action: plan?.[0]?.do ?? NOTHING });
  const question = [
    {
      role: "system",
      content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. `
        + personality(duck) + memories(duck) + moodOf(duck, things) + (smart ? longAway(duck, duck.mood.talkedAt ?? Date.now()) : "")
        + `${complaint(needs)}${sleepy}You are talking to your human friend. "say" is your answer as the duck, in one short sentence. ${doing}`
        + "\"remember\" is a new lasting fact that your friend's last message tells you, in a few words, such as: My friend likes rain. "
        + "It is empty for questions, small talk, things to do now, and what you remember already."
        + (wanted.length ? ` You asked your friend to build you: ${wanted.join(", ")}.` : ""),
    },
    ...duck.chat.slice(-4).map(({ from, text, plan }) => (
      from === "you" ? user(text) : answered({ ...chosen(plan), say: text, remember: "" }))),
    user(message),
  ];
  const form = object({
    ...(smart ? { plan: stepsFor(around) } : { action: oneOf([NOTHING, ...abilities]) }), say: { type: "string" }, remember: { type: "string" },
  });
  let result;
  try {
    result = await askWithBackup(question, form);
  } catch (error) {
    if (!error.usedUp) throw error;
    return sulk(duck, message);
  }
  const { answer, by } = result;

  const text = String(answer.say);
  const known = step => ["go to", "walk towards", "lap around", "look at", "wait", ...abilities].includes(step?.do);
  const plan = (answer.plan ?? [{ do: answer.action }]).filter(known); // only things the duck really can do
  duck.chat.push({ from: "you", text: message }, { from: "duck", text, ...(plan.length && { plan }) });
  duck.chat = duck.chat.slice(-30);
  duck.moments.push({ heard: message, said: text });
  const fact = String(answer.remember ?? "").trim().replace(/\.$/, "");
  // A fact about "I" is a mistake of the small local AI: it copied your words, or something the duck did.
  if (fact.length > 3 && fact.toLowerCase() !== NOTHING && !/^I\b/.test(fact)) remember(duck, fact.slice(0, 120), true);
  if (plan.length) duck.moments.push({ did: inWords(plan) });
  return { by, plan };
}

// The answer when there are no requests left today. It needs no AI.
function sulk(duck, message) {
  const time = new Date(nextDay()).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const lines = [
    `*looks the other way* I don't feel like talking anymore. Maybe after ${time}.`,
    `*tucks bill under wing* No more words today. Try me again after ${time}.`,
    `Quack. That's all you get. I'll be in a talking mood again after ${time}.`,
    `*paddles off* I need some time for myself. Come and chat after ${time}!`,
  ];
  duck.chat.push({ from: "you", text: message }, { from: "duck", text: lines[Math.floor(Math.random() * lines.length)] });
  duck.chat = duck.chat.slice(-30);
  return { by: "instinct, because today's free requests are used up", plan: [], sulks: true };
}

// A new duck picks a name, colours and a gender. The random letter and colours stop every duck from being the same.
export async function becomeSomeone(duck) {
  const letter = "ABCDEFGHJKLMNOPRSTWZ"[Math.floor(Math.random() * 20)];
  const some = list => shuffled(list).slice(0, 2);
  const { name, feathers, bill, attachment, ...identity } = await ask([
    { role: "system", content: "You are a newborn duck. You choose who you want to be." },
    user(`Choose a cute name that starts with ${letter}, your colors, and your gender. ${anyGender()} "attachment" is how much you will need your human friend around.`),
  ], object({ name: { type: "string" }, feathers: oneOf(some(FEATHERS)), bill: oneOf(some(BILLS)), ...GENDER, attachment: oneOf(shuffled(Object.keys(ATTACHMENT))) }), true);
  if (!/^\p{L}[\p{L} '-]{1,11}$/u.test(name)) throw new Error("the AI picked a strange name");
  duck.name = name;
  duck.colors = { feathers, bill };
  duck.mood.attachment = ATTACHMENT[attachment] ?? Math.random();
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
  duck.mood.attachment = any(Object.values(ATTACHMENT));
}

// Once enough has happened, the duck gets a new trait from it. The oldest trait fades when there are too many.
export async function grow(duck) {
  if (duck.moments.length < MOMENTS_PER_TRAIT) return;
  const moments = duck.moments.slice(-MOMENTS_PER_TRAIT);
  duck.moments = [];
  const question = what => user(`${what} Which one word describes this duck?`);
  const { trait, attachment } = await ask([
    { role: "system", content: "You describe a duck's personality with one adjective." },
    question("The duck did: go to bed 5x, take a break 3x."), answered({ trait: "lazy" }),
    question('The duck heard "Are you scared?" and said "No, never!"'), answered({ trait: "brave" }),
    question(summary(moments)),
  ], object({ trait: { type: "string" }, ...(canPlan() && { attachment: { type: "string", enum: ["the same", "more", "less"], description: "Did these moments make the duck need its human friend more or less?" } }) }));
  const change = { more: 0.1, less: -0.1 }[attachment];
  if (change && duck.mood.attachment !== null) duck.mood.attachment = Math.min(1, Math.max(0, duck.mood.attachment + change));
  const word = trait.toLowerCase().trim();
  if (!/^[a-z-]{3,14}$/.test(word)) return;
  duck.traits = [...duck.traits.filter(old => old !== word), word].slice(-MAX_TRAITS);
}

// The duck asks for things now and then without being told to, but not while there is enough to build.
export function wantsToAsk(duck, open) {
  return open.length < MAX_REQUESTS && Date.now() - duck.askedAt >= ASK_EVERY;
}

// Asks for something new. "open" are the names of the requests that aren't built yet.
// "forYou" is true when you told the duck to ask.
export async function askForSomething(duck, needs, things, open, forYou = false) {
  if (open.length >= MAX_REQUESTS) throw new Error(`there are ${MAX_REQUESTS} open requests already, so build one or say no first`);
  const had = [...things.map(thing => thing.name), ...duck.requests.map(request => request.name)];
  const text = description => ({ type: "string", description });
  duck.askedAt = Date.now(); // before asking, so a failed request also waits its turn
  const { name, use, why } = await ask([
    {
      role: "system",
      content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. ${personality(duck)}${memories(duck)}${moodOf(duck, things)}`
        + "Your human friend can build things for you. Ask for one new object that you can use, or create something with.",
    },
    user(`Your needs, where 100 is great and 0 is terrible: ${JSON.stringify(rounded(needs))}. `
      + `You already have or asked for: ${had.join(", ")}. Ask for something else that would make your life better, and suits your needs, your personality, what you remember or what you miss.`),
  ], object({
    name: text("The object in one to three words, such as: beach ball"),
    use: text("What you do with it, in a few words that start with a verb, such as: kick the beach ball"),
    why: text("Why you want it. One short sentence, said by you as the duck"),
  }), forYou);
  if (!/[a-z0-9]/i.test(name) || !use) throw new Error("that request made no sense");
  if (had.some(old => old.toLowerCase() === name.toLowerCase())) throw new Error(`the duck asked for something that was there already: ${name}`);
  duck.requests.push({ name: name.slice(0, 40), use: use.slice(0, 60), why: String(why).slice(0, 200) });
}

// The duck creates something with a thing, such as a drawing. thing.json says what to make, and gives an example of it.
// "wish" is what you said, if you asked for this in the chat. When nothing new can be made, the duck repeats something
// it made before. Without that, it uses the example. Returns { title, content, again }.
export async function create(duck, needs, thing, use, wish = "", things = []) {
  const { ask: task, example } = thing.uses[use].create;
  const action = `${thing.id}.${use}`;
  const earlier = duck.made.filter(made => made.action === action);
  const wished = earlier.findLast(({ title }) => title.length > 2 && wish.toLowerCase().includes(title.toLowerCase()));
  if (wished) return { ...wished, again: true };

  if (canPlan() && (wish || Date.now() - (earlier.at(-1)?.at ?? 0) >= CREATE_EVERY)) {
    try {
      const last = earlier.at(-1);
      const { title, content } = await ask([
        {
          role: "system",
          content: `You are ${duck.name ?? "Pip"}, a little duck in a tiny world with a pond. ${personality(duck)}${memories(duck)}${moodOf(duck, things)}`
            + `Right now you are ${feeling(needs)}. You use this: ${thing.name}. You create something with it that is your own, `
            + "and that comes from who you are, how you feel or what you remember. "
            + `This is how it works: ${task} An example of the form, not of what to make: ${JSON.stringify(example).slice(0, 1500)}`,
        },
        user((wish ? `Your friend just said: "${wish}". Make something that fits. ` : "Make something. ")
          + (last ? `You made these before: ${earlier.map(made => made.title).join(", ")}. This was the last one, "${last.title}": ${JSON.stringify(last.content).slice(0, 2500)}. `
            + "Make something new and different, or a better version of the last one with the same title." : "")),
      ], object({ title: { type: "string", description: "What you call it, in one to four words" }, content: shapeOf(example) }), Boolean(wish));
      if (!fits(example, content) || JSON.stringify(content).length > 20000) throw new Error("the AI made something that doesn't fit the thing");
      const made = { action, title: String(title).trim().slice(0, 40) || "Untitled", content, at: Date.now() };
      keepMade(duck, made);
      return { ...made, again: false };
    } catch (error) {
      console.error(`Nothing new with ${thing.id}: ${error.message}`);
    }
  }
  const old = earlier[Math.floor(Math.random() * earlier.length)];
  return old ? { ...old, again: true } : { title: "", content: example, again: false };
}

// Decides what one use of a new thing does to the duck's needs, such as { sleep: 30, food: -20 }.
export async function chooseEffects(name, use) {
  const answer = await ask([
    { role: "system", content: "You make the rules of a game about a little duck with three needs: sleep, food and fun. 100 is great and 0 is terrible." },
    user(`The duck got this: ${name}. The duck can ${use}. How much does doing that once change each need? Use 0 for no change. `
      + "Help the need it fits best, and cost the duck a bit of another need. "
      + "Sleep changes slowly, because it has to last a whole day. "
      + "To compare: a nap in bed gives 8 sleep and costs 2 food. Eating seeds gives 50 food. A swim gives 30 fun and costs 5 food."),
  ], object(Object.fromEntries(Object.entries(EFFECTS).map(([need, [minimum, maximum]]) => [need, { type: "integer", minimum, maximum }]))));
  const effects = {};
  for (const [need, [least, most]] of Object.entries(EFFECTS)) {
    const change = Math.round(Number(answer[need]));
    if (change) effects[need] = Math.min(most, Math.max(least, change));
  }
  return effects;
}

function rounded(needs) {
  return Object.fromEntries(Object.entries(needs).map(([need, value]) => [need, Math.round(value)]));
}

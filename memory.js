// Everything about the duck that lasts: who it is, how it feels, and what it remembers. Saved in save.json.
// You can edit that file while the server is stopped. Delete it to get a brand new duck.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NEW_MOOD } from "./public/mood.js";
import { BEDTIME } from "./public/sleep.js";

const FILE = join(import.meta.dirname, "save.json");
const USAGE = join(import.meta.dirname, "usage.json"); // how many Gemini requests are used today

const NEW_DUCK = {
  name: null, // the duck picks the first four, see brain.js
  colors: null,
  gender: null, // in the duck's own words
  pronouns: null, // "she", "he" or "they"
  needs: null, // the meters, once the duck has lived a bit
  place: null, // { x, z }
  plan: [], // the steps the duck is busy with, see public/plan.js
  seenAt: null, // when the needs and place were saved
  sleep: { bedtime: BEDTIME, visits: Array(24).fill(0), lastVisit: "", day: null }, // see public/sleep.js
  mood: NEW_MOOD, // see public/mood.js
  traits: [], // the newest is last
  memories: [], // { text, at, told }, the newest is last. "told" is true for what you said in the chat.
  today: { date: "", did: {} }, // how often the duck did what today
  made: [], // { action, title, content, at }: what the duck created with things, such as "easel.paint". The newest is last.
  used: {}, // how often the duck did everything, for its opinions
  things: null, // the names of the things in the world, to notice when you build something new
  chat: [], // { from: "you" or "duck", text, plan }
  moments: [], // what happened since the last new trait
  requests: [], // { name, use, why, declined }. It is done once its folder in public/things exists.
  askedAt: 0, // when the duck last asked for something
};

export const newDuck = () => structuredClone(NEW_DUCK);

export function loadDuck() {
  const duck = { ...newDuck(), ...load(FILE) };
  duck.mood.at ??= duck.mood.talkedAt ??= Date.now(); // a duck from before it had a mood starts fresh
  return duck;
}
export const loadUsage = () => load(USAGE);

function load(file) {
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return {}; // no file yet
  }
  return JSON.parse(text);
}

export function saveUsage(usage) {
  writeFileSync(USAGE, `${JSON.stringify(usage)}\n`);
}

const MAX_TOLD = 15;
const MAX_EVENTS = 10;
const MAX_MADE = 12; // for each thing

// Adds a memory. The oldest one of the same kind fades when there are too many.
export function remember(duck, text, told = false) {
  if (duck.memories.some(memory => memory.text.toLowerCase() === text.toLowerCase())) return;
  duck.memories.push({ text, at: Date.now(), told });
  const same = duck.memories.filter(memory => memory.told === told);
  if (same.length > (told ? MAX_TOLD : MAX_EVENTS)) duck.memories.splice(duck.memories.indexOf(same[0]), 1);
}

// Counts what the duck does. When a new day starts, the old one becomes a memory.
export function countDeed(duck, did, date = new Date().toDateString()) {
  if (duck.today.date !== date) {
    const favourites = deeds(duck).slice(0, 3);
    if (favourites.length) remember(duck, `On ${duck.today.date} I mostly did this: ${favourites.join(", ")}`);
    duck.today = { date, did: {} };
  }
  duck.today.did[did] = (duck.today.did[did] ?? 0) + 1;
  duck.used[did] = (duck.used[did] ?? 0) + 1;
}

// What the duck did today, most often first, such as "swim in the pond 4x".
export function deeds(duck) {
  return Object.entries(duck.today.did).sort((a, b) => b[1] - a[1]).map(([did, times]) => `${did} ${times}x`);
}

// Remembers which things you built since the last time.
export function noticeThings(duck, names) {
  if (!duck.name) return;
  for (const name of duck.things ? names.filter(name => !duck.things.includes(name)) : []) {
    const asked = duck.requests.some(request => request.name === name);
    remember(duck, `My friend built this for me: ${name}${asked ? ". I had asked for it" : ""}`);
  }
  duck.things = names;
}

// Keeps something the duck made. A new version replaces the one with the same title, and the oldest fades.
export function keepMade(duck, made) {
  const others = duck.made.filter(({ action, title }) => action !== made.action || title.toLowerCase() !== made.title.toLowerCase());
  const same = others.filter(({ action }) => action === made.action);
  duck.made = [...others.filter(old => old !== same[same.length - MAX_MADE]), made];
}

export function saveDuck(duck) {
  writeFileSync(FILE, `${JSON.stringify(duck, null, 2)}\n`);
}

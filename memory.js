// What the duck remembers: name, colours, gender, traits and the chat. Saved in save.json.
// You can edit that file while the server is stopped. Delete it to get a brand new duck.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const FILE = join(import.meta.dirname, "save.json");

const NEW_DUCK = {
  name: null, // the duck picks the first four, see brain.js
  colors: null,
  gender: null, // in the duck's own words
  pronouns: null, // "she", "he" or "they"
  traits: [], // the newest is last
  chat: [], // { from: "you" or "duck", text }
  moments: [], // what happened since the last new trait
  requests: [], // { name, use, why, declined }. It is done once its folder in public/things exists.
  askedAt: 0, // when the duck last asked for something
};

export const newDuck = () => structuredClone(NEW_DUCK);

export function loadDuck() {
  let text;
  try {
    text = readFileSync(FILE, "utf8");
  } catch {
    return newDuck(); // no file yet
  }
  return { ...newDuck(), ...JSON.parse(text) };
}

export function saveDuck(duck) {
  writeFileSync(FILE, `${JSON.stringify(duck, null, 2)}\n`);
}

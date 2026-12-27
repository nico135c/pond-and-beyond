// Finds the things in public/things, and starts new ones. Each folder there is one thing.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { readThing } from "./public/check.js";
import { POND } from "./public/pip.js";

const THINGS = join(import.meta.dirname, "public", "things");
const STARTERS = ["bed", "food"]; // what every new duck begins with. Git ignores the rest, see .gitignore.
const KINDS = ["js", "json", "glb", "png", "jpg", "jpeg", "webp", "mp3", "ogg", "wav"];
const FILE_NAME = new RegExp(`^[a-z0-9_-][a-z0-9_.-]*\\.(${KINDS.join("|")})$`, "i");

export async function loadThings(from = THINGS) {
  const things = [];
  for (const folder of await readdir(from, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    try {
      const text = await readFile(join(from, folder.name, "thing.json"), "utf8");
      things.push({ ...readThing(text), id: folder.name, files: await filesIn(folder.name, from) });
    } catch (error) {
      // One broken thing shouldn't take the whole world down.
      console.error(`Skipped things/${folder.name}: ${error.message}`);
    }
  }
  return things;
}

// The files of one thing, as { "model.js": when it changed }.
async function filesIn(folder, from) {
  const files = {};
  for (const name of (await readdir(join(from, folder))).sort()) {
    if (FILE_NAME.test(name)) files[name] = Math.round((await stat(join(from, folder, name))).mtimeMs);
  }
  return files;
}

// Everything in public/things, for the workshop. Broken things too, because that is where you fix them.
export async function listFolders(from = THINGS) {
  const folders = (await readdir(from, { withFileTypes: true })).filter(folder => folder.isDirectory());
  return Promise.all(folders.map(async ({ name }) => ({ id: name, files: await filesIn(name, from), yours: !STARTERS.includes(name) })));
}

// Where a file of a thing is. Only simple names inside an existing folder, so nothing outside public/things can be reached.
function placeOf(folder, name, from) {
  if (typeof folder !== "string" || folder !== folderFor(folder) || !existsSync(join(from, folder))) throw new Error("there is no such thing");
  if (typeof name !== "string" || !FILE_NAME.test(name)) throw new Error(`"${name}" can't be added. Use ${KINDS.join(", ")}, and a name with only letters, numbers, dots, dashes and underscores`);
  return join(from, folder, name);
}

// "content" is text, or the bytes of an uploaded file.
export async function saveFile(folder, name, content, from = THINGS) {
  const file = placeOf(folder, name, from);
  if (name === "thing.json") readThing(String(content)); // a mistake would take the thing out of the world
  await writeFile(file, content);
}

export async function deleteFile(folder, name, from = THINGS) {
  if (name === "thing.json") throw new Error("a thing can't be without its thing.json");
  await rm(placeOf(folder, name, from));
}

export async function deleteThing(folder, from = THINGS) {
  if (STARTERS.includes(folder)) throw new Error("every duck needs its bed and food");
  placeOf(folder, "thing.json", from);
  await rm(join(from, folder), { recursive: true });
}

// Fills in the effects that are missing from a thing.json, and saves them there.
// "choose" is asked for them, see chooseEffects in brain.js.
export async function addMissingEffects(things, choose, from = THINGS) {
  for (const thing of things) {
    for (const [name, use] of Object.entries(thing.uses ?? {})) {
      if (use.effects) continue;
      try {
        use.effects = await choose(thing.name, use.text);
        // Read the file again, because you may have changed it in the meantime.
        const file = join(from, thing.id, "thing.json");
        const content = JSON.parse(await readFile(file, "utf8"));
        content.uses[name].effects ??= use.effects;
        await writeFile(file, `${JSON.stringify(content, null, 2)}\n`);
      } catch (error) {
        console.error(`No effects for ${thing.id} yet: ${error.message}`); // tries again on the next reload
      }
    }
  }
}

// "Beach ball!" belongs in the folder "beach-ball".
export function folderFor(name) {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

export function isBuilt(name, from = THINGS) {
  return existsSync(join(from, folderFor(name)));
}

// Makes a folder for a new thing, with a plain model. You do the rest. With "creates", the duck can make something with it.
export async function startThing({ name, use, creates = false }, from = THINGS) {
  const folder = folderFor(name);
  if (!folder) throw new Error("it needs a name with letters");
  if (existsSync(join(from, folder))) throw new Error(`there is a ${folder} already`);
  const { x, z } = freeSpot(await loadThings(from));
  const thing = { name, x, z, radius: 0.5, uses: { use: { text: use, seconds: 8, ...(creates && { create: STARTER_CREATE }) } } };
  await mkdir(join(from, folder)); // fails if it exists, so it never overwrites your work
  await writeFile(join(from, folder, "thing.json"), `${JSON.stringify(thing, null, 2)}\n`);
  await writeFile(join(from, folder, "model.js"), creates ? CREATING_MODEL : STARTER_MODEL);
  return folder;
}

// Deletes everything except the bed and food for good.
export async function deleteAddedThings(from = THINGS) {
  for (const folder of await readdir(from, { withFileTypes: true })) {
    if (folder.isDirectory() && !STARTERS.includes(folder.name)) await rm(join(from, folder.name), { recursive: true });
  }
}

const STARTER_MODEL = `// What it looks like. Replace the box with your own shapes, the bed and food are good examples.
// The middle is at 0,0 and the ground is at y = 0. If you change its size, also change "radius" in thing.json.
import * as THREE from "three";
import { part } from "/shapes.js";

export function makeModel() {
  const thing = new THREE.Group();
  part(thing, new THREE.BoxGeometry(0.7, 0.7, 0.7), "#b98a5a", 0, 0.35, 0);
  return thing;
}
`;

// For a thing that the duck creates with. This one is a board where the duck makes a picture out of dots.
const STARTER_CREATE = {
  ask: "Make a picture out of 10 to 40 dots on a board. x goes from 0 (left) to 10 (right), y from 0 (bottom) to 10 (top), and color is a hex color. The dots appear one by one, in your order.",
  example: { dots: [{ x: 5, y: 8, color: "#ff8f5e" }, { x: 2.5, y: 3, color: "#2fa58d" }] },
};
const CREATING_MODEL = `// The duck's AI makes something with this thing. "create" in thing.json tells it what to make, and shows the form.
// The middle is at 0,0 and the ground is at y = 0. If you change its size, also change "radius" in thing.json.
import * as THREE from "three";
import { part } from "/shapes.js";

// What it looks like.
export function makeModel() {
  const thing = new THREE.Group();
  part(thing, new THREE.BoxGeometry(1.2, 1.2, 0.1), "#fff6e3", 0, 1, 0); // the board
  for (const x of [-0.5, 0.5]) part(thing, new THREE.BoxGeometry(0.08, 0.5, 0.08), "#b98a5a", x, 0.25, 0); // its legs
  return thing;
}

// Runs once, when the duck starts. "made" is what the duck made, in the form of the example in thing.json.
// Returns how many seconds it takes.
export function onUse({ model, made, tone }) {
  model.getObjectByName("dots")?.removeFromParent(); // wipe the board
  const dots = new THREE.Group();
  dots.name = "dots";
  model.add(dots);
  made.dots.forEach((dot, i) => {
    part(dots, new THREE.SphereGeometry(0.05, 8, 6), dot.color, dot.x / 10 - 0.5, 0.5 + dot.y / 10, 0.06).visible = false;
    tone(200 + dot.y * 60, i * 0.3, 0.2); // how high, when and how long, in seconds
  });
  return made.dots.length * 0.3 + 2;
}

// Runs for every frame while the duck uses it. "time" is the number of seconds since the start.
export function onFrame({ model, time }) {
  model.getObjectByName("dots")?.children.forEach((dot, i) => { dot.visible = i * 0.3 <= time; });
}
`;

// Somewhere near the pond, but not in it or against another thing. Looks further away when it gets full.
function freeSpot(things) {
  for (let reach = 7; ; reach += 0.02) {
    const x = Math.round((Math.random() * 2 - 1) * reach * 10) / 10;
    const z = Math.round((Math.random() * 2 - 1) * reach * 10) / 10;
    const dry = Math.hypot(x - POND.x, z - POND.z) > POND.radius + 1.5;
    if (dry && things.every(thing => Math.hypot(x - thing.x, z - thing.z) > thing.radius + 2)) return { x, z };
  }
}

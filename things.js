// Finds the things in public/things, and starts new ones. Each folder there is one thing.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { POND } from "./public/pip.js";

const THINGS = join(import.meta.dirname, "public", "things");
const STARTERS = ["bed", "food"]; // what every new duck begins with. Git ignores the rest, see .gitignore.

export async function loadThings(from = THINGS) {
  const things = [];
  for (const folder of await readdir(from, { withFileTypes: true })) {
    if (!folder.isDirectory()) continue;
    try {
      const text = await readFile(join(from, folder.name, "thing.json"), "utf8");
      things.push({ ...JSON.parse(text), id: folder.name });
    } catch (error) {
      // One broken thing shouldn't take the whole world down.
      console.error(`Skipped things/${folder.name}: ${error.message}`);
    }
  }
  return things;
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

// Makes a folder for something the duck asked for, with a plain box as its model. You do the rest.
export async function startThing({ name, use }, from = THINGS) {
  const folder = folderFor(name);
  const { x, z } = freeSpot(await loadThings(from));
  const thing = { name, x, z, radius: 0.5, uses: { use: { text: use, seconds: 8 } } };
  await mkdir(join(from, folder)); // fails if it exists, so it never overwrites your work
  await writeFile(join(from, folder, "thing.json"), `${JSON.stringify(thing, null, 2)}\n`);
  await writeFile(join(from, folder, "model.js"), STARTER_MODEL);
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

// Somewhere near the pond, but not in it or against another thing. Looks further away when it gets full.
function freeSpot(things) {
  for (let reach = 7; ; reach += 0.02) {
    const x = Math.round((Math.random() * 2 - 1) * reach * 10) / 10;
    const z = Math.round((Math.random() * 2 - 1) * reach * 10) / 10;
    const dry = Math.hypot(x - POND.x, z - POND.z) > POND.radius + 1.5;
    if (dry && things.every(thing => Math.hypot(x - thing.x, z - thing.z) > thing.radius + 2)) return { x, z };
  }
}

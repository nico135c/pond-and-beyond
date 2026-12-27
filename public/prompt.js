// The text that the workshop copies for any AI chat, so it knows how to write a thing for this world.
import { POND } from "./pip.js";

export function promptFor({ files, others, request }) {
  return `Write a thing for my small 3D world, where an AI duck lives by a pond. The duck walks to things and uses them.
${request ? `The duck asked for this: ${request.name}. What the duck wants to do with it: ${request.use}. Why: "${request.why}"\n` : ""}
Answer with two complete code blocks and nothing to fill in: first \`\`\`json for thing.json, then \`\`\`js for model.js. Keep the code short and easy to read, with a few comments.

THING.JSON
- "name", "x" and "z" (its place), and "radius": how much room it takes up. The duck walks around it.
- Keep my "x" and "z", unless it belongs in the water. The pond is round, with its middle at x ${POND.x}, z ${POND.z} and a radius of ${POND.radius}. Things placed in it float and bob by themselves, and y = 0 in model.js is then the water surface. Stay within ${POND.radius - 1} of the middle, such as x ${POND.x + 0.8}, z ${POND.z + 0.6}.
- "height": only if the duck should get on top of it.
- "uses": what the duck can do with it. Each has "text" (finishes "The duck decided to ..."), "seconds" (how long it takes), and if needed "pose": "sleep" or "eat". Leave out "effects", the game fills those in.
- "path" in a use: only if the duck moves along it, like on a slide: [{ "at": 0, "x": 0, "y": 1, "z": 0 }, { "at": 2, "x": 2, "y": 0, "z": 0 }]. "at" is in seconds, x and z are from the middle of the thing.
- "create" in a use: only if the duck can make something of its own with it. The duck's AI then really makes it, from its mood and memories:
  "create": { "ask": "...", "example": { ... } }
  "ask" tells the duck's AI in a few sentences what to make: what each value means, the lowest and highest value, and how many. "example" shows the form with real values. The answer gets the same names and kinds of values, and lists can have any length. Keep it compact: at most about 60 items with short names.

MODEL.JS (an ES module that runs in the browser with Three.js)
- import * as THREE from "three"; import { part, loft } from "/shapes.js"; and nothing else.
- export function makeModel({ load, picture }) returns a THREE.Group. The middle is at 0,0 and the ground is at y = 0. The duck is about 1 unit high. Its front faces +z.
- part(parent, geometry, color, x, y, z) adds a shape in the style of the world and returns the mesh. Use it for everything you build. Use many simple shapes and clear, warm colors.
- loft([[y, z, width, height], ...]) returns a smooth geometry through those rings, for rounded shapes that run from back to front, like a body or a leaf. For round upright things, use THREE.LatheGeometry or THREE.CylinderGeometry.
- await load("file.glb", width) returns an uploaded 3D model (make makeModel async then), and picture("file.png", width, height) a flat picture.
- export function onUse({ model, made, title, tone, sound, show }) is optional. It runs once when the duck starts. "made" is what the duck created, in the form of the example. It can return how many seconds the use takes, up to 180.
  - tone("C4", at, length, { volume: 0 to 1, wave: "sine", "triangle", "square" or "sawtooth" }) plays a note, or a number in hertz. "at" and "length" are in seconds from the start.
  - sound("file.mp3", at, { volume, speed }) plays an uploaded sound. show("text") shows a text on the page.
- export function onFrame({ model, made, time }) is optional. It runs for every frame during the use, and once more with time 0 at the end, to put things back. "time" is in seconds.
- To move a part, give it a name (mesh.name = "lid") and find it with model.getObjectByName("lid").
- The AI's values can be a bit off, so keep them within limits before using them. Don't use timers, the page around it, or anything from the internet.
${others.length ? `\nUploaded files you can use: ${others.join(", ")}\n` : ""}
These are my files now. Change them into what I want.

\`\`\`json
${files["thing.json"].trim()}
\`\`\`

\`\`\`js
${(files["model.js"] || "// no code yet").trim()}
\`\`\`

What I want: ${request ? "what the duck asked for, as described above." : "(write it here)"}
`;
}

// Finds the files in an AI's answer, or in a single piece of code. Returns such as { "model.js": "..." }.
export function filesFrom(answer) {
  const blocks = [...answer.matchAll(/^[ \t]*```[^\n]*\n([\s\S]*?)^[ \t]*```/gm)].map(([, code]) => code);
  const files = {};
  for (const code of blocks.length ? blocks : [answer]) {
    if (/^\s*\{/.test(code) && /"uses"/.test(code)) files["thing.json"] = `${code.trim()}\n`;
    else if (/\bmakeModel\b/.test(code)) files["model.js"] = `${code.trim()}\n`;
  }
  return files;
}

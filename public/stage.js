// Loads what you put in a folder of public/things, and runs it while the duck uses it. The world and the workshop
// both use this. A mistake in a thing only stops that thing.
import { pitch } from "./notes.js";
import * as THREE from "three";
import { paint } from "./look.js";
import { join } from "./shapes.js";

// Loads a thing from thing.json. "code" is a model.js that isn't saved yet, for the preview in the workshop.
// Returns its model, and the functions onUse and onFrame if model.js has them.
export async function loadThing(thing, code) {
  const helpers = { load: (file, size = thing.radius * 2) => loadModel(`/things/${thing.id}/${file}`, size), picture: (file, width, height) => picture(thing, file, width, height) };
  const changed = thing.files?.["model.js"];
  if (code === undefined && !changed) { // no code, so an uploaded 3D model is enough
    const file = Object.keys(thing.files ?? {}).find(name => /\.glb$/i.test(name));
    if (!file) throw new Error("it needs a model.js or a 3D model (.glb)");
    return { thing, model: await helpers.load(file) };
  }
  if (code === undefined && localStorage.stuck === `${thing.id} ${changed}`) throw new Error("its code never stopped last time. Fix it in the workshop");
  const { makeModel, onUse, onFrame } = await (code === undefined ? import(`/things/${thing.id}/model.js?${changed}`) : importText(thing, code));
  if (!makeModel) throw new Error('model.js needs "export function makeModel()"');
  const model = await careful(thing, () => makeModel(helpers));
  if (!model?.isObject3D) throw new Error('makeModel() has to end with "return" and the model');
  // One joined shape is faster to draw, but then onFrame couldn't move the parts.
  return { thing, model: onUse || onFrame ? new THREE.Group().add(model) : join(model), inside: model, onUse, onFrame };
}

// Notes what is running. If that never ends, the note is still there after a reload, and the thing is left out until you change it.
// The workshop does that with its own note, because the code in its preview isn't in the world yet.
export const previewWasStuck = localStorage.trying === "preview";
if (localStorage.trying && !previewWasStuck) localStorage.stuck = localStorage.trying;
localStorage.removeItem("trying");
function careful(thing, run) {
  localStorage.trying = thing.preview ? "preview" : `${thing.id} ${thing.files["model.js"]}`;
  try {
    return run();
  } finally {
    localStorage.removeItem("trying");
  }
}

// Runs code that isn't in a file. Its addresses have to be complete then.
let lastCode; // where the last one is, to find the line of a mistake
async function importText(thing, code) {
  const complete = code.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(["'])(\.?\/)(?!\/)/g,
    (_, start, quote, path) => `${start}${quote}${location.origin}${path === "/" ? "/" : `/things/${thing.id}/`}`);
  const url = lastCode = URL.createObjectURL(new Blob([complete], { type: "text/javascript" }));
  try {
    return await import(url);
  } catch (error) {
    if (error instanceof SyntaxError) error.line = await lineOf(url);
    throw error;
  }
}

// import() doesn't tell where a typing mistake is, but a script tag does.
function lineOf(url) {
  return new Promise(resolve => {
    const script = Object.assign(document.createElement("script"), { type: "module", src: url });
    const done = event => {
      event?.preventDefault?.();
      removeEventListener("error", done);
      script.remove();
      resolve(event?.lineno);
    };
    addEventListener("error", done);
    setTimeout(done, 1000);
    document.head.append(script);
  });
}

// The line in model.js where an error happened, if the browser tells.
export function errorLine(error) {
  if (error.line) return error.line;
  const place = String(error.stack).split("\n").find(line => line.includes(lastCode));
  return Number(place?.match(/:(\d+):\d+\)?$/)?.[1]) || undefined;
}

// A 3D model from a .glb file in the look of this world. "size" is how wide it gets. It stands on the ground, in the middle.
async function loadModel(url, size) {
  const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
  let scene;
  try {
    ({ scene } = await new GLTFLoader().loadAsync(url));
  } catch (error) {
    throw new Error(`Can't read ${url.split("/").at(-1)}: ${error.message}`);
  }
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    if (!mesh.geometry.attributes.normal) mesh.geometry.computeVertexNormals();
    const { color, map, vertexColors, transparent, opacity, alphaTest, side } = [mesh.material].flat()[0];
    mesh.material = paint({ color, map, vertexColors, transparent, opacity, alphaTest, side });
    mesh.castShadow = mesh.receiveShadow = true;
  });
  const box = new THREE.Box3().setFromObject(scene);
  const { x, z } = box.getSize(new THREE.Vector3());
  const middle = box.getCenter(new THREE.Vector3());
  scene.position.sub(new THREE.Vector3(middle.x, box.min.y, middle.z));
  const model = new THREE.Group().add(scene);
  model.scale.setScalar(size / (Math.max(x, z) || 1));
  return new THREE.Group().add(model);
}

// A flat picture from an uploaded file, standing upright with its middle at 0,0,0.
function picture(thing, file, width = 1, height = 1) {
  const map = new THREE.TextureLoader().load(`/things/${thing.id}/${file}`);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(width, height), paint({ map, side: THREE.DoubleSide, alphaTest: 0.5 }));
}

// SOUND. Browsers only allow it after you click or type something on the page. A tone or sound that comes before that waits.
const audio = new AudioContext();
const volume = audio.createGain();
const limiter = audio.createDynamicsCompressor(); // so many tones together don't get too loud
volume.connect(limiter).connect(audio.destination);
for (const event of ["pointerdown", "pointerup", "keydown"]) addEventListener(event, () => audio.state === "suspended" && audio.resume());
export const hasSound = () => localStorage.silent !== "yes";
export function setSound(on) {
  localStorage.silent = on ? "no" : "yes";
  volume.gain.value = on ? 0.6 : 0;
}
setSound(hasSound());

// Says on the page that a click is needed, while there is something to hear.
let quiet = null; // the use that can't be heard yet
function tellQuiet(use) {
  quiet = use;
  document.getElementById("sound-note").hidden = !use || !hasSound();
}

const LONGEST = 180; // seconds that one use can take

// Starts using a thing. "made" is { title, content } for something the duck created. "show" gets texts for on the page.
// Returns how many seconds it takes (if model.js decides that), frame(time) for every frame, and stop().
export function startUse({ thing, inside: model, onUse, onFrame }, made, show, failed = console.error) {
  const speaker = audio.createGain();
  speaker.connect(volume);
  const began = performance.now();
  const playing = [];
  const waiting = []; // what to play once the browser allows it
  const possible = at => Number.isFinite(at) && at >= 0 && at < LONGEST && playing.length + waiting.length < 2000;
  let stopped = false;

  // Calls play with the time on the clock of the sound. What is over by the time you click, isn't played anymore.
  const plan = (at, play) => {
    const now = (performance.now() - began) / 1000;
    if (audio.state === "running") return at > now - 0.3 && play(audio.currentTime + 0.05 + Math.max(0, at - now));
    waiting.push([at, play]);
    tellQuiet(speaker);
  };
  const allowed = () => {
    if (audio.state !== "running") return;
    if (quiet === speaker) tellQuiet(null);
    for (const [at, play] of waiting.splice(0)) plan(at, play);
  };
  audio.addEventListener("statechange", allowed);

  const tone = (note, at = 0, length = 0.4, { volume: loud = 1, wave = "triangle" } = {}) => {
    const frequency = pitch(note);
    if (!(frequency > 20 && frequency < 15000 && length > 0) || !possible(at)) return; // an AI can answer with anything
    plan(at, from => {
      const to = from + Math.min(length, 20);
      const loudness = audio.createGain();
      loudness.gain.setValueAtTime(0, from);
      loudness.gain.linearRampToValueAtTime(Math.min(1, Math.max(0, loud)), from + 0.01);
      loudness.gain.setTargetAtTime(0, Math.max(from + 0.01, to - 0.05), 0.04); // no click at the end
      const tone = new OscillatorNode(audio, { frequency, type: wave });
      tone.connect(loudness).connect(speaker);
      tone.start(from);
      tone.stop(to + 0.2);
      playing.push(tone);
    });
  };
  const sound = async (file, at = 0, { volume: loud = 1, speed = 1 } = {}) => {
    try {
      const bytes = await (await fetch(`/things/${thing.id}/${file}`)).arrayBuffer();
      const source = new AudioBufferSourceNode(audio, { buffer: await audio.decodeAudioData(bytes), playbackRate: speed });
      if (stopped || !possible(at)) return;
      source.connect(new GainNode(audio, { gain: loud })).connect(speaker);
      const late = Math.max(at, (performance.now() - began) / 1000); // loading the file takes a moment
      plan(late, from => {
        source.start(from);
        playing.push(source);
      });
    } catch (error) {
      failed(new Error(`Can't play ${file}: ${error.message}`));
    }
  };

  const about = { model, made: made?.content, title: made?.title ?? "" };
  const run = (what, more) => {
    try {
      return what?.({ ...about, ...more });
    } catch (error) {
      onUse = onFrame = null; // the duck goes on without it
      failed(error);
    }
  };
  const seconds = careful(thing, () => run(onUse, { tone, sound, show: text => show?.(String(text).slice(0, 500)) }));
  return {
    seconds: seconds > 0 ? Math.min(seconds, LONGEST) : undefined,
    frame: time => run(onFrame, { time }),
    stop() {
      stopped = true;
      audio.removeEventListener("statechange", allowed);
      if (quiet === speaker) tellQuiet(null);
      for (const one of playing) one.stop();
      speaker.disconnect();
      run(onFrame, { time: 0 }); // back to how it was
    },
  };
}

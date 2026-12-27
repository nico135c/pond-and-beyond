// The workshop: write or upload a thing, and see right away what it looks like and what the duck does with it.
import * as THREE from "three";
import { act, addThing, actions, live, onPath } from "./pip.js";
import { build, create, mind, wakeUp } from "./think.js";
import { readThing } from "./check.js";
import { filesFrom, promptFor } from "./prompt.js";
import { errorLine, loadThing, previewWasStuck, startUse } from "./stage.js";
import { makeDuck } from "./duck.js";
import { COLORS, lookAt, makePicture, makeSky, paint } from "./look.js";

const $ = id => document.getElementById(id);
const CODE = ["model.js", "thing.json"];

// THE FILES
let folder = null; // the open thing: { id, files, yours }
let saved = {}; // its code as it is on the disk
let tab = CODE[0];

const editor = CodeMirror($("editor"), { lineNumbers: true, tabSize: 2, autoCloseBrackets: true, readOnly: true });
editor.setOption("extraKeys", { Tab: "indentMore", "Shift-Tab": "indentLess" });
const pages = {}; // one for each file, so each has its own undo

const textOf = name => pages[name]?.getValue() ?? "";
const changed = () => CODE.filter(name => textOf(name) !== saved[name]);
const draftOf = id => `draft of ${id}`;

async function send(path, data) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const answer = await response.json();
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

function tell(text, bad = false) {
  $("message").textContent = text;
  $("message").className = bad ? "bad" : "";
}

// Runs what a button does, and shows what went wrong.
const button = (element, action) => {
  element.onclick = async () => {
    try {
      await action();
    } catch (error) {
      tell(error.message, true);
    }
  };
  return element;
};
const newButton = (text, action) => button(Object.assign(document.createElement("button"), { textContent: text }), action);

async function showLists() {
  const folders = await (await fetch("/folders.json")).json();
  $("things").replaceChildren(...folders.map(one => {
    const item = document.createElement("li");
    const pick = newButton(one.id.replaceAll("-", " "), () => { location.hash = one.id; });
    if (one.id === folder?.id) pick.setAttribute("aria-current", "true");
    item.append(pick);
    return item;
  }));
  const requests = mind.duck.requests;
  $("asked").hidden = !requests.length;
  $("requests").replaceChildren(...requests.map(({ name, why }) => {
    const item = document.createElement("li");
    const title = document.createElement("strong");
    title.textContent = name;
    const reason = document.createElement("p");
    reason.textContent = `“${why}”`;
    item.append(title, reason, newButton("Start building", async () => { location.hash = await build(name); }));
    return item;
  }));
  return folders;
}

async function openThing(id) {
  folder = { id, files: {} };
  folder = (await showLists()).find(one => one.id === id);
  if (!folder) return tell("Pick a thing, or make a new one.");
  for (const name of CODE) {
    saved[name] = folder.files[name] ? await (await fetch(`/things/${id}/${name}`)).text() : "";
  }
  const draft = JSON.parse(localStorage[draftOf(id)] ?? "{}");
  for (const name of CODE) pages[name] = CodeMirror.Doc(draft[name] ?? saved[name], name.endsWith("json") ? "application/json" : "javascript");
  editor.setOption("readOnly", false);
  showTab(CODE[0]);
  showFiles();
  doing = null;
  if (previewWasStuck && draft["model.js"] !== undefined) return tell("The code never stopped, so the preview is off until you change it. Look for a loop that goes on forever.", true);
  tell(changed().length ? "These are your changes from last time. They aren't saved yet." : "Change the code, and the preview follows. Save when you like it.");
  await showPreview();
}

function showTab(name) {
  tab = name;
  editor.swapDoc(pages[name]);
  showTabs();
}
function showTabs() {
  $("tabs").replaceChildren(...CODE.map(name => {
    const one = newButton(name + (textOf(name) === saved[name] ? "" : " •"), () => showTab(name));
    one.role = "tab";
    one.ariaSelected = String(name === tab);
    return one;
  }));
  $("save").disabled = !folder || !changed().length;
  $("delete").hidden = !folder?.yours;
}

const others = () => Object.keys(folder.files).filter(name => !CODE.includes(name));
function showFiles() {
  $("files").replaceChildren(...others().flatMap(name => {
    const remove = newButton("×", async () => {
      if (!confirm(`Delete ${name}?`)) return;
      await send("/delete", { folder: folder.id, file: name });
      await refresh();
    });
    remove.ariaLabel = `Delete ${name}`;
    return [name, remove];
  }));
}

// After a change on the disk. Keeps what you are writing.
async function refresh() {
  folder = (await showLists()).find(one => one.id === folder.id);
  showFiles();
  showTabs();
  await showPreview();
}

let waiting;
editor.on("change", () => {
  if (!folder) return;
  showTabs();
  if (changed().length) localStorage[draftOf(folder.id)] = JSON.stringify(Object.fromEntries(changed().map(name => [name, textOf(name)])));
  else localStorage.removeItem(draftOf(folder.id));
  clearTimeout(waiting);
  waiting = setTimeout(showPreview, 700);
});

async function save() {
  if (!folder || !changed().length) return;
  const files = Object.fromEntries(changed().map(name => [name, textOf(name)]));
  if (files["model.js"]?.trim() === "") { // no code, so the uploaded model is used
    if (folder.files["model.js"]) await send("/delete", { folder: folder.id, file: "model.js" });
    delete files["model.js"];
  }
  await send("/save", { folder: folder.id, files });
  for (const name of CODE) saved[name] = textOf(name);
  localStorage.removeItem(draftOf(folder.id));
  await refresh();
  if ($("message").className !== "bad") tell("Saved. It is in the world the next time you go to the pond.");
}
button($("save"), save);
addEventListener("keydown", event => {
  if (!(event.ctrlKey || event.metaKey) || event.key !== "s") return;
  event.preventDefault();
  $("save").click();
});

button($("delete"), async () => {
  if (!confirm(`Permanently delete ${folder.id} and all its files?`)) return;
  await send("/delete", { folder: folder.id });
  localStorage.removeItem(draftOf(folder.id));
  location.hash = "";
  location.reload();
});

$("start").onsubmit = async event => {
  event.preventDefault();
  const { name, use, creates } = event.target.elements;
  try {
    const { folder: id } = await send("/start", { name: name.value.trim(), use: use.value.trim(), creates: creates.checked });
    event.target.reset();
    $("new").open = false;
    location.hash = id;
  } catch (error) {
    tell(error.message, true);
  }
};

// WITH AN AI
button($("copy"), async () => {
  if (!folder) throw new Error("Pick a thing first, or make a new one.");
  const files = Object.fromEntries(CODE.map(name => [name, textOf(name)]));
  const request = (mind.duck.asked ?? []).find(({ name }) => name === read()?.name);
  await navigator.clipboard.writeText(promptFor({ files, others: others(), request }));
  tell(`Copied. Paste it into any AI chat${request ? "" : ", and write what you want at the end"}. Then copy the whole answer and come back.`);
});
button($("paste"), async () => {
  let answer;
  try {
    answer = await navigator.clipboard.readText();
  } catch {
    throw new Error("The browser doesn't allow that. Click in the editor and press Ctrl+V instead.");
  }
  useAnswer(answer);
});
editor.on("paste", (_, event) => {
  const text = event.clipboardData.getData("text/plain");
  if (!text.includes("```")) return; // just a piece of code
  event.preventDefault();
  try {
    useAnswer(text);
  } catch (error) {
    tell(error.message, true);
  }
});

const read = () => {
  try {
    return readThing(textOf("thing.json"));
  } catch {
    return null;
  }
};

// Puts each file of an answer in its own tab. You can undo it there.
function useAnswer(answer) {
  if (!folder) throw new Error("Pick a thing first, or make a new one.");
  const files = filesFrom(answer);
  if (!Object.keys(files).length) throw new Error("There is no thing.json or model.js in what you copied.");
  if (files["thing.json"]) {
    try { // an answer without a place keeps the old one
      const { x, z } = read() ?? {};
      files["thing.json"] = `${JSON.stringify({ x, z, ...JSON.parse(files["thing.json"]) }, null, 2)}\n`;
    } catch {} // a mistake in it shows up in the preview
  }
  for (const [name, text] of Object.entries(files)) pages[name].setValue(text);
  showTab(files["model.js"] ? "model.js" : "thing.json");
  tell(`Put ${Object.keys(files).join(" and ")} in the editor. Try it on the right, and save when you like it.`);
}

// FILES YOU DROP OR PICK
async function addFiles(files) {
  if (!folder) throw new Error("Pick a thing first, or make a new one. Then add the files to it.");
  let uploaded = false;
  for (const file of files) {
    if (/\.(js|json)$/i.test(file.name)) {
      useAnswer(await file.text());
      continue;
    }
    const name = file.name.replace(/[^a-z0-9_.-]+/gi, "-").replace(/^\.+/, "");
    const response = await fetch(`/upload?${new URLSearchParams({ folder: folder.id, file: name })}`, {
      method: "POST", headers: { "Content-Type": "application/octet-stream" }, body: file,
    });
    if (!response.ok) throw new Error((await response.json()).error);
    uploaded = true;
    if (/\.glb$/i.test(name) && textOf("model.js").trim()
      && confirm(`Use ${name} as the whole model? That empties model.js, and you need no code.\n\nChoose Cancel to keep the code. It can use the model with: await load("${name}")`)) {
      pages["model.js"].setValue("");
    }
  }
  if (!uploaded) return;
  await refresh();
  if ($("message").className !== "bad") tell(`Added. ${changed().length ? "Save to keep the changes in the code too." : ""}`);
}
button($("upload"), () => $("picker").click());
$("picker").onchange = () => addFiles([...$("picker").files]).catch(error => tell(error.message, true)).finally(() => { $("picker").value = ""; });
// Capturing, because the editor would put the text of a dropped file in the open tab.
addEventListener("dragover", event => { event.preventDefault(); document.body.classList.add("dropping"); }, true);
addEventListener("dragleave", event => event.relatedTarget ?? document.body.classList.remove("dropping"), true);
addEventListener("drop", event => {
  document.body.classList.remove("dropping");
  if (!event.dataTransfer.files.length) return;
  event.preventDefault();
  event.stopPropagation();
  addFiles([...event.dataTransfer.files]).catch(error => tell(error.message, true));
}, true);

// THE PREVIEW: the thing on some grass, with the duck next to it.
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(45, 1, 0.5, 64);
const renderer = new THREE.WebGLRenderer();
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.BasicShadowMap;
$("preview").prepend(renderer.domElement);
const picture = makePicture(renderer);
const look = lookAt(12);
const sun = new THREE.DirectionalLight(look.light.color, look.light.strength);
sun.position.set(7, 12, 8);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -8, right: 8, top: 8, bottom: -8 });
const grass = new THREE.Mesh(new THREE.CircleGeometry(60, 64).rotateX(-Math.PI / 2), paint({ color: COLORS.grass }));
grass.receiveShadow = true;
const sky = makeSky(60);
const { duck, animate, paint: paintDuck } = makeDuck();
scene.fog = new THREE.Fog(look.horizon, 18, 58);
scene.add(new THREE.HemisphereLight(look.air.color, "#b9a7d6", look.air.strength), sun, grass, sky, duck);

const pet = { x: 0, z: 2, needs: { sleep: 50, food: 50, fun: 50 }, doing: null };
let stage = null; // the loaded thing
let show = null; // what is running while the duck uses it
let doing = null;
let turn = 0; // counts the previews, because an old one can finish loading late

function mistake(error) {
  console.error(error);
  const line = errorLine(error);
  if (line && line <= pages["model.js"].lineCount()) {
    pages["model.js"].addLineClass(line - 1, "background", "wrong");
    wrongLines.push(line - 1);
  }
  tell(`${line ? `model.js, line ${line}: ` : ""}${error.message}`, true);
}
let wrongLines = [];

async function showPreview() {
  if (!folder) return;
  const mine = ++turn;
  for (const line of wrongLines) pages["model.js"].removeLineClass(line, "background", "wrong");
  wrongLines = [];
  if ($("message").className === "bad") tell("");
  stopUse();
  let loaded;
  let thing;
  try {
    thing = { ...readThing(textOf("thing.json")), id: folder.id, x: 0, z: 0, preview: true, files: Object.fromEntries(others().map(name => [name, 1])) };
    loaded = await loadThing(thing, textOf("model.js").trim() ? textOf("model.js") : undefined);
  } catch (error) {
    return mine === turn && mistake(error); // the last one that worked stays
  }
  if (mine !== turn) return;
  stage?.model.removeFromParent();
  stage = loaded;
  scene.add(stage.model);
  for (const name in actions) if (actions[name].thing) delete actions[name];
  addThing(thing);
  Object.assign(pet, { x: -0.4 * thing.radius - 0.4, z: thing.radius + 0.6 }); // in view of the camera, and not in front of the thing
  $("uses").replaceChildren(...Object.entries(thing.uses).flatMap(([name, use]) => {
    const action = `${thing.id}.${name}`;
    const example = use.create && { title: "", content: use.create.example };
    const buttons = [newButton(use.create ? `Try the example` : `Try: ${use.text}`, () => startTrying(action, example))];
    if (use.create) buttons.push(newButton("Let the duck make something (1 request)", async () => {
      await save();
      $("shown").textContent = `${mind.duck.name ?? "The duck"} is thinking of something to make.`;
      const made = await create(pet, action, "Try something new with it").finally(() => { $("shown").textContent = ""; });
      if (!made.title) throw new Error("The duck can't think of anything new now. It needs Gemini, and requests that are left.");
      startTrying(action, made);
      $("shown").textContent = `“${made.title}”${made.again ? ", again" : ""}`;
    }));
    return buttons;
  }));
}

function startTrying(action, made) {
  stopUse();
  if (!act(pet, { action }, new Date(2030, 0, 1, 12))) return;
  doing = Object.assign(pet.doing, { waiting: false });
  show = startUse(stage, made, text => { $("shown").textContent = text; }, mistake);
  if (show.seconds) pet.secondsLeft = doing.seconds = show.seconds;
}
function stopUse() {
  show?.stop();
  show = doing = pet.doing = null;
  $("shown").textContent = "";
}

let angle = 0.9; // which side the camera is on. Drag to turn it.
let zoom = 1;
renderer.domElement.onpointermove = event => { if (event.buttons) angle -= event.movementX / 150; };
renderer.domElement.onpointerdown = event => renderer.domElement.setPointerCapture(event.pointerId);
renderer.domElement.addEventListener("wheel", event => { zoom = Math.min(2.5, Math.max(0.4, zoom * 1.001 ** event.deltaY)); }, { passive: true });

new ResizeObserver(([{ contentRect: { width, height } }]) => {
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
  picture.resize(width, height);
}).observe($("preview"));

let last = 0;
renderer.setAnimationLoop(now => {
  const seconds = Math.min((now - last) / 1000, 0.1);
  last = now;
  if (doing) {
    show.frame(doing.seconds - pet.secondsLeft);
    live(pet, seconds, true);
    if (!pet.doing) stopUse();
  }
  const ride = onPath(pet);
  const { thing } = stage ?? {};
  const on = doing && thing?.height && !ride ? thing.height : 0;
  duck.position.set(ride?.x ?? pet.x, ride?.y ?? on, ride?.z ?? pet.z);
  if (ride) duck.rotation.y = Math.atan2(ride.dx, ride.dz);
  else if (!on) duck.rotation.y = Math.atan2(-pet.x, -pet.z);
  animate(now / 1000, ride?.slope > 0.2, false, ride ? "slide" : doing?.pose, ride?.slope);
  const back = (4.5 + (thing?.radius ?? 1) * 2.5) * zoom;
  camera.position.set(Math.sin(angle) * back, back * 0.5, Math.cos(angle) * back);
  camera.lookAt(0, 0.7, 0);
  sky.position.copy(camera.position);
  sky.rotation.y = angle;
  sky.show(look, now / 1000);
  picture.draw(scene, camera);
});

addEventListener("hashchange", () => openThing(location.hash.slice(1)).catch(error => tell(error.message, true)));
showTabs();
await wakeUp().catch(error => tell(error.message, true));
if (mind.duck.colors) paintDuck(mind.duck.colors.feathers, mind.duck.colors.bill);
await (location.hash ? openThing(location.hash.slice(1)) : showLists());

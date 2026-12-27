import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { addMissingEffects, deleteAddedThings, deleteFile, deleteThing, isBuilt, listFolders, loadThings, saveFile, startThing } from "./things.js";
import { aiName, budget, canPlan, mayChoose, useBudget, whyInstinct } from "./ai.js";
import { askForSomething, becomeAnyone, becomeSomeone, chooseEffects, chooseGender, create, decide, grow, makePlan, reply, wantsToAsk, welcome } from "./brain.js";
import { countDeed, loadDuck, loadUsage, newDuck, noticeThings, remember, saveDuck, saveUsage } from "./memory.js";
import { attachmentWord, goal, moodWord, moveMood, noticeTalk, noticeWaking, reasons } from "./public/mood.js";
import { adjustBedtime, isBedtime, noticeVisit } from "./public/sleep.js";

const PUBLIC = join(import.meta.dirname, "public");
const PORT = 3000;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json",
  ".glb": "model/gltf-binary", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp",
  ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".wav": "audio/wav",
};
const BIGGEST_FILE = 50 * 1000 * 1000; // bytes

try {
  process.loadEnvFile(join(import.meta.dirname, ".env"));
} catch {} // no .env file, so the duck uses the local AI
console.log(`The duck thinks with: ${aiName()}`);

let duck = loadDuck();
useBudget(loadUsage(), saveUsage);

// Runs something that changes the duck, and saves the result. If you started over in the meantime,
// the old duck's changes are dropped.
async function change(what) {
  const before = duck;
  const answer = await what(before);
  if (duck === before) saveDuck(duck);
  return answer;
}

const openRequests = duck => duck.requests.filter(({ name, declined }) => !declined && !isBuilt(name));
const wanted = duck => openRequests(duck).map(request => request.name);

let things = []; // as they were the last time somebody looked in public/things
const lookAround = async () => { things = await loadThings(); };
await lookAround();

// The mood in words, with what pulls it up and down most.
function shownMood({ mood }) {
  const list = reasons(mood, things, Date.now());
  const going = goal(list) - mood.value;
  return { ...mood, word: moodWord(mood.value), going: going > 4 ? "going up" : going < -4 ? "going down" : "steady",
    good: list.filter(({ points }) => points > 0).slice(0, 2).map(({ text }) => text),
    bad: list.filter(({ points }) => points < 0).slice(0, 2).map(({ text }) => text),
    attached: mood.attachment === null ? "" : attachmentWord(mood.attachment) };
}

// The duck as the page sees it: "requests" are the ones that are still open, "asked" are all of them.
const shown = () => ({ duck: { ...duck, requests: openRequests(duck), asked: duck.requests, mood: shownMood(duck) }, ai: aiName(), budget: budget() });

function findRequest(duck, name) {
  const request = openRequests(duck).find(request => request.name === name);
  if (!request) throw new Error("the duck didn't ask for that");
  return request;
}

// Picks these numbers out of what the page sent, and refuses anything else.
function numbers(from, names) {
  if (!names.every(name => Number.isFinite(from?.[name]))) throw new Error("that isn't how a duck works");
  return Object.fromEntries(names.map(name => [name, Math.round(from[name] * 100) / 100]));
}

const ask = (needs, forYou) => change(async duck => {
  await lookAround();
  await askForSomething(duck, needs, things, wanted(duck), forYou);
});

// What the page can ask the duck's mind.
const MIND = {
  "/become": ({ withoutAI }) => change(async duck => {
    await (withoutAI ? becomeAnyone : becomeSomeone)(duck);
    remember(duck, "I hatched from an egg");
    duck.mood.at = duck.mood.talkedAt = Date.now();
  }),
  // You opened the page. The time you were away changes the mood, and the duck may have something to say about it.
  "/hello": ({ since }) => duck.name && change(async duck => {
    if (!duck.needs) return;
    moveMood(duck.mood, duck.needs, things, Date.now());
    if (!isBedtime(duck.sleep.bedtime, new Date())) await welcome(duck, Number(since) || Date.now(), things);
  }),
  // The page tells how the duck is doing, so that isn't lost when you close it.
  "/life": ({ needs, place, plan, did }) => duck.name && change(duck => {
    duck.needs = numbers(needs, ["sleep", "food", "fun"]);
    duck.place = numbers(place, ["x", "z"]);
    duck.plan = Array.isArray(plan) ? plan.slice(0, 12) : [];
    duck.seenAt = Date.now();
    adjustBedtime(duck.sleep, new Date());
    moveMood(duck.mood, duck.needs, things, Date.now());
    if (did) countDeed(duck, String(did).slice(0, 60));
  }),
  "/forget": ({ text }) => change(duck => { duck.memories = duck.memories.filter(memory => memory.text !== text); }),
  "/reset": async () => {
    await deleteAddedThings();
    duck = newDuck();
    saveDuck(duck);
  },
  // "options" are for the local AI, which can't make plans.
  "/think": async ({ needs, options, ...around }) => {
    if (!mayChoose(duck.sleep.bedtime)) return { why: whyInstinct() };
    const plan = await change(duck => (canPlan() ? makePlan(duck, needs, around, things) : decide(duck, needs, options)));
    // The duck doesn't wait for these. The page shows what's new after the next decision.
    if (!duck.gender) change(chooseGender).catch(error => console.error(`No gender yet: ${error.message}`));
    change(grow).catch(error => console.error(`No new trait: ${error.message}`));
    if (wantsToAsk(duck, wanted(duck))) ask(needs).catch(error => console.error(`No new request: ${error.message}`));
    return plan;
  },
  "/chat": ({ needs, message, asleep, ...around }) => change(duck => {
    noticeVisit(duck.sleep, new Date());
    if (asleep) noticeWaking(duck.mood, Date.now());
    const sleepy = asleep ? "You were fast asleep and your friend just woke you up, so you are sleepy. "
      : isBedtime(duck.sleep.bedtime, new Date()) ? "It is past your bedtime and you are sleepy. " : "";
    return reply(duck, needs, String(message).slice(0, 300), around, wanted(duck), sleepy, things).finally(() => noticeTalk(duck.mood, Date.now()));
  }),
  // The duck creates something with a thing that has "create" in its thing.json.
  "/create": async ({ needs, action, wish }) => {
    const [id, use] = String(action).split(".");
    await lookAround();
    const thing = things.find(thing => thing.id === id);
    if (!thing?.uses[use]?.create) throw new Error("the duck can't create anything with that");
    return { made: await change(duck => create(duck, numbers(needs, ["sleep", "food", "fun"]), thing, use, String(wish ?? "").slice(0, 300), things)) };
  },
  "/throw-away": ({ action, title }) => change(duck => { duck.made = duck.made.filter(made => made.action !== action || made.title !== title); }),
  "/ask": async ({ needs }) => { await ask(needs, true); },
  "/build": async ({ name }) => ({ folder: await startThing(findRequest(duck, name)) }),
  // The workshop
  "/start": async ({ name, use, creates }) => ({ folder: await startThing({ name: String(name).slice(0, 40), use: String(use).slice(0, 60), creates }) }),
  "/save": async ({ folder, files }) => { for (const [name, text] of Object.entries(files)) await saveFile(folder, name, String(text)); },
  "/delete": ({ folder, file }) => (file ? deleteFile(folder, file) : deleteThing(folder)),
  "/decline": ({ name }) => change(duck => {
    findRequest(duck, name).declined = true;
    remember(duck, `My friend said no when I asked for this: ${name}`);
  }),
};

// Other websites and devices must not use the workshop to put code on this computer, or talk to the duck.
// A browser tells which page sends something (origin), and under which name it found this server (host).
function isOurs({ headers }) {
  const names = [`localhost:${PORT}`, `127.0.0.1:${PORT}`];
  return names.includes(headers.host) && (!headers.origin || names.some(name => headers.origin === `http://${name}`));
}

const server = createServer(async (req, res) => {
  try {
    if (!isOurs(req)) return res.writeHead(403).end("Only for the page on this computer");
    const path = decodeURIComponent(req.url.split("?")[0]);
    if (path === "/things.json") {
      await lookAround();
      await addMissingEffects(things, chooseEffects);
      await change(duck => noticeThings(duck, things.map(thing => thing.name)));
      return sendJSON(res, 200, things);
    }
    if (path === "/folders.json") return sendJSON(res, 200, await listFolders());
    if (path === "/upload" && req.method === "POST" && req.headers["content-type"] === "application/octet-stream") {
      const { folder, file } = Object.fromEntries(new URL(req.url, "http://localhost").searchParams);
      try {
        await saveFile(folder, file, await readBytes(req, BIGGEST_FILE));
        return sendJSON(res, 200, {});
      } catch (error) {
        return sendJSON(res, 400, { error: error.message });
      }
    }
    if (path === "/duck") return sendJSON(res, 200, shown());
    if (Object.hasOwn(MIND, path) && req.method === "POST" && req.headers["content-type"] === "application/json") {
      try {
        const answer = await MIND[path](await readJSON(req));
        return sendJSON(res, 200, { ...answer, ...shown() });
      } catch (error) {
        console.error(`${path}: ${error.message}`);
        return sendJSON(res, 503, { error: error.message });
      }
    }
    // normalize() on an absolute path removes "..", so requests stay inside public/.
    const file = join(PUBLIC, normalize(path === "/" ? "/index.html" : path));
    const body = await readFile(file);
    res.writeHead(200, { "X-Content-Type-Options": "nosniff", "Content-Type": TYPES[extname(file).toLowerCase()] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});

function sendJSON(res, status, data) {
  res.writeHead(status, { "Content-Type": TYPES[".json"] });
  res.end(JSON.stringify(data));
}

async function readBytes(req, most) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > most) throw new Error(`that is too big, the most is ${most / 1000 / 1000} MB`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const readJSON = async req => JSON.parse((await readBytes(req, 1000 * 1000)).toString());

// localhost only, so nobody else can talk to the duck or use up your AI limit.
server.listen(PORT, "127.0.0.1", () => console.log(`Pond & Beyond: http://localhost:${PORT}`));

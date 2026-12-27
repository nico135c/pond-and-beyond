import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { addMissingEffects, deleteAddedThings, isBuilt, loadThings, startThing } from "./things.js";
import { aiName, mayChoose, whyInstinct } from "./ai.js";
import { askForSomething, becomeAnyone, becomeSomeone, chooseEffects, chooseGender, decide, grow, reply, wantsToAsk } from "./brain.js";
import { loadDuck, newDuck, saveDuck } from "./memory.js";

const PUBLIC = join(import.meta.dirname, "public");
const PORT = 3000;
const TYPES = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".json": "application/json" };

try {
  process.loadEnvFile(join(import.meta.dirname, ".env"));
} catch {} // no .env file, so the duck uses the local AI
console.log(`The duck thinks with: ${aiName()}`);

let duck = loadDuck();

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

// The duck as the page sees it: only with the requests that are still open.
const shown = () => ({ duck: { ...duck, requests: openRequests(duck) }, ai: aiName() });

function findRequest(duck, name) {
  const request = openRequests(duck).find(request => request.name === name);
  if (!request) throw new Error("the duck didn't ask for that");
  return request;
}

const ask = needs => change(async duck => {
  const things = (await loadThings()).map(thing => thing.name);
  await askForSomething(duck, needs, things, wanted(duck));
});

// What the page can ask the duck's mind.
const MIND = {
  "/become": ({ withoutAI }) => change(withoutAI ? becomeAnyone : becomeSomeone),
  "/reset": async () => {
    await deleteAddedThings();
    duck = newDuck();
    saveDuck(duck);
  },
  "/think": async ({ needs, options }) => {
    if (options.length < 2) return { action: null, why: "because only one thing made sense" }; // nothing to ask the AI
    if (!mayChoose()) return { action: null, why: whyInstinct() };
    const action = await change(duck => decide(duck, needs, options));
    // The duck doesn't wait for these. The page shows what's new after the next decision.
    if (!duck.gender) change(chooseGender).catch(error => console.error(`No gender yet: ${error.message}`));
    change(grow).catch(error => console.error(`No new trait: ${error.message}`));
    if (wantsToAsk(duck, wanted(duck))) ask(needs).catch(error => console.error(`No new request: ${error.message}`));
    return { action };
  },
  "/chat": ({ needs, message, options }) => change(duck => reply(duck, needs, String(message).slice(0, 300), options, wanted(duck))),
  "/ask": async ({ needs }) => { await ask(needs); },
  "/build": async ({ name }) => ({ folder: await startThing(findRequest(duck, name)) }),
  "/decline": ({ name }) => change(duck => { findRequest(duck, name).declined = true; }),
};

const server = createServer(async (req, res) => {
  try {
    const path = decodeURIComponent(req.url.split("?")[0]);
    if (path === "/things.json") {
      const things = await loadThings();
      await addMissingEffects(things, chooseEffects);
      return sendJSON(res, 200, things);
    }
    if (path === "/duck") return sendJSON(res, 200, shown());
    // Other websites can't send this content type here, so only our own page can talk to the duck.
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
    res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
});

function sendJSON(res, status, data) {
  res.writeHead(status, { "Content-Type": TYPES[".json"] });
  res.end(JSON.stringify(data));
}

async function readJSON(req) {
  let text = "";
  for await (const chunk of req.setEncoding("utf8")) {
    text += chunk;
    if (text.length > 100000) throw new Error("that is too much to think about");
  }
  return JSON.parse(text);
}

// localhost only, so nobody else can talk to the duck or use up your AI limit.
server.listen(PORT, "127.0.0.1", () => console.log(`Pond & Beyond: http://localhost:${PORT}`));

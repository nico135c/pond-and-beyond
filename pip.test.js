import test from "node:test";
import assert from "node:assert/strict";
import { pip, actions, act, addThing, inPond, live, onPath, shortlist, WORLD_RADIUS } from "./public/pip.js";
import { newDuck } from "./memory.js";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { addMissingEffects, isBuilt, deleteAddedThings, loadThings, startThing } from "./things.js";
import { ask, askWithBackup, mayChoose } from "./ai.js";
import { askForSomething, becomeSomeone, chooseEffects, chooseGender, decide, grow, reply, wantsToAsk } from "./brain.js";

// Only the things that everyone has, so your own things can't change the results.
const things = await loadThings();
things.filter(({ id }) => ["bed", "food"].includes(id)).forEach(addThing);

test("Pip stays in the world, and swims in the pond", () => {
  for (let i = 0; i < 1000; i++) {
    act(pip, { action: "wander" });
    assert.ok(Math.hypot(pip.x, pip.z) <= WORLD_RADIUS);
    act(pip, { action: "swim" });
    assert.ok(inPond(pip.x, pip.z));
  }
});

test("unknown actions are ignored", () => {
  for (const decision of [{ action: "fly" }, { action: "toString" }, null]) {
    assert.equal(act(pip, decision), false);
  }
});

test("the bed and food are loaded from their folders", () => {
  assert.ok(actions["bed.sleep"]);
  assert.ok(actions["food.eat"]);
});

test("a thing can help one need and cost another, but only once Pip is there", () => {
  addThing({ id: "coffee", x: 0, z: 9, radius: 1, uses: { drink: { seconds: 2, effects: { sleep: 30, food: -20 } } } });
  const pet = { x: 0, z: 0, needs: { sleep: 50, food: 50, fun: 50 }, doing: null };
  act(pet, { action: "coffee.drink" });
  live(pet, 1, false);
  assert.ok(pet.needs.sleep < 50);
  live(pet, 1, true);
  live(pet, 1, true);
  assert.equal(pet.doing, null);
  assert.ok(pet.needs.sleep > 78 && pet.needs.food < 31);
  delete actions["coffee.drink"];
});

test("Pip stays healthy for a day, whatever the AI picks", () => {
  const pet = { x: 0, z: 0, needs: { sleep: 70, food: 70, fun: 70 }, doing: null };
  for (let second = 0; second < 24 * 60 * 60; second++) {
    if (!pet.doing) {
      act(pet, { action: shortlist(pet).at(-1) }); // even the worst pick is good enough
      for (let walk = 0; walk < 15; walk++) live(pet, 1, false);
    }
    live(pet, 1, true);
    for (const value of Object.values(pet.needs)) assert.ok(value > 0 && value <= 100);
  }
});

// These tests use a fake AI, so they need no Ollama. It gives the answers one by one.
function fakeAI(t, ...answers) {
  return t.mock.method(globalThis, "fetch", async () => {
    const answer = answers.shift();
    return Response.json({ message: { content: typeof answer === "string" ? answer : JSON.stringify(answer) } });
  });
}

test("the AI picks from the options, and nothing else", async t => {
  fakeAI(t, { action: "go to bed" }, { action: "fly away" });
  const duck = newDuck();
  assert.equal(await decide(duck, pip.needs, ["go to bed", "take a break"]), "go to bed");
  await assert.rejects(decide(duck, pip.needs, ["go to bed", "take a break"]), /can't do/);
});

test("a new duck picks a name, colours and a gender", async t => {
  fakeAI(t, { name: "Waddles", feathers: "blue", bill: "pink", gender: "Neither", pronouns: "they" });
  const duck = newDuck();
  await becomeSomeone(duck);
  assert.equal(duck.name, "Waddles");
  assert.deepEqual(duck.colors, { feathers: "blue", bill: "pink" });
  assert.deepEqual([duck.gender, duck.pronouns], ["neither", "they"]);
});

test("an older duck chooses a gender later, and keeps everything else", async t => {
  fakeAI(t, { gender: "They", pronouns: "they" }, { gender: "girl", pronouns: "she" });
  const old = { ...newDuck(), name: "Maple", traits: ["playful"], chat: [{ from: "you", text: "Hi" }] };
  const duck = structuredClone(old);
  await chooseGender(duck);
  assert.deepEqual(duck, old); // a strange answer changes nothing
  await chooseGender(duck);
  assert.deepEqual(duck, { ...old, gender: "girl", pronouns: "she" });
});

test("chatting is remembered, and enough moments give a trait", async t => {
  const ai = fakeAI(t, { say: "Quack! I love you.", action: "nothing" }, { trait: "Friendly" });
  const duck = { ...newDuck(), traits: ["a", "b", "c", "d", "e"], moments: Array(8).fill({ did: "go to bed" }) };
  await grow(duck);
  assert.equal(ai.mock.callCount(), 0); // not enough has happened yet
  assert.equal((await reply(duck, pip.needs, "Hello!", ["go to bed"])).action, null);
  assert.deepEqual(duck.chat, [{ from: "you", text: "Hello!" }, { from: "duck", text: "Quack! I love you." }]);
  duck.moments.push({ did: "swim in the pond" });
  await grow(duck);
  assert.deepEqual(duck.traits, ["b", "c", "d", "e", "friendly"]);
  assert.deepEqual(duck.moments, []);
});

test("a chat waits when Gemini's limit is almost over", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.method(console, "error", () => {});
  const answers = [
    Response.json({ error: { details: [{ violations: [{ quotaId: "RequestsPerMinute" }] }, { retryDelay: "0.05s" }] } }, { status: 429 }),
    Response.json({ candidates: [{ content: { parts: [{ text: "Quack!" }] } }] }),
  ];
  t.mock.method(globalThis, "fetch", async () => answers.shift());
  assert.deepEqual(await askWithBackup([]), { answer: "Quack!", by: "Gemini" });
});

test("with a key the duck uses Gemini, but not for every choice", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  const answers = [Response.json({ candidates: [{ content: { parts: [{ text: '{"action":"rest"}' }] } }] }), Response.json({ error: { details: [
    { violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }, { retryDelay: "90s" },
  ] } }, { status: 429 }), Response.json({ candidates: [{ content: { parts: [{ text: "Quack" }] } }] })];
  t.mock.method(console, "error", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => answers.shift());
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });

  assert.equal(mayChoose(), true);
  assert.equal(mayChoose(), false); // that was less than a minute ago
  assert.deepEqual(await ask([{ role: "system", content: "Hi" }, { role: "user", content: "What now?" }], {}), { action: "rest" });
  const [url, { body }] = fetch.mock.calls[0].arguments;
  assert.match(url, /googleapis/);
  assert.deepEqual(JSON.parse(body).contents, [{ role: "user", parts: [{ text: "What now?" }] }]);

  t.mock.timers.tick(61 * 1000);
  assert.equal(mayChoose(), true);
  t.mock.timers.tick(61 * 1000);
  await assert.rejects(ask([]), /limit per minute/);
  t.mock.timers.tick(89 * 1000);
  assert.equal(mayChoose(), false); // Gemini said to wait 90 seconds
  await assert.rejects(ask([]), /limit per minute/);
  assert.equal(fetch.mock.callCount(), 2); // that one never went to Gemini
  t.mock.timers.tick(2 * 1000);
  assert.equal(await ask([]), "Quack");
});

test("the local AI answers the chat when Gemini can't", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 60 * 60 * 1000 }); // after the limit in the test above
  let ollamaRuns = true;
  t.mock.method(console, "error", () => {});
  t.mock.method(globalThis, "fetch", async url => {
    if (url.includes("googleapis")) return Response.json({}, { status: 429 });
    if (!ollamaRuns) throw new Error("refused");
    return Response.json({ message: { content: "Quack!" } });
  });
  const { answer, by } = await askWithBackup([]);
  assert.equal(answer, "Quack!");
  assert.match(by, /local AI/);
  ollamaRuns = false;
  await assert.rejects(askWithBackup([]), /Gemini's free limit is used up/);
});

test("the duck does what you ask, but only if it is possible", async t => {
  fakeAI(t, { say: "Okay!", action: "go to bed" }, { say: "Whee!", action: "fly to the moon" });
  const duck = newDuck();
  assert.equal((await reply(duck, pip.needs, "Go to bed", ["go to bed"])).action, "go to bed");
  assert.equal((await reply(duck, pip.needs, "Fly to the moon", ["go to bed"])).action, null);
});

test("the duck asks for something, but not too often or too much", async t => {
  const ai = fakeAI(t, { name: "Beach ball", use: "kick the beach ball", why: "I'm bored!" });
  const duck = newDuck();
  await assert.rejects(askForSomething(duck, pip.needs, ["Bed"], ["a", "b", "c"]), /3 open requests/);
  assert.equal(wantsToAsk(duck, ["a", "b", "c"]), false);
  assert.equal(wantsToAsk(duck, []), true);
  assert.equal(ai.mock.callCount(), 0);
  await askForSomething(duck, pip.needs, ["Bed"], []);
  assert.equal(wantsToAsk(duck, ["Beach ball"]), false); // that was just now
  assert.deepEqual(duck.requests, [{ name: "Beach ball", use: "kick the beach ball", why: "I'm bored!" }]);
});

test("a request becomes a thing, and the AI decides its effects once", async t => {
  const folder = await mkdtemp(join(tmpdir(), "things-"));
  t.after(() => rm(folder, { recursive: true }));
  const ai = fakeAI(t, { sleep: -5, food: 0, fun: 900 });
  assert.equal(isBuilt("Beach ball!", folder), false);
  assert.equal(await startThing({ name: "Beach ball!", use: "kick the ball" }, folder), "beach-ball");
  assert.equal(isBuilt("Beach ball!", folder), true);
  await assert.rejects(startThing({ name: "beach ball", use: "x" }, folder)); // never overwrites

  await addMissingEffects(await loadThings(folder), chooseEffects, folder);
  await addMissingEffects(await loadThings(folder), chooseEffects, folder);
  assert.equal(ai.mock.callCount(), 1);
  const saved = JSON.parse(await readFile(join(folder, "beach-ball", "thing.json"), "utf8"));
  assert.deepEqual(saved.uses.use.effects, { sleep: -5, fun: 70 });
  assert.ok(!inPond(saved.x, saved.z));
});

test("starting over deletes what you added, but keeps the bed and food", async t => {
  const folder = await mkdtemp(join(tmpdir(), "things-"));
  t.after(() => rm(folder, { recursive: true }));
  for (const name of ["Bed", "Food", "Kite"]) await startThing({ name, use: "use it" }, folder);
  await deleteAddedThings(folder);
  assert.deepEqual((await readdir(folder)).sort(), ["bed", "food"]);
});

test("Pip walks to the start of a path and follows it to the end", () => {
  const path = [{ at: 0, x: -2, y: 0, z: 0 }, { at: 1, x: 0, y: 1, z: 0 }, { at: 2, x: 2, y: 0, z: 0 }];
  addThing({ id: "ramp", x: 5, z: 5, radius: 1, uses: { ride: { text: "ride", seconds: 2, path } } });
  const pet = { x: 0, z: 0, needs: { sleep: 50, food: 50, fun: 50 }, doing: null };
  act(pet, { action: "ramp.ride" });
  assert.deepEqual([pet.x, pet.z], [3, 5]);
  assert.equal(onPath(pet), null); // not there yet
  live(pet, 0.5, true);
  assert.deepEqual([onPath(pet).x, onPath(pet).y], [4, 0.5]);
  live(pet, 1, true);
  assert.deepEqual([onPath(pet).x, onPath(pet).y], [6, 0.5]);
  assert.ok(onPath(pet).slope < 0);
  live(pet, 1, true);
  assert.equal(onPath(pet), null);
  delete actions["ramp.ride"];
});

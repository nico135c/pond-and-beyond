import test from "node:test";
import assert from "node:assert/strict";
import { pip, actions, act, addThing, catchUp, emergency, inPond, isAsleep, live, onPath, shortlist, WORLD_RADIUS } from "./public/pip.js";
import { goal, moveMood, noticeTalk, reasons } from "./public/mood.js";
import { placesFor, senses, startStep, toPlan } from "./public/plan.js";
import { fits, readThing, shapeOf } from "./public/check.js";
import { filesFrom, promptFor } from "./public/prompt.js";
import { pitch } from "./public/notes.js";
import { countDeed, newDuck, noticeThings, remember } from "./memory.js";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BEDTIME, adjustBedtime, isBedtime, nextNight, noticeVisit } from "./public/sleep.js";
import { addMissingEffects, deleteFile, deleteThing, isBuilt, deleteAddedThings, listFolders, loadThings, saveFile, startThing } from "./things.js";
import { ask, askWithBackup, budget, mayChoose, nextDay, useBudget } from "./ai.js";
import { askForSomething, becomeSomeone, chooseEffects, chooseGender, create, decide, grow, makePlan, reply, wantsToAsk } from "./brain.js";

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

test("Pip stays healthy for two days, whatever the AI picks, and sleeps at night", () => {
  const pet = { x: 0, z: 0, needs: { sleep: 90, food: 70, fun: 70 }, bedtime: 22, doing: null };
  const start = new Date(2026, 0, 5, 9).getTime();
  let asleep = 0;
  for (let second = 0; second < 48 * 60 * 60; second++) {
    const now = new Date(start + second * 1000);
    asleep += isAsleep(pet);
    const urgent = emergency(pet, now);
    if (urgent || !pet.doing) {
      act(pet, { action: urgent ?? shortlist(pet, now).at(-1) }, now); // even the worst pick is good enough
      for (let walk = 0; walk < 15; walk++) live(pet, 1, false);
    }
    live(pet, 1, true);
    for (const need of ["sleep", "food"]) assert.ok(pet.needs[need] > 0 && pet.needs[need] <= 100);
  }
  assert.ok(asleep > 15.9 * 3600 && asleep < 20.1 * 3600);
});

const AROUND = { senses: "", abilities: ["go to bed"], targets: ["the pond"] };

test("Pip runs ten laps around the pond, also when hunger gets in between", () => {
  const pet = { x: 9, z: -1, needs: { sleep: 80, food: 80, fun: 50 }, bedtime: 22, doing: null, route: [], plan: [] };
  const places = placesFor(pet, []);
  assert.match(senses(pet, places, new Date(2026, 0, 5, 12)), /12:00.*the pond 3 m to the west/);
  pet.plan = toPlan([{ do: "lap around", target: "the pond", times: 10, amount: 0, run: true }, { do: "fly", target: "none" }], places);
  assert.equal(pet.plan.length, 1); // it can't fly
  let round = 0;
  let last = Math.atan2(pet.z - places[0].z, pet.x - places[0].x);
  let meals = 0;
  for (let i = 0; i < 5000 && pet.plan.length; i++) {
    if (i === 40) pet.needs.food = 10;
    const urgent = emergency(pet);
    if (urgent) meals += act(pet, { action: urgent });
    else if (!pet.doing) startStep(pet);
    if (pet.doing.step) { // follows the corners
      const angle = Math.atan2(pet.z - places[0].z, pet.x - places[0].x);
      round += Math.atan2(Math.sin(angle - last), Math.cos(angle - last));
      last = angle;
      if (pet.route.length) Object.assign(pet, pet.route.shift());
      else live(pet, 1, true);
    } else live(pet, 1, true);
  }
  assert.equal(meals, 1);
  assert.ok(round / (2 * Math.PI) > 9.9 && round / (2 * Math.PI) < 11.1);
});

test("the mood follows how life is going, but slowly", () => {
  const HOUR = 60 * 60 * 1000;
  const live = (duck, needs, hours, talks = true) => {
    for (let i = 0; i < hours * 12; i++) {
      now += HOUR / 12;
      if (talks && i % 200 === 0) noticeTalk(duck.mood, now);
      moveMood(duck.mood, needs, things, now);
    }
    return duck.mood.value;
  };
  let now = Date.now();
  const duck = newDuck();
  Object.assign(duck.mood, { at: now, talkedAt: now, attachment: 0.7 });
  const [good, bad] = [{ sleep: 80, food: 75, fun: 70 }, { sleep: 30, food: 10, fun: 5 }];
  assert.ok(live(duck, good, 72) > 65);
  const happy = duck.mood.value;
  assert.ok(happy - live(duck, bad, 1) < 5); // one bad hour barely shows
  assert.ok(live(duck, bad, 72) < 30);
  assert.ok(reasons(duck.mood, things, now).some(({ text }) => text === "often hungry"));
  assert.ok(live(duck, good, 72) > 65);

  duck.mood.opinions["Bowl of seeds"] = { liking: 1, why: "always the same" };
  assert.ok(reasons(duck.mood, things, now).some(({ text, points }) => text === "not happy with the bowl of seeds" && points < 0));
  assert.ok(goal(reasons(duck.mood, things, now)) < happy);
});

test("an attached duck misses you, but is never miserable because of that", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const away = (attachment, days) => {
    const { mood } = newDuck();
    Object.assign(mood, { at: 0, talkedAt: 0, attachment, value: 75 });
    moveMood(mood, {}, things, days * DAY);
    return mood;
  };
  assert.ok(away(1, 0.9).value > 74); // once a day is enough
  const lonely = away(1, 10);
  assert.ok(lonely.value < 55 && lonely.value >= 45);
  assert.ok(away(0.1, 10).value > 70);
  noticeTalk(lonely, 10 * DAY);
  assert.ok(lonely.value > 65);
});

test("the duck thinks something of a thing, and changes its mind bit by bit", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2031, 0, 5, 12).getTime() });
  let opinion;
  t.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(
    { thought: "Hm", plan: [{ do: "wait" }], attachment: "attached", opinion: { about: "Bowl of seeds", ...opinion } }) }] } }] }));
  const duck = newDuck();
  const { opinions } = duck.mood;
  countDeed(duck, "eat some seeds");
  opinion = { liking: 8, why: "crunchy" };
  await makePlan(duck, pip.needs, AROUND, things);
  assert.equal(opinions["Bowl of seeds"].liking, 8);
  assert.equal(duck.mood.attachment, 0.7);
  opinion = { liking: 1, why: "seeds again" };
  countDeed(duck, "eat some seeds");
  await makePlan(duck, pip.needs, AROUND, things);
  assert.equal(opinions["Bowl of seeds"].liking, 8); // not within the hour
  t.mock.timers.tick(2 * 60 * 60 * 1000);
  await makePlan(duck, pip.needs, AROUND, things);
  assert.deepEqual([opinions["Bowl of seeds"].liking, opinions["Bowl of seeds"].why], [6, "seeds again"]);

  const eat = liking => {
    const pet = { x: 0, z: 0, needs: { sleep: 50, food: 20, fun: 50 }, likings: { "Bowl of seeds": liking }, doing: null };
    act(pet, { action: "food.eat" });
    return pet.doing.effects.food;
  };
  assert.ok(eat(2) < 30 && eat(7) === 50 && eat(10) > 60);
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
  assert.deepEqual((await decide(duck, pip.needs, ["go to bed", "take a break"])).plan, [{ do: "go to bed" }]);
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
  assert.deepEqual((await reply(duck, pip.needs, "Hello!", AROUND)).plan, []);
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

test("a chat asks a busy Gemini once more", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2029, 0, 9).getTime() });
  const answers = [Response.json({}, { status: 503 }), Response.json({ candidates: [{ content: { parts: [{ text: "Quack!" }] } }] })];
  t.mock.method(globalThis, "fetch", async () => answers.shift());
  assert.equal((await askWithBackup([])).by, "Gemini");
});

test("the duck remembers what you tell it, and uses that in the next chat", async t => {
  const ai = fakeAI(t, { say: "Nice!", action: "nothing", remember: "My friend likes rain." }, { say: "Quack", action: "nothing", remember: "" });
  const duck = newDuck();
  await reply(duck, pip.needs, "I like rain", AROUND);
  await reply(duck, pip.needs, "Hi", AROUND);
  assert.deepEqual(duck.memories.map(({ text, told }) => ({ text, told })), [{ text: "My friend likes rain", told: true }]);
  assert.match(ai.mock.calls[1].arguments[1].body, /My friend likes rain \(today\)/);
});

test("old memories fade, but what you said is not pushed out by events", () => {
  const duck = newDuck();
  remember(duck, "My friend likes rain", true);
  remember(duck, "my friend likes rain", true); // knows that already
  for (let i = 0; i < 30; i++) remember(duck, `Event ${i}`);
  assert.equal(duck.memories.length, 11);
  assert.equal(duck.memories[0].text, "My friend likes rain");
  assert.equal(duck.memories.at(-1).text, "Event 29");
});

test("a finished day and a new thing become memories", () => {
  const duck = { ...newDuck(), name: "Maple", requests: [{ name: "Kite" }] };
  for (const did of ["swim", "nap", "swim"]) countDeed(duck, did, "Mon Jan 05 2026");
  assert.equal(duck.memories.length, 0);
  countDeed(duck, "nap", "Tue Jan 06 2026");
  assert.deepEqual(duck.today, { date: "Tue Jan 06 2026", did: { nap: 1 } });
  noticeThings(duck, ["Bed"]); // the first time, everything was there already
  noticeThings(duck, ["Bed", "Kite"]);
  assert.deepEqual(duck.memories.map(memory => memory.text), [
    "On Mon Jan 05 2026 I mostly did this: swim 2x, nap 1x", "My friend built this for me: Kite. I had asked for it",
  ]);
});

test("with a key the duck uses Gemini, but not for every choice", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  const answers = [Response.json({ candidates: [{ content: { parts: [{ text: '{"action":"rest"}' }] } }] }), Response.json({ error: { details: [
    { violations: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] }, { retryDelay: "90s" },
  ] } }, { status: 429 }), Response.json({ candidates: [{ content: { parts: [{ text: "Quack" }] } }] })];
  t.mock.method(console, "error", () => {});
  const fetch = t.mock.method(globalThis, "fetch", async () => answers.shift());
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2030, 0, 5, 20).getTime() });

  assert.equal(mayChoose(22), true);
  assert.equal(mayChoose(22), false); // that was less than a minute ago
  assert.deepEqual(await ask([{ role: "system", content: "Hi" }, { role: "user", content: "What now?" }], {}), { action: "rest" });
  const [url, { body }] = fetch.mock.calls[0].arguments;
  assert.match(url, /googleapis/);
  assert.deepEqual(JSON.parse(body).contents, [{ role: "user", parts: [{ text: "What now?" }] }]);

  t.mock.timers.tick(5 * 60 * 1000);
  assert.equal(mayChoose(22), true);
  t.mock.timers.tick(5 * 60 * 1000);
  await assert.rejects(ask([]), /limit per minute/);
  t.mock.timers.tick(89 * 1000);
  assert.equal(mayChoose(22), false); // Gemini said to wait 90 seconds
  await assert.rejects(ask([]), /limit per minute/);
  assert.equal(fetch.mock.callCount(), 2); // that one never went to Gemini
  t.mock.timers.tick(2 * 1000);
  assert.equal(await ask([]), "Quack");
});

test("the duck leaves requests for the chat, and sulks when all are used", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2030, 0, 6, 12).getTime() });
  const fetch = t.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: "Quack" }] } }] }));
  let saved;
  useBudget({}, usage => { saved = structuredClone(usage); });
  await ask([], undefined, true);
  assert.equal(saved.gemini.used, 1);
  useBudget({ day: saved.gemini.day, used: 400 }, () => {}); // as it was saved before there were more services
  assert.equal(mayChoose(22), false);
  await assert.rejects(ask([]), /for talking/);
  assert.equal(await ask([], undefined, true), "Quack");
  useBudget({ gemini: { ...saved.gemini, used: 500 } }, () => {});
  const duck = newDuck();
  const { plan, sulks } = await reply(duck, pip.needs, "Go to bed", AROUND);
  assert.deepEqual([plan.length, sulks, duck.chat.length, fetch.mock.callCount()], [0, true, 2, 2]);
  t.mock.timers.setTime(nextDay() + 1000);
  assert.match(budget(), /^0 of 500/); // a new day
});

test("a night is 8 to 10 hours, and a bit different every time", () => {
  const nights = Array.from({ length: 60 }, (_, day) => nextNight(22, new Date(2026, 0, 5 + day, 12)));
  const hours = nights.map(({ from, to }) => (to - from) / 3600000);
  assert.ok(hours.every(length => length >= 8 && length <= 10));
  assert.ok(Math.max(...hours) - Math.min(...hours) > 1);
  assert.equal(isBedtime(22, new Date(2026, 0, 6, 3)), true);
  assert.equal(isBedtime(22, new Date(2026, 0, 6, 15)), false);
});

test("the bedtime moves when you often come at night, and back when you don't", () => {
  const { sleep } = newDuck();
  const day = (number, ...hours) => {
    adjustBedtime(sleep, new Date(2026, 0, number, 12));
    for (const hour of hours) noticeVisit(sleep, new Date(2026, 0, number, hour));
  };
  day(1, 23, 1, 2);
  day(2);
  day(3);
  assert.equal(sleep.bedtime, BEDTIME); // one late night changes nothing
  for (let number = 4; number < 7; number++) day(number, 23, 1, 2);
  assert.ok(sleep.bedtime !== BEDTIME && sleep.bedtime !== 3); // on its way
  for (let number = 7; number < 20; number++) day(number, 23, 1, 2);
  assert.equal(sleep.bedtime, 3); // goes to bed after you leave
  day(45);
  day(60);
  assert.equal(sleep.bedtime, BEDTIME);
});

test("sleep and food are looked after while you are away", () => {
  const away = (from, to, sleep) => {
    const pet = { bedtime: 22, needs: { sleep, food: 10, fun: 90 } };
    catchUp(pet, new Date(2026, 0, 5, from).getTime(), new Date(2026, 0, 5, to).getTime());
    return pet.needs;
  };
  assert.ok(away(9, 21, 100).sleep < 50); // a long day
  const morning = away(21, 33, 40);
  assert.ok(morning.sleep > 85);
  assert.deepEqual([morning.food, morning.fun], [60, 90]);
});

test("the local AI answers the chat when Gemini can't", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2030, 0, 9).getTime() }); // after the limits in the tests above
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
  assert.deepEqual((await reply(duck, pip.needs, "Go to bed", AROUND)).plan, [{ do: "go to bed" }]);
  assert.deepEqual((await reply(duck, pip.needs, "Fly to the moon", AROUND)).plan, []);
});

test("the duck asks for something, but not too often or too much", async t => {
  const ai = fakeAI(t, { name: "Beach ball", use: "kick the beach ball", why: "I'm bored!" });
  const duck = newDuck();
  await assert.rejects(askForSomething(duck, pip.needs, [{ name: "Bed", uses: {} }], ["a", "b", "c"]), /3 open requests/);
  assert.equal(wantsToAsk(duck, ["a", "b", "c"]), false);
  assert.equal(wantsToAsk(duck, []), true);
  assert.equal(ai.mock.callCount(), 0);
  await askForSomething(duck, pip.needs, [{ name: "Bed", uses: {} }], []);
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

test("the duck creates something, and repeats it when it can't think of anything new", async t => {
  process.env.GEMINI_API_KEY = "test";
  t.after(() => delete process.env.GEMINI_API_KEY);
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["Date"], now: new Date(2032, 0, 5, 12).getTime() });
  let answer = { title: "Rain", content: { dots: [{ x: 1 }, { x: 2 }] } };
  const ai = t.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }));
  const board = { id: "board", name: "Board", uses: { draw: { text: "draw", create: { ask: "Dots.", example: { dots: [{ x: 5 }] } } } } };
  const duck = newDuck();
  const made = await create(duck, pip.needs, board, "draw");
  assert.deepEqual([made.title, made.again, duck.made.length], ["Rain", false, 1]);
  assert.equal((await create(duck, pip.needs, board, "draw")).again, true); // too soon for something new
  assert.equal((await create(duck, pip.needs, board, "draw", "Make rain again!")).again, true); // you asked for the old one
  assert.equal(ai.mock.callCount(), 1);
  answer = { title: "Broken", content: { dots: [{ x: "left" }] } };
  assert.equal((await create(duck, pip.needs, board, "draw", "Make the sun")).title, "Rain"); // that didn't fit the thing
  assert.deepEqual((await create(newDuck(), pip.needs, board, "draw")).content, { dots: [{ x: 5 }] }); // nothing yet, so the example
});

test("an example becomes the form of an answer", () => {
  const example = { notes: [{ note: "C4", at: 0 }], loud: true };
  assert.deepEqual(shapeOf(example).properties.notes.items.required, ["note", "at"]);
  assert.ok(fits(example, { notes: [], loud: false }));
  assert.ok(!fits(example, { notes: [{ note: 4, at: 0 }], loud: false }));
  assert.throws(() => readThing('{"name": "Bed"}'), /"x" has to be a number/);
});

test("the workshop only touches files of things", async t => {
  const from = await mkdtemp(join(tmpdir(), "things-"));
  t.after(() => rm(from, { recursive: true }));
  const folder = await startThing({ name: "Dot board", use: "make dots", creates: true }, from);
  assert.ok((await loadThings(from))[0].uses.use.create);
  await saveFile(folder, "boing.mp3", Buffer.from("boing"), from);
  assert.deepEqual(Object.keys((await listFolders(from))[0].files), ["boing.mp3", "model.js", "thing.json"]);
  for (const [where, name] of [[folder, "../x.js"], [folder, "x.html"], [folder, ".env"], ["..", "x.js"], ["nothing", "x.js"]]) {
    await assert.rejects(saveFile(where, name, "x", from));
  }
  await assert.rejects(saveFile(folder, "thing.json", "{", from), /valid JSON/);
  await assert.rejects(deleteThing("..", from));
  await assert.rejects(deleteThing("bed", from));
  await deleteFile(folder, "boing.mp3", from);
  await deleteThing(folder, from);
  assert.deepEqual(await listFolders(from), []);
});

test("both files are found in an AI's answer", () => {
  const files = filesFrom('Sure!\n```json\n{ "uses": {} }\n```\nand\n```js\nexport function makeModel() {}\n```\nHave fun!');
  assert.deepEqual(files, { "thing.json": '{ "uses": {} }\n', "model.js": "export function makeModel() {}\n" });
  assert.deepEqual(Object.keys(filesFrom("export function makeModel() {}")), ["model.js"]);
  assert.deepEqual(filesFrom("Hello"), {});
});

// A fake internet with all services. "answers" has a function for each address, which returns [status, body, headers].
function fakeServices(t, date, answers) {
  const keys = ["GEMINI_API_KEY", "GROQ_API_KEY", "OPENROUTER_API_KEY"];
  for (const key of keys) process.env[key] = "test";
  t.after(() => [...keys, "AI_ORDER"].forEach(key => delete process.env[key]));
  t.mock.method(console, "error", () => {});
  t.mock.timers.enable({ apis: ["Date"], now: date.getTime() });
  useBudget({}, () => {});
  const asked = [];
  t.mock.method(globalThis, "fetch", async (url, { body }) => {
    const name = Object.keys(answers).find(part => url.includes(part)) ?? "nobody";
    const { model } = JSON.parse(body);
    asked.push(model ?? "gemini");
    const [status, answer, headers] = (answers[name] ?? (() => [500, {}]))(JSON.parse(body));
    return Response.json(answer, { status, headers });
  });
  return asked;
}
const says = content => ({ choices: [{ message: { content: JSON.stringify(content) } }] });

test("the next service takes over when one is used up, and the first one comes back", async t => {
  const form = { type: "object", properties: { say: { type: "string" } }, required: ["say"] };
  let gemini = [429, { error: { details: [{ violations: [{ quotaId: "RequestsPerMinute" }] }, { retryDelay: "60s" }] } }];
  let sent;
  const asked = fakeServices(t, new Date(2033, 0, 5, 12), {
    googleapis: () => gemini,
    "groq.com": body => { sent = body; return body.model.includes("120b") ? [429, {}, { "retry-after": "7200" }] : [200, says({ say: "Quack from Groq" })]; },
  });
  assert.deepEqual(await askWithBackup([], form), { answer: { say: "Quack from Groq" }, by: "Groq" });
  assert.deepEqual(asked, ["gemini", "openai/gpt-oss-120b", "qwen/qwen3.8-27b"]);
  assert.equal(sent.response_format.json_schema.schema.additionalProperties, false);
  await ask([], form);
  assert.equal(asked.length, 4); // straight to the one that works
  assert.match(budget(), /of 850 requests used today \(Gemini 1 of 500, Groq 102 of 300, OpenRouter 0 of 50\)/);

  gemini = [200, { candidates: [{ content: { parts: [{ text: '{"say":"Quack from Gemini"}' }] } }] }];
  t.mock.timers.tick(61 * 1000);
  assert.equal((await askWithBackup([], form)).by, "Gemini");
  process.env.AI_ORDER = "groq, gemini";
  assert.equal((await askWithBackup([], form)).by, "Groq");
});

test("an answer in the wrong form goes to the next service, and the duck only sulks when all are used up", async t => {
  const form = { type: "object", properties: { say: { type: "string", enum: ["a", "b"] } }, required: ["say"] };
  const asked = fakeServices(t, new Date(2034, 0, 5, 12), {
    "groq.com": ({ model }) => [200, says(model.includes("120b") ? { say: "c" } : { talk: 1 })],
    openrouter: () => [200, says({ say: "b" })],
  });
  process.env.AI_ORDER = "groq, openrouter";
  assert.deepEqual(await askWithBackup([], form), { answer: { say: "b" }, by: "OpenRouter" });
  assert.equal(asked.length, 4);
  const day = new Date().toLocaleString("en-US", { timeZone: "UTC", dateStyle: "short" });
  const usedUp = Object.fromEntries(["groq-large", "groq-qwen", "groq-small"].map(id => [id, { day, used: 100 }]));
  useBudget({ ...usedUp, openrouter: { day, used: 49 } }, () => {});
  await assert.rejects(ask([], form), /for talking/); // the share for the chat counts for all of them together
  assert.equal((await askWithBackup([], form)).by, "OpenRouter");
  assert.equal((await reply(newDuck(), pip.needs, "Hi", AROUND)).sulks, true);
  assert.equal(mayChoose(22), false);
});

test("the prompt for an AI tells where the pond is", () => {
  const prompt = promptFor({ files: { "thing.json": "{}", "model.js": "" }, others: [] });
  const [, x, z] = prompt.match(/such as x (\S+), z (\S+)\./);
  assert.ok(inPond(Number(x), Number(z)));
});

test("notes have the right pitch", () => {
  const right = { A4: 440, C4: 261.63, C5: 523.25, E5: 659.26, G5: 783.99, C6: 1046.5, "F#4": 369.99, Bb3: 233.08, "C#5": 554.37, Db5: 554.37, a2: 110 };
  for (const [note, hertz] of Object.entries(right)) assert.ok(Math.abs(pitch(note) - hertz) < 0.01, `${note} is ${pitch(note)}`);
  assert.equal(pitch(440), 440);
  assert.ok(Number.isNaN(pitch("H4")));
});

// The duck's mood. It moves slowly, over hours and days, towards how good life is right now: how the needs usually are,
// what the duck thinks of its things, how well it sleeps, and whether you come to talk.
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const SLOW = 12; // hours that the mood needs to get most of the way
const USUAL = 6; // the same for how the needs usually are
const CLOSED = 10 * 60 * 1000; // no news for this long means the page was closed
const NOT_MISERABLE = 45; // being away never brings the mood lower than this

// How much a duck needs you, from 0 to 1. Each duck has its own level.
export const ATTACHMENT = { independent: 0.1, easygoing: 0.4, attached: 0.7, "very attached": 1 };
export const attachmentWord = level => Object.keys(ATTACHMENT).reduce((best, word) => (
  Math.abs(ATTACHMENT[word] - level) < Math.abs(ATTACHMENT[best] - level) ? word : best));

export const NEW_MOOD = {
  value: 65, // 100 is great, 0 is terrible
  at: null, // when it was last worked out
  attachment: null, // 0 to 1, see above
  usual: { sleep: 60, food: 60, fun: 60 }, // how the needs were lately
  talkedAt: null, // when you last said something
  woken: [], // when you woke the duck up
  opinions: {}, // of each thing, by its name: { liking: 0 to 10, why, at, uses }
};

export function moodWord(value) {
  return value < 20 ? "miserable" : value < 40 ? "a bit down" : value < 60 ? "okay" : value < 80 ? "good" : "great";
}

// How long the duck is fine without talking to you, and how much it minds after that.
export const patience = attachment => (24 + (1 - attachment) * 72) * HOUR;
function missing(mood, now) {
  const late = now - mood.talkedAt - patience(mood.attachment);
  return Math.min(1, Math.max(0, late / (1.5 * DAY))) * 25 * mood.attachment;
}

// Everything that pulls the mood up or down: { points, text }, the strongest first. "things" are the thing.json files.
export function reasons(mood, things, now) {
  const list = [];
  const add = (points, text) => { if (Math.abs(points) >= 1.5) list.push({ points, text }); };
  for (const [need, low, high] of [["sleep", "often tired", "well rested"], ["food", "often hungry", "well fed"], ["fun", "often bored", "having fun"]]) {
    const points = Math.min(8, Math.max(-18, (mood.usual[need] - 50) * 0.4));
    add(points, points < 0 ? low : high);
  }

  const good = { sleep: [], food: [], fun: [] }; // the opinions of the things for each need
  for (const thing of things) {
    const opinion = mood.opinions[thing.name];
    if (!opinion) continue;
    const effects = Object.values(thing.uses).map(use => use.effects ?? {});
    const total = need => effects.reduce((sum, effect) => sum + (effect[need] ?? 0) * (need === "sleep" ? 5 : 1), 0);
    good[Object.keys(good).sort((a, b) => total(b) - total(a))[0]].push({ ...opinion, name: thing.name.toLowerCase() });
  }
  for (const opinions of Object.values(good)) { // the best one counts, so something better makes up for a boring one
    const best = opinions.sort((a, b) => b.liking - a.liking)[0];
    if (best) add((best.liking - 5) * 2.4, `${best.liking < 5 ? "not happy with" : "likes"} the ${best.name}`);
  }
  if (!good.fun.length) add(-4, "not much around to play with");

  const woken = mood.woken.filter(time => now - time < 3 * DAY).length;
  add(-5 * Math.min(3, woken), woken === 1 ? "woken up at night" : `woken up ${woken} times lately`);
  add(-missing(mood, now), "misses you");
  if (now - mood.talkedAt < DAY) add(3 + 5 * mood.attachment, "likes talking to you");
  return list.sort((a, b) => Math.abs(b.points) - Math.abs(a.points));
}

// Where the mood is going if nothing changes.
export const goal = list => Math.min(100, Math.max(0, list.reduce((sum, { points }) => sum + points, 52)));

// Lets time pass. Call this now and then with how the needs are.
export function moveMood(mood, needs, things, now) {
  const before = mood.at ?? now;
  mood.at = now;
  mood.woken = mood.woken.filter(time => now - time < 3 * DAY);
  const hours = (now - before) / HOUR;
  if (now - before > CLOSED) {
    // The page was closed, so nobody saw how it went. The duck looked after itself, and only missed you.
    for (const need in mood.usual) mood.usual[need] += (60 - mood.usual[need]) * closer(hours, USUAL);
    if (mood.value < 60) mood.value += (60 - mood.value) * closer(hours, 48);
    const least = Math.min(mood.value, NOT_MISERABLE);
    mood.value = Math.max(least, mood.value - (missing(mood, now) - missing(mood, before)));
    return;
  }
  for (const need in mood.usual) mood.usual[need] += (needs[need] - mood.usual[need]) * closer(hours, USUAL);
  mood.value += (goal(reasons(mood, things, now)) - mood.value) * closer(hours, SLOW);
}
const closer = (hours, slow) => 1 - Math.exp(-hours / slow);

// You said something. That makes up for most of the time the duck missed you.
export function noticeTalk(mood, now) {
  mood.value = Math.min(100, mood.value + 0.8 * missing(mood, now));
  mood.talkedAt = now;
}

export function noticeWaking(mood, now) {
  if (now - (mood.woken.at(-1) ?? 0) > HOUR) mood.woken.push(now);
}

// A thing that the duck likes helps more, and a disappointing one helps less. "liking" is from 0 to 10.
export const helps = (liking = 7) => 0.4 + liking * 0.6 / 7;

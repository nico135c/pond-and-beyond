// Chooses which AI the duck uses, and spreads the free requests over the day. services.js has the list to choose from.
import { SERVICES } from "./services.js";
import * as ollama from "./ollama.js";
import { awakeTime } from "./public/sleep.js";

const MINUTE = 60 * 1000;
const FOR_YOU = 100; // of all free requests in a day, how many are kept for when you talk to the duck
const FOR_YOU_PART = 0.2; // but never more than this part of them, for when you have only a few
const CHAT_WAITS = 15 * 1000; // about as long as the local AI needs for an answer
const BUSY_WAITS = 2 * 1000; // a busy AI often answers when you ask again

// The services with a key, in the order of AI_ORDER in .env, such as "groq, gemini". Without that, in the order of the list.
function services() {
  const order = (process.env.AI_ORDER ?? "").toLowerCase().split(",").map(name => name.trim()).filter(Boolean);
  const mine = SERVICES.filter(({ key }) => process.env[key]);
  if (!order.length) return mine;
  return order.flatMap(name => mine.filter(service => service.name.toLowerCase() === name));
}
const online = () => services().length > 0; // otherwise the duck only has the local AI
const total = (list, number) => list.reduce((sum, service) => sum + number(service), 0);

// How many requests are used today, for each service. The server gives the saved counts, so a restart doesn't forget them.
let usage = {}; // such as { gemini: { day, used } }
let saveUsage = () => {};
export function useBudget(saved, save) {
  usage = saved.day ? { gemini: saved } : { ...saved }; // Gemini used to be the only one
  saveUsage = save;
}

const clock = (dayIn, options) => new Date().toLocaleString("en-US", { timeZone: dayIn, ...options });
function used({ id, dayIn }) {
  const day = clock(dayIn, { dateStyle: "short" });
  if (usage[id]?.day !== day) usage[id] = { day, used: 0 };
  return usage[id].used;
}
function count(service, requests) {
  const now = used(service);
  usage[service.id].used = Math.min(service.perDay, now + requests);
  saveUsage(usage);
}
const forTalking = () => Math.min(FOR_YOU, total(services(), ({ perDay }) => perDay) * FOR_YOU_PART);
const left = service => service.perDay - used(service);
function renewed({ dayIn }) {
  const [hours, minutes] = clock(dayIn, { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).split(":").map(Number);
  return Date.now() + (24 * 60 - hours * 60 - minutes) * MINUTE;
}
// When the first service has free requests again.
export const nextDay = () => Math.min(...services().map(renewed));

// Services to leave alone for a while, because of a limit per minute: { until, error } for each id.
const limited = {};
const isLimited = ({ id }) => Date.now() < (limited[id]?.until ?? 0);
const ready = () => services().filter(service => left(service) > 0 && !isLimited(service));

export const aiName = () => (online() ? (ready()[0] ?? services()[0]).name : `${ollama.NAME}, because there is no key in .env`);
export function budget() {
  if (!online()) return "";
  const names = [...new Set(services().map(({ name }) => name))];
  const part = list => `${total(list, used)} of ${total(list, ({ perDay }) => perDay)}`;
  return `${part(services())} requests used today`
    + (names.length > 1 ? ` (${names.map(name => `${name} ${part(services().filter(service => service.name === name))}`).join(", ")})` : "");
}

const usedUp = message => Object.assign(new Error(message), { usedUp: true });

// "forYou" is true for what you ask for, such as a chat. Everything else has to leave some requests for that.
export async function ask(messages, schema, forYou = false) {
  return online() ? (await askOnline(messages, schema, forYou)).answer : ollama.ask(messages, schema);
}

// Asks the favourite service, and the next one if that doesn't work. Returns { answer, by }.
async function askOnline(messages, schema, forYou, mayRetry = true) {
  const all = total(services(), left);
  if (all <= 0) throw usedUp("today's free requests are used up");
  if (!forYou && all <= forTalking()) throw usedUp("the rest of today's free requests are for talking");
  let problem = services().filter(isLimited).map(({ id }) => limited[id].error)[0]; // asking those now would only fail
  let busy = false;
  for (const service of ready()) {
    count(service, 1);
    try {
      return { answer: await service.ask(messages, schema), by: service.name };
    } catch (error) {
      console.error(`${service.id}: ${error.message}`);
      problem = error;
      busy ||= Boolean(error.busy);
      if (error.wholeDay) count(service, service.perDay); // the service counts better than we do
      if (error.wait) limited[service.id] = { until: Date.now() + error.wait, error };
    }
  }
  if (busy && mayRetry) {
    await new Promise(resolve => setTimeout(resolve, BUSY_WAITS));
    return askOnline(messages, schema, forYou, false);
  }
  throw total(services(), left) > 0 ? problem : usedUp(problem.message);
}

// Only the online AIs are smart enough to make plans and create things. The local AI picks one thing to do.
export const canPlan = online;

// Why instinct decides when mayChoose says no.
export function whyInstinct() {
  if (total(services(), left) <= forTalking()) return "because today's free requests are used up";
  const waiting = ready().length ? null : services().find(isLimited);
  return waiting ? `because ${limited[waiting.id].error.message}` : "to spread the free requests over the day";
}

// For the chat: when none of the services can answer, the local AI does. Also tells who answered.
// If a limit is nearly over, it waits for that and tries once more first.
export async function askWithBackup(messages, schema, mayWait = true) {
  if (!online()) return { answer: await ollama.ask(messages, schema), by: aiName() };
  try {
    return await askOnline(messages, schema, true);
  } catch (error) {
    if (error.usedUp) throw error;
    const wait = Math.min(...services().filter(service => left(service) > 0 && isLimited(service)).map(({ id }) => limited[id].until)) - Date.now();
    if (mayWait && wait <= CHAT_WAITS) {
      await new Promise(resolve => setTimeout(resolve, wait + 10));
      return askWithBackup(messages, schema, false);
    }
    console.error(`The local AI answers this chat: ${error.message}`);
    try {
      return { answer: await ollama.ask(messages, schema), by: `${ollama.NAME}, which is slower, because ${error.message}` };
    } catch {
      throw error; // no local AI either, so the online problem is the one to show
    }
  }
}

// May the AI make a plan now? Never more than one a minute. The free requests are also spread over the time the duck is
// awake until they are renewed.
let lastChoice = 0;
export function mayChoose(bedtime) {
  if (!online()) return isTime(MINUTE);
  const own = total(services(), left) - forTalking();
  if (!ready().length || own <= 0) return false;
  return isTime(Math.max(MINUTE, awakeTime(bedtime, Date.now(), Math.max(...services().map(renewed))) / own));
}
function isTime(pause) {
  if (Date.now() < lastChoice + pause) return false;
  lastChoice = Date.now();
  return true;
}

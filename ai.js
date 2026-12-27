// Chooses which AI the duck uses, and saves some of the free Gemini limit for the chat.
import * as gemini from "./gemini.js";
import * as ollama from "./ollama.js";

const MINUTE = 60 * 1000;
const CHAT_WAITS = 15 * 1000; // about as long as the local AI needs for an answer
const CHOICES_PER_DAY = 350; // Gemini allows about 500 questions a day. The rest is for chatting.

// Gemini when there is a key in .env, otherwise the local AI.
const current = () => (process.env.GEMINI_API_KEY ? gemini : ollama);
export const aiName = () => (current() === gemini ? gemini.NAME : `${ollama.NAME}, because there is no Gemini key in .env`);

let nextChoice = 0; // the time when the duck may ask Gemini for a choice again
let limited = null; // Gemini's last limit error, and until when we leave it alone
let limitedUntil = 0;
let today = "";
let choicesToday = 0;

export async function ask(messages, schema) {
  if (isLimited()) throw limited; // asking again now would only fail
  try {
    return await current().ask(messages, schema);
  } catch (error) {
    if (error.wait) {
      limited = error;
      limitedUntil = Date.now() + error.wait;
    }
    throw error;
  }
}

const isLimited = () => current() === gemini && Date.now() < limitedUntil;

// Why instinct decides when mayChoose says no.
export const whyInstinct = () => (isLimited() ? `because ${limited.message}` : "to save the free AI limit");

// For the chat: when Gemini can't answer, the local AI does. Also tells who answered.
// If Gemini's limit is nearly over, it waits for that and tries once more first.
export async function askWithBackup(messages, schema, mayWait = true) {
  try {
    return { answer: await ask(messages, schema), by: aiName() };
  } catch (error) {
    if (current() === ollama) throw error; // that was the local AI already
    const left = limitedUntil - Date.now();
    if (mayWait && left > 0 && left <= CHAT_WAITS) {
      await new Promise(resolve => setTimeout(resolve, left + 10));
      return askWithBackup(messages, schema, false);
    }
    console.error(`The local AI answers this chat: ${error.message}`);
    try {
      return { answer: await ollama.ask(messages, schema), by: `${ollama.NAME}, which is slower, because ${error.message}` };
    } catch {
      throw error; // no local AI either, so Gemini's problem is the one to show
    }
  }
}

// May the AI make this choice? With Gemini that is once a minute, and instinct does the ones in between.
export function mayChoose() {
  if (current() !== gemini) return true;
  const date = new Date().toDateString();
  if (date !== today) {
    today = date;
    choicesToday = 0;
  }
  if (isLimited() || Date.now() < nextChoice || choicesToday >= CHOICES_PER_DAY) return false;
  nextChoice = Date.now() + MINUTE;
  choicesToday++;
  return true;
}

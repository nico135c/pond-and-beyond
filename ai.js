// Chooses which AI the duck uses, and saves some of the free Gemini limit for the chat.
import * as gemini from "./gemini.js";
import * as ollama from "./ollama.js";

const MINUTE = 60 * 1000;
const CHOICES_PER_DAY = 350; // Gemini allows about 500 questions a day. The rest is for chatting.

// Gemini when there is a key in .env, otherwise the local AI.
const current = () => (process.env.GEMINI_API_KEY ? gemini : ollama);
export const aiName = () => (current() === gemini ? gemini.NAME : `${ollama.NAME}, because there is no Gemini key in .env`);

let nextChoice = 0; // the time when the duck may ask Gemini for a choice again
let today = "";
let choicesToday = 0;

export async function ask(messages, schema) {
  try {
    return await current().ask(messages, schema);
  } catch (error) {
    if (error.limit) nextChoice = Date.now() + 15 * MINUTE;
    throw error;
  }
}

// For the chat: when Gemini can't answer, the local AI does. Also tells who answered.
export async function askWithBackup(messages, schema) {
  try {
    return { answer: await ask(messages, schema), by: aiName() };
  } catch (error) {
    if (current() === ollama) throw error; // that was the local AI already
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
  if (Date.now() < nextChoice || choicesToday >= CHOICES_PER_DAY) return false;
  nextChoice = Date.now() + MINUTE;
  choicesToday++;
  return true;
}

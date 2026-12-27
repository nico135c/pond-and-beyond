// The online AIs that the duck can use, the favourite first. Only the ones with a key in .env are used.
// When one has no free requests left, the next one takes over. Each model counts its own requests at Groq.
//   perDay   how many free requests you get. These change now and then:
//            https://aistudio.google.com/rate-limit, https://console.groq.com/settings/limits and https://openrouter.ai/docs/api-reference/limits
//   dayIn    where a new day of requests starts at midnight
// Most other AI services work like Groq, so you can add one by copying a line. Give it its own id.
import * as gemini from "./gemini.js";
import { chatWith } from "./chat.js";

const GROQ = { name: "Groq", key: "GROQ_API_KEY", perDay: 100, dayIn: "UTC", url: "https://api.groq.com/openai/v1/chat/completions" };

export const SERVICES = [
  { id: "gemini", name: "Gemini", key: "GEMINI_API_KEY", perDay: 500, dayIn: "America/Los_Angeles", ask: gemini.ask },
  { ...GROQ, id: "groq-large", ask: chatWith(GROQ, { model: "openai/gpt-oss-120b", reasoning_effort: "low" }) },
  { ...GROQ, id: "groq-qwen", ask: chatWith(GROQ, { model: "qwen/qwen3.8-27b", reasoning_effort: "none" }) },
  { ...GROQ, id: "groq-small", ask: chatWith(GROQ, { model: "openai/gpt-oss-20b", reasoning_effort: "low" }) },
  {
    id: "openrouter", name: "OpenRouter", key: "OPENROUTER_API_KEY", perDay: 50, dayIn: "UTC", // picks a random free model
    ask: chatWith({ name: "OpenRouter", key: "OPENROUTER_API_KEY", url: "https://openrouter.ai/api/v1/chat/completions" },
      { model: "openrouter/free", provider: { require_parameters: true } }),
  },
];

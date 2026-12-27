// The online AI: Google's Gemini. Fast, and free up to a limit. It needs a key in the .env file, see README.md.
const MODEL = "gemini-3.5-flash-lite";

const MINUTE = 60 * 1000;

export async function ask(messages, schema) {
  const system = messages.filter(message => message.role === "system");
  const rest = messages.filter(message => message.role !== "system");
  let response;
  try {
    response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY },
      body: JSON.stringify({
        systemInstruction: { parts: system.map(({ content }) => ({ text: content })) },
        contents: rest.map(({ role, content }) => ({ role: role === "assistant" ? "model" : "user", parts: [{ text: content }] })),
        generationConfig: schema && { responseFormat: { text: { mimeType: "APPLICATION_JSON", schema } } },
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? "Gemini took too long" : "can't reach Gemini, is the internet working?");
  }
  const answer = await response.json().catch(() => ({}));
  if (response.status === 429) throw limitError(answer.error?.details ?? []);
  if (response.status === 503) throw Object.assign(new Error("Gemini is too busy right now"), { busy: true });
  if (!response.ok) throw new Error(`Gemini said: ${answer.error?.message ?? response.status}`);
  const text = answer.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("").trim();
  if (!text) throw new Error("Gemini gave no answer");
  return schema ? JSON.parse(text) : text;
}

// Gemini tells which limit was hit, and how long to wait. "wait" is in milliseconds.
function limitError(details) {
  const limits = details.flatMap(detail => detail.violations ?? []).map(({ quotaId }) => String(quotaId));
  const delay = details.map(detail => parseFloat(detail.retryDelay) * 1000).find(Number.isFinite) ?? 0;
  console.error(`Gemini limit reached: ${limits.join(", ") || "it didn't say which one"}`);
  if (limits.some(id => id.includes("PerDay"))) return Object.assign(new Error("Gemini's free limit for today is used up"), { wholeDay: true });
  const [limit, wait] = limits.some(id => id.includes("PerMinute")) ? ["free limit per minute", delay || MINUTE]
    : ["free limit", 5 * MINUTE];
  return Object.assign(new Error(`Gemini's ${limit} is used up`), { wait: Math.max(wait, delay) });
}

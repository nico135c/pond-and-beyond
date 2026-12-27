// The online AI: Google's Gemini. Fast, and free up to a limit. It needs a key in the .env file, see README.md.
const MODEL = "gemini-3.5-flash-lite";

export const NAME = "Gemini";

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
  if (response.status === 429) throw Object.assign(new Error("the free Gemini limit is used up for now"), { limit: true });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`Gemini said: ${answer.error?.message ?? response.status}`);
  const text = answer.candidates?.[0]?.content?.parts?.map(part => part.text ?? "").join("").trim();
  if (!text) throw new Error("Gemini gave no answer");
  return schema ? JSON.parse(text) : text;
}

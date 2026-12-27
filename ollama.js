// The local AI. It runs on this computer, in a free program called Ollama. It is private but slow.
// To try another model: run "ollama pull <name>", change MODEL and restart the server.
const MODEL = "qwen3:0.6b";
const OLLAMA = "http://127.0.0.1:11434/api/chat";

export const NAME = "local AI";

let queue = Promise.resolve();

// Sends messages to the model and returns its answer.
// With a "schema" (a JSON Schema) the answer is an object that follows it, otherwise it is text.
export function ask(messages, schema) {
  // One question at a time, because a laptop can't think about two things at once.
  const answer = queue.then(() => send(messages, schema));
  queue = answer.catch(() => {});
  return answer;
}

async function send(messages, schema) {
  let response;
  try {
    response = await fetch(OLLAMA, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: MODEL, messages, format: schema, stream: false, think: false,
        options: { num_ctx: 2048, num_predict: 60, temperature: 0.8 },
      }),
      signal: AbortSignal.timeout(60000),
    });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? "the AI took too long" : "Ollama is not running, see README.md");
  }
  const { message, error } = await response.json();
  if (error) throw new Error(error);
  return schema ? JSON.parse(message.content) : message.content.trim();
}

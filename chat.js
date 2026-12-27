// Asks an online AI in the way that most services understand (it was made by OpenAI). See services.js for which ones.
const HOUR = 60 * 60 * 1000;

export const chatWith = ({ name, key, url }, options) => async (messages, schema) => {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env[key]}` },
      body: JSON.stringify({
        ...options, messages,
        ...(schema && { response_format: { type: "json_schema", json_schema: { name: "answer", strict: true, schema: strict(schema) } } }),
      }),
      signal: AbortSignal.timeout(20000),
    });
  } catch (error) {
    throw new Error(error.name === "TimeoutError" ? `${name} took too long` : `can't reach ${name}, is the internet working?`);
  }
  const answer = await response.json().catch(() => ({}));
  const status = answer.error?.code === 429 ? 429 : response.status; // OpenRouter can put it in the answer
  if (status === 429) {
    const message = String(answer.error?.message);
    const wait = Number(response.headers.get("retry-after")) * 1000 || 60 * 1000;
    // Waiting for more than an hour means that a limit for the whole day was reached.
    throw Object.assign(new Error(`${name}'s free limit is used up`), wait > HOUR || /per.day|\bRPD\b|\bTPD\b/i.test(message) ? { wholeDay: true } : { wait });
  }
  if (status === 401 || status === 403) throw Object.assign(new Error(`${name} doesn't accept the key in .env`), { wait: HOUR });
  if (status >= 500) throw Object.assign(new Error(`${name} is too busy right now`), { busy: true });
  if (!response.ok || answer.error) throw new Error(`${name} said: ${String(answer.error?.message ?? response.status).slice(0, 200)}`);
  const text = answer.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`${name} gave no answer`);
  if (!schema) return text;
  const result = JSON.parse(text.replace(/^```\w*\s*|\s*```$/g, ""));
  if (!follows(schema, result)) throw new Error(`${name} answered in the wrong form`); // not every model is good at that
  return result;
};

// These services want every object to be closed, and don't all know about the least and the most a number can be.
function strict({ minimum, maximum, ...schema }) {
  if (schema.type === "array") return { ...schema, items: strict(schema.items) };
  if (schema.type !== "object") return schema;
  return { ...schema, additionalProperties: false, properties: Object.fromEntries(Object.entries(schema.properties).map(([name, value]) => [name, strict(value)])) };
}

// Does an answer have the form that was asked for?
export function follows(schema, value) {
  if (schema.enum) return schema.enum.includes(value);
  if (schema.type === "array") return Array.isArray(value) && value.every(item => follows(schema.items, item));
  if (schema.type === "object") return value !== null && typeof value === "object" && schema.required.every(name => follows(schema.properties[name], value[name]));
  return typeof value === (schema.type === "integer" ? "number" : schema.type);
}

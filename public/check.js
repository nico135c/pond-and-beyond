// Checks a thing.json, so a mistake gives a clear message instead of a broken world. The page and the server use it.

// Returns the thing, or throws an error that says what is wrong.
export function readThing(text) {
  let thing;
  try {
    thing = JSON.parse(text);
  } catch (error) {
    throw new Error(`thing.json isn't valid JSON: ${error.message}`);
  }
  const wrong = problem => { throw new Error(`thing.json: ${problem}`); };
  if (!isObject(thing)) wrong("it has to start with { and end with }");
  if (typeof thing.name !== "string" || !thing.name.trim()) wrong('it needs a "name"');
  for (const key of ["x", "z", "radius"]) if (!Number.isFinite(thing[key])) wrong(`"${key}" has to be a number`);
  if (!isObject(thing.uses) || !Object.keys(thing.uses).length) wrong('"uses" needs at least one thing the duck can do');
  for (const [name, use] of Object.entries(thing.uses)) {
    if (!isObject(use) || typeof use.text !== "string" || !use.text) wrong(`"${name}" needs a "text", such as "text": "go to bed"`);
    if (!(use.seconds > 0)) wrong(`"${name}" needs "seconds", and more than 0`);
    if (use.path && !(Array.isArray(use.path) && use.path.length > 1)) wrong(`the "path" of "${name}" needs at least two points`);
    if (!use.create) continue;
    if (typeof use.create.ask !== "string" || !use.create.ask) wrong(`"create" in "${name}" needs an "ask" that tells the duck what to make`);
    if (!isObject(use.create.example)) wrong(`"create" in "${name}" needs an "example" between { and }`);
    try {
      shapeOf(use.create.example);
    } catch (error) {
      wrong(`the "example" of "${name}" ${error.message}`);
    }
  }
  return thing;
}

const isObject = value => typeof value === "object" && value !== null && !Array.isArray(value);

// Turns an example into the rules for an AI's answer (a JSON Schema): the same names, with the same kinds of values.
export function shapeOf(example) {
  if (Array.isArray(example)) {
    if (!example.length) throw new Error("has an empty list. Put one item in it, so the duck knows what goes there");
    return { type: "array", items: shapeOf(example[0]) };
  }
  if (isObject(example)) {
    const properties = Object.fromEntries(Object.entries(example).map(([key, value]) => [key, shapeOf(value)]));
    return { type: "object", properties, required: Object.keys(properties) };
  }
  if (["string", "number", "boolean"].includes(typeof example)) return { type: typeof example };
  throw new Error("can only have texts, numbers, true or false, lists and objects");
}

// Does an AI's answer have the same shape as the example?
export function fits(example, value) {
  if (Array.isArray(example)) return Array.isArray(value) && value.every(item => fits(example[0], item));
  if (isObject(example)) return isObject(value) && Object.keys(example).every(key => fits(example[key], value[key]));
  return typeof value === typeof example && (typeof value !== "number" || Number.isFinite(value));
}

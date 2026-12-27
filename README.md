# Pond & Beyond

A little duck lives by a pond in a tiny 3D world, and an AI decides what the duck does. When the duck wants something new, it asks for it. You build it, and the duck can use it.

The world is a small round planet at sunset, drawn in big pixels with few colours and dark outlines, like an old console game with a modern finish.

## Goals

- **The duck leads.** What gets added comes from what the duck asks for, not from a fixed plan. The world started as one duck and one pond, and grows out of the duck's own wishes.
- **Every duck is its own duck.** It picks its name, colours and gender, develops its own personality, and makes its own choices.
- **You build, the duck uses.** The AI never changes the code. It asks for things, and decides what each one does for the duck and what it costs.
- **Every world is different.** The things you build stay on your own computer. Everyone who runs the app starts with only a bed and some food, and gets a duck and a world of their own.
- **Free and simple.** It costs nothing to run, and the code stays small enough to read and learn from.

## What the duck can do

- **Choose who to be:** a new duck hatches from an egg and picks a name, colours and a gender: girl, boy, neither, or a word of its own. The page then uses the matching pronouns. Personality traits come from what the duck does and what you say.
- **Look after its needs:** sleep, food and fun go down slowly. Sleeping, eating, swimming, walking and playing fill them again.
- **Chat:** talk to the duck, or ask for something it can do, such as "Go to bed!"
- **Ask for things:** requests show up on the page. Every world starts with a bed and a bowl of seeds, and the rest is up to the duck and you.

## Install

You need an internet connection, because Three.js loads from a CDN.

1. Install [Node](https://nodejs.org) 20.12 or newer. Check it with `node --version`.
2. Get the code and start it:

   ```bash
   git clone https://github.com/nico135c/pond-and-beyond.git
   cd pond-and-beyond
   npm start
   ```

3. Open http://localhost:3000.

There are no packages to install. Stop the server with Ctrl+C, and run the tests with `npm test`. To give the duck a mind of its own, continue with the next part.

## Give the duck an AI

Without an AI the duck lives on instinct: simple sums that pick what it needs most. It can't chat, ask for things or choose a gender then.

**Gemini (fast, online, free up to a daily limit)**

1. Get a free key at https://aistudio.google.com/apikey.
2. Run `cp .env.example .env` and put the key after `GEMINI_API_KEY=` in `.env`. The dot in the name matters.
3. Restart the server.

Never share the key or put it in the code. Git ignores `.env`, so it stays on your computer. To save the free limit, Gemini makes at most one choice a minute, and instinct makes the others. When a limit is hit, the page says which one, and the game leaves Gemini alone until it may ask again.

**Local AI (slow, private, no limit)**

This is optional. The duck uses it when there is no key in `.env`, and to answer your chats when Gemini can't. Install [Ollama](https://ollama.com/download) and run `ollama pull qwen3:0.6b`.

## Build something for the duck

The duck asks for something about every 10 minutes, while fewer than three requests are open. "Ask for something now" in the Debug menu skips the wait.

1. Press "Start building". This makes a folder, such as `public/things/beach-ball`, with a plain box in it. The request is then done.
2. Shape it in `model.js`. The bed and food are good examples. In `thing.json` you can move it or change what the duck does with it.
3. Reload the page. The AI decides what it helps and what it costs, and saves that as `effects` in `thing.json`.

You can also make a folder yourself, for things the duck didn't ask for. Delete `effects` to let the AI decide again.

### What goes in thing.json

```json
{
  "name": "Bed",
  "x": -5,
  "z": -2,
  "radius": 1.1,
  "height": 0.22,
  "uses": {
    "sleep": {
      "text": "go to bed",
      "pose": "sleep",
      "seconds": 15,
      "effects": { "sleep": 70, "food": -10 }
    }
  }
}
```

- `x` and `z` say where it is. The middle of the world is at 0, 0, and things placed in the pond float.
- `radius` is how much room it takes up. The duck walks around it, unless it has a `height`. Then the duck climbs on it.
- `uses` are the things the duck can do with it. `text` finishes the sentence "Daisy decided to …", and `seconds` is how long it takes.
- `effects` change the duck's needs, where 100 is great and 0 is terrible. A negative number is a cost.
- `pose` can be `sleep`, `eat` or left out.
- `path` makes the duck follow a route, such as down a slide: `"path": [{ "at": 0, "x": 0, "y": 1, "z": 0 }, { "at": 2, "x": 2, "y": 0, "z": 0 }]`. Each point says where the duck is `at` that many seconds: `x` and `z` from the middle of the thing, and `y` above the ground there. The duck never goes below the ground or the water.

`model.js` has a `makeModel()` function that returns what it looks like. Build it with `part()` from `shapes.js`, and it gets the colours, shading and outlines of the world by itself.

## Start over

The duck's name, colours, gender, traits, chat and requests are saved in `save.json`, which git ignores. The needs start fresh when you reload. "Reset everything and start over" in the Debug menu permanently deletes the duck and everything you added to `public/things`, including your code for it. A new duck then hatches in a world with only the bed and food. Git doesn't have a copy of your things, so first copy the folders you want to keep to another place.

## Where everything is

| File | What it does |
| --- | --- |
| `server.js` | Serves the page and answers its questions |
| `brain.js` | What the AI is asked, and what happens with its answers |
| `ai.js` | Picks between `gemini.js` and `ollama.js`, and saves the free limit |
| `memory.js` | Loads and saves the duck |
| `things.js` | Finds things, and makes starter files for new ones |
| `public/pip.js` | The duck's needs, actions and instinct |
| `public/think.js` | Connects the page to the duck's mind on the server |
| `public/main.js` | Draws the world and moves the duck around |
| `public/look.js` | The look of the world: colours, big pixels, outlines and the curve of the planet |
| `public/terrain.js`, `duck.js`, `splash.js`, `shapes.js` | The models |
| `public/style.css` | The look of the panels |
| `public/things/` | One folder for each thing. Git only has `bed` and `food` |

## Good to know

- The server only listens on your own computer.
- Google's terms say apps offered to users in the EEA (the EU, Norway, Iceland and Liechtenstein) must use the paid Gemini service. Keep that in mind before you put this online for others.

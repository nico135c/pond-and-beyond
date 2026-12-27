# Pond & Beyond

A little duck lives by a pond in a tiny 3D world, and an AI decides what the duck does. When the duck wants something new, it asks for it. You build it, and the duck can use it.

The world is a small round planet, drawn in big pixels with few colours and dark outlines, like an old console game with a modern finish. Its sun and moon follow the real time of day.

## Goals

- **The duck leads.** What gets added comes from what the duck asks for, not from a fixed plan. The world started as one duck and one pond, and grows out of the duck's own wishes.
- **Every duck is its own duck.** It picks its name, colours and gender, develops its own personality, and makes its own choices.
- **You build, the duck uses.** The AI never changes the code. It asks for things, decides what they do for it, and can create something of its own with them.
- **Every world is different.** The things you build stay on your own computer. Everyone who runs the app starts with only a bed and some food, and gets a duck and a world of their own.
- **Free and simple.** It costs nothing to run, and the code stays small enough to read and learn from.

## What the duck can do

- **Choose who to be:** a new duck hatches from an egg and picks a name, colours and a gender: girl, boy, neither, or a word of its own. The page then uses the matching pronouns. Personality traits come from what the duck does and what you say.
- **Sense and plan:** the duck knows where it is, what is around it and how far away that is. Its AI makes plans with several steps from that, such as running to a tree, looking at it and going for a swim.
- **Look after its needs:** food and fun last about an hour, and sleep has to last the whole day. The AI decides what to do about that. Only when the duck is really hungry or tired, simple rules step in. It then eats or sleeps first, and goes on with its plan after that.
- **Have a mood:** this is the bar to keep an eye on. It moves slowly, over hours and days, and the page says what pulls it up and down: how its needs usually are, what it thinks of its things, being woken up at night, and whether you come to talk.
- **Have opinions:** the duck decides what it thinks of each thing it uses, and can change its mind. Seeds can get boring, and something it asked for can turn out to be a letdown. What it likes helps more, and what it doesn't like helps less.
- **Get attached to you, or not:** every duck has its own level, from independent to very attached. A very attached duck wants to talk about once a day, and says so when it missed you. An independent one is fine for days. Being away never makes a duck miserable, and talking to it makes up for most of it.
- **Sleep at night:** 8 to 10 hours, a bit different every night. Talk to a sleeping duck to wake it up. If you often do that, its bedtime moves up to an hour a day towards a time that suits you both, and it moves back when you stop.
- **Chat:** talk to the duck, or ask for something it can do, such as "Run 10 laps around the pond" or "Walk around the whole world". It says so when it can't do something.
- **Remember:** the duck remembers what you tell it, what you build, and what it did each day, and uses that in chats and requests. The Memories list on the page shows it all, and you can make the duck forget something.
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

**Online AIs (fast, free up to a daily limit)**

One key is enough. With more keys, the next service takes over when the first one has no free requests left or has a problem. The duck stays the same duck, because its memories, mood and personality are saved in the game, but it may talk a bit differently.

| Service | Free requests a day | Get a key | Name in `.env` |
| --- | --- | --- | --- |
| Gemini | about 500 | https://aistudio.google.com/apikey | `GEMINI_API_KEY` |
| Groq | 100 for each of 3 models | https://console.groq.com/keys | `GROQ_API_KEY` |
| OpenRouter | 50, from a random free model | https://openrouter.ai/keys | `OPENROUTER_API_KEY` |

1. Run `cp .env.example .env`. The dot in the name matters.
2. Put your keys after the `=` signs in `.env`.
3. Restart the server.

The duck prefers them in this order. To change it, add a line such as `AI_ORDER=groq, gemini` to `.env`. It then only uses the ones you name. The limits and models are in `services.js`, where you can also add another service.

Never share your keys or put them in the code. Git ignores `.env`, so they stay on your computer. Free services may use what you write to improve their AI, so don't tell the duck any secrets.

The game counts the requests in `usage.json`:

- 100 are kept for when you talk to the duck, or a fifth if you have fewer than 500 in total. You can change that at the top of `ai.js`.
- The rest are for the duck's own life, spread over the time it is awake, with at most one plan a minute. In between, the duck finishes its plan or looks around.
- When all services run out, the duck lives on instinct and doesn't feel like talking until the first one has free requests again. It says when that is.

The Debug menu shows how many are used.

**Local AI (slow, private, no limit)**

This is optional. The duck uses it when there is no key in `.env`, and to answer your chats when none of the online AIs can. It is too small to make plans, so the duck then does one thing at a time, and it has no opinions. Install [Ollama](https://ollama.com/download) and run `ollama pull qwen3:0.6b`.

## Build something for the duck

The duck asks for something about every 10 minutes, while fewer than three requests are open. "Ask for something now" in the Debug menu skips the wait. You can also make things it didn't ask for.

Press "Start building" on a request, or open the workshop at http://localhost:3000/workshop.html. It has an editor with a 3D preview, and buttons to try what the duck does with your thing. Mistakes show up with the line they are on.

- **With an AI:** press "Copy a prompt for an AI" and paste it into any AI chat. It has the request, your files and everything the AI needs to know. Copy the whole answer, and press "Paste the AI's answer".
- **By hand:** change `model.js` (how it looks and moves) and `thing.json` (what the duck does with it). The bed and food are good examples.
- **Without code:** drop a 3D model (`.glb`) on the page. Pictures and sounds work too, but need a bit of code to show or play them.

Everything is saved in a folder such as `public/things/beach-ball`, so you can also use your own editor. Go back to the pond to see it in the world. The AI then decides what it helps and what it costs, and saves that as `effects` in `thing.json`. Delete `effects` to let it decide again.

Only add code you trust, and read an AI's code before you use it.

### Things the duck creates with

With `create` in `thing.json`, the duck makes something of its own with a thing, such as a picture. Its AI comes up with it, from its mood, personality and memories. One creation takes one request.

```json
"create": {
  "ask": "Make a picture out of 10 to 40 dots. x and y go from 0 to 10, and color is a hex color.",
  "example": { "dots": [{ "x": 5, "y": 8, "color": "#ff8f5e" }] }
}
```

The answer has the same form as the example, and `onUse` in `model.js` gets it as `made`. Creations are saved and listed on the page. The duck can make a better version later, and repeats an old one when it has no requests left. "The duck creates something of its own with it" in the workshop gives you a working example to start from.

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
      "seconds": 40,
      "effects": { "sleep": 8, "food": -2 }
    }
  }
}
```

- `x` and `z` say where it is. The middle of the world is at 0, 0, and things placed in the pond float.
- `radius` is how much room it takes up. The duck walks around it, unless it has a `height`. Then the duck climbs on it.
- `uses` are the things the duck can do with it. `text` finishes the sentence "Daisy decided to …", and `seconds` is how long it takes.
- `effects` change the duck's needs, where 100 is great and 0 is terrible. A negative number is a cost. Sleep lasts a whole day, so change it by 15 at most.
- `pose` can be `sleep`, `eat` or left out. The duck spends the night in the first thing with the pose `sleep`.
- `path` makes the duck follow a route, such as down a slide: `"path": [{ "at": 0, "x": 0, "y": 1, "z": 0 }, { "at": 2, "x": 2, "y": 0, "z": 0 }]`. Each point says where the duck is `at` that many seconds: `x` and `z` from the middle of the thing, and `y` above the ground there. The duck never goes below the ground or the water.

- `create` lets the duck make something with it, see above.

### What goes in model.js

- `makeModel({ load, picture })` returns what it looks like. Build it with `part()` from `shapes.js`, and it gets the shading and outlines of the world by itself. `loft()` makes smooth shapes such as feathers and leaves. `await load("robot.glb", 2)` gives an uploaded model that is 2 wide, and `picture("photo.png", 1, 1)` a flat picture.
- `onUse({ model, made, title, tone, sound, show })` is optional and runs once when the duck starts. `tone("C4", 0, 0.5)` plays a note right away for half a second, `sound("boing.mp3")` plays an uploaded sound, and `show("Hi")` shows a text. It can return how many seconds it takes.
- `onFrame({ model, made, time })` is optional and runs for every frame while the duck uses it, so things can move.

A browser only plays sound after you click somewhere on the page, and the page says so when there is something to hear. You can turn it off in the Debug menu.

## Start over

Everything about the duck is saved in `save.json`, which git ignores: who it is, its needs, mood, opinions, traits, memories, chat and requests. While the page is closed the duck only looks after itself: it sleeps at night, eats and plays, but nothing new happens. It can only start to miss you. "Reset everything and start over" in the Debug menu permanently deletes the duck and everything you added to `public/things`, including your code for it. A new duck then hatches in a world with only the bed and food. Git doesn't have a copy of your things, so first copy the folders you want to keep to another place.

## Where everything is

| File | What it does |
| --- | --- |
| `server.js` | Serves the page and answers its questions |
| `brain.js` | What the AI is asked, and what happens with its answers |
| `services.js` | The online AIs, with their models and limits |
| `ai.js` | Picks which AI answers, and spreads the free requests over the day |
| `gemini.js`, `chat.js`, `ollama.js` | Talk to Gemini, the other online AIs and the local AI |
| `memory.js` | Loads and saves the duck, and keeps its memories |
| `things.js` | Finds things, and makes starter files for new ones |
| `public/pip.js` | The duck's needs, actions and instinct |
| `public/workshop.html`, `workshop.js`, `workshop.css`, `prompt.js` | The workshop, and the text it copies for an AI |
| `public/stage.js` | Loads your things, and runs their code, sounds and movements |
| `public/notes.js` | Turns notes such as C5 into the right pitch |
| `public/check.js` | Finds mistakes in a `thing.json` |
| `public/plan.js` | The duck's senses, and the steps of its plans |
| `public/mood.js` | What makes the duck happy or sad, and how much it needs you |
| `public/sleep.js` | When the duck sleeps, and how its bedtime moves |
| `public/think.js` | Connects the page to the duck's mind on the server |
| `public/main.js` | Draws the world and moves the duck around |
| `public/look.js` | The look of the world: colours, sky, big pixels, outlines and the curve of the planet |
| `public/duck.js`, `plants.js`, `splash.js` | The models: the duck, everything that grows, and the splash |
| `public/terrain.js` | The ground and the pond, and where everything grows |
| `public/shapes.js` | Helpers for building models |
| `public/style.css` | The look of the panels |
| `public/things/` | One folder for each thing. Git only has `bed` and `food` |

## Good to know

- The server only listens on your own computer, and refuses other websites, because the workshop can save files. It can only save inside `public/things`.
- Google's terms say apps offered to users in the EEA (the EU, Norway, Iceland and Liechtenstein) must use the paid Gemini service. Keep that in mind before you put this online for others.

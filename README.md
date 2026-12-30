# Moment World

**Describe a moment, and step inside it.** Type or say something you remember or wish for, and it becomes a small 3D world made of basic shapes, with its own light, music and people.

**[Try it in your browser](https://moment-world.vercel.app)**, with no sign-in. The free AI models can take a few minutes, and all visitors share a daily limit.

![A grandfather and a child on a wooden dock at sunrise, with fishing rods, a lantern and a red boat](docs/dock.jpg)

| | |
|---|---|
| ![Three friends around a campfire in front of an orange tent](docs/campfire.jpg) | ![Four friends on a couch playing a video game, with pizza on the table](docs/game-night.jpg) |
| ![A brother and sister watching fireworks over a lake](docs/fireworks.jpg) | ![Friends dancing around a bonfire on the beach at night](docs/bonfire.jpg) |

Nothing here is a downloaded model or a generated image. An AI writes down what is in the moment, and the app builds it live in the browser from spheres, boxes, cylinders and a few other simple shapes.

- **Watch it come together.** Parts appear while the AI is still writing.
- **Look around.** Play the story, or move the camera yourself. Change the time of day, the weather or the music.
- **Ask for changes in plain words:** "make it snow", "put my sister next to me".
- **Keep it.** Save a world as one web page that opens anywhere, with no server and no internet.

## Two ways to run it

| | Your own copy | A website |
|---|---|---|
| Start | `npm start` | `npm run site` |
| AI | Claude, through your Claude Code sign-in | Free models from OpenRouter, with your key |
| Who can use it | Only you, on your computer | Anyone, without signing in |
| Moments are kept | In the `moments/` folder | In each visitor's browser |

To host a website of your own, see [web/README.md](web/README.md).

## Get started

You need [Node.js](https://nodejs.org) 22 or newer and a browser with 3D graphics turned on.

```bash
git clone https://github.com/jogeshwaranish/moment-world.git
cd moment-world
npm install
```

**To look around without any AI or account,** run the website with a stand-in for the AI, then open http://localhost:4748 and step into one of the examples:

```bash
npm run site -- --pretend
```

**To make your own worlds,** install [Claude Code](https://claude.com/claude-code), run `claude` once and sign in. Then:

```bash
npm start       # opens http://localhost:4747
```

This counts toward your Claude plan's usage.

<details>
<summary><b>Speaking instead of typing</b> (your own copy)</summary>

Speech is turned into text on your computer, in English. It needs [ffmpeg](https://ffmpeg.org) and [uv](https://docs.astral.sh/uv/), and the speech model has to be downloaded once:

```bash
uv run --no-project --with faster-whisper python -c "from faster_whisper import WhisperModel; WhisperModel('small.en')"
```

The website version needs none of this. It downloads its own speech model in the browser the first time someone speaks.

</details>

It was built and tested on Linux. On other systems the browser may not open by itself, so open the address yourself.

## How it works

Language models are good at knowing what belongs in a moment, and bad at working out coordinates. So the AI never places anything by number. It says *where* in words, and the app does the measuring.

```mermaid
flowchart LR
    A["Your words"] --> B["AI writes what is there,<br/>and where, in words"]
    B --> C["The app finds<br/>the exact spots"]
    C --> D["The app measures<br/>the result"]
    D --> E["Your world"]
    D -. "only what it can't fix" .-> B
```

1. **The AI writes a "moment file".** It is data, not code: people, things, light, sound and camera. Each person or thing has a place such as "on the couch" or "in front of the TV".

   ```json
   { "name": "me", "kind": "person", "pose": "sit", "where": "on the tailgate, next to my sister", "lookAt": "the fireworks" }
   ```

2. **The app finds the exact spots.** It knows the real size of every thing, so people sit on seats, cups stand on tables, screens face whoever watches them, and the camera goes where faces can be seen.
3. **The app measures the result.** Does anyone sit on nothing? Does anything float, or stand inside something else? It fixes what it can, and sends the AI only what it can't.
4. **On your own copy, Claude also looks at pictures** of the new world and corrects what it couldn't see while writing. You can turn this off in Settings.

Steps 2 and 3 take a fraction of a second and use no AI.

The place and the culture of a world come only from the words, never from a person's skin tone. The AI's full instructions are in [brain/guide.md](brain/guide.md).

## Find your way around

| Folder | What is in it |
|---|---|
| [`brain/`](brain/README.md) | Turns words into a laid-out world: asking the AI, finding places, measuring, camera |
| `src/` | Draws it with [three.js](https://threejs.org): people, animals, more than 120 ready-made things, landscapes, sky, and music composed live |
| `app/` | The screens, shared by both versions |
| `server/` | The small server for your own copy |
| [`web/`](web/README.md), `api/` | The website version |
| `tools/` | Tests, and tools that take pictures and measure sound |

**To teach it something new,** such as a thing, an animal or a kind of place, see [brain/README.md](brain/README.md#teach-it-something-new).

## Test it

```bash
npm test                                # lays out every test world and measures it
npm test -- web/examples/dock.json      # measures one world
```

This takes seconds and needs no browser and no AI. These tools help with the rest. They need Google Chrome, and some need ffmpeg:

```bash
node tools/look.mjs web/examples/dock.json shots/dock.png "t=3" "time=night" "story=9"   # pictures of a finished world
node tools/listen.mjs calm awe                                                           # renders music and measures loudness
node tools/try.mjs demo "open:0" "wait:3" "shot"                                         # uses the running app like a person
```

To test without touching your own moments, run a second copy: `MOMENTS_DIR=/some/folder PORT=4750 node server/app.mjs`. `MOMENT_MODEL` picks a different Claude model.

## Your privacy

On your own copy:

- **Sent to Claude:** the words you type or say, your chosen skin tone, and pictures of the generated world when Claude checks its work.
- **Never sent:** voice recordings. They stay in the moment's folder.
- Only your computer can open the app, and other websites can't read from it.
- `moments/` is kept out of git. Each moment is a folder with the world, a picture, your settings, the recording if you spoke, and a history for undo. Deleted ones go to `moments/.deleted`.

What the website version sends and keeps is in [web/README.md](web/README.md#privacy).

## Known gaps

- Someone who stands on a stool is made to sit on it.
- Someone standing in the back of a truck may be seen from behind.
- A cat "under the bed" ends up next to it, and someone lying on the floor can be cut off in the picture.
- A bowl always gets food from a short list, so a bowl of dough shows chips.
- The sea may not show through a window.

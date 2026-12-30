# Moment World (working title)

Describe a moment or a thought, and step into it as a small 3D world built from basic shapes.

## Start it

    npm install     # only the first time
    npm start       # opens http://localhost:4747

Type a moment, or press **Say it** and talk. Claude writes the world and you watch it come together piece by piece. Then step inside, look around, and ask for changes in plain words.

It uses the Claude Code sign-in on this computer, so it counts toward that plan's usage. If it says you need to sign in, run `claude` and type `/login`.

## What leaves this computer

- **Sent to Claude:** the words you typed or said, your chosen skin tone, and pictures of the generated world when Claude checks its work (you can turn that check off in Settings).
- **Never sent:** voice recordings. They are turned into text here, with Whisper.
- Only this computer can open the app, and other websites can't read from it.

## Your moments

Each one is a folder in `moments/`: `moment.json` (the world), `picture.jpg`, `settings.json`, `voice.webm` if you spoke, and `history/` for undo. Deleted moments go to `moments/.deleted`. `moments/me.json` is how you look in every moment.

**Save as one file** in Settings makes a single web page with no server or internet needed, good for a phone.

## How it works

1. **The AI says what is there, and where in words.** `brain/guide.md` teaches it the "moment file": people, things, light, sound and camera, each with a place such as "on the couch" or "in front of the TV". It is data, not code. The place and the culture come only from the person's words, never from their skin tone. `brain/example.json` is the worked example inside the guide.
2. **The app finds the exact spots.** It knows the real size of each thing, so people sit on seats, cups stand on tables, screens face whoever watches them, and the camera goes where the faces can be seen.
3. **The app measures the result.** Does anyone sit on nothing? Does anything float, stick through a wall, or stand inside something else? It fixes what it can. Only what it can't fix goes back to the AI, once, with the measurements.
4. **On your own copy, Claude also looks at pictures** of the world and corrects what it couldn't see while writing.

Steps 2 and 3 take a fraction of a second and use no AI requests.

### Where things are

`brain/` turns words into a world:

- `director.js`: asks the AI, passes parts along as they arrive, and sends mistakes back
- `prompts.js`: every other word the AI is sent
- `tidy.js`: small slips, such as "couch" for "sofa" or "dark blue" for a color
- `where.js`: reads the words about places
- `sense.js`, `lay.js`, `place.js`, `scenery.js`: find a spot for everything
- `shift.js`: moves what doesn't fit to the nearest spot where it does
- `measure.js`, `judge.js`: measure the world and say what doesn't make sense
- `film.js`: finds where the camera should be
- `check.js`: makes sure every part can really be built

`src/` draws it:

- `world.js`: camera, light and story
- `sky.js`: time of day and weather
- `landscape.js`: places
- `person.js`, `dog.js`, `cat.js`: who is there
- `things.js`: more than 120 ready-made things, from sofas to snowmen
- `shapes.js`: the basic shapes
- `sound.js`: music and nature, composed live

`app/` is the screens, and `server/` is the small server for your own copy.

### Teach it something new

- **A thing:** add it to `THINGS` in `src/things.js`, with its seats or its flat top if it has them. Then name it in `brain/guide.md`.
- **Anything else,** such as an animal or a kind of place: add it to `src/kinds.js` and describe it in `brain/guide.md`.

Then run `npm test`.

### Known gaps

- Someone who stands on a stool is made to sit on it.
- There is no pickup truck. It becomes a closed car, and people meant to be in the back end up beside it.
- Fireworks "in the sky" land on the ground.
- A cat "under the bed" ends up next to it, and someone lying on the floor can be cut off in the picture.
- A bowl always gets food from a short list, so a bowl of dough shows chips.
- The sea may not show through a window.

## Checking changes

    npm test                                 # lays out 14 test worlds and measures them, in seconds, without an AI
    npm test -- web/examples/dock.json       # measures one world
    node tools/look.mjs web/examples/dock.json shots/a.png "t=3" "time=night" "story=9"    # pictures of a finished world
    node tools/listen.mjs calm awe           # renders music to shots/music and measures loudness
    node tools/try.mjs a "open:0" "wait:3" "shot"     # uses the running app like a person would

The test worlds are in `tools/worlds/`. They say where things go in words only, so `look.mjs` can't draw them.

`MOMENTS_DIR=/some/folder PORT=4750 node server/app.mjs` runs a second copy with its own moments, for testing. `MOMENT_MODEL` picks a different Claude model.

## The website version

The same app for the internet, using free AI models from OpenRouter instead of Claude. Your OpenRouter key does the asking, so visitors don't sign in to anything. Your own copy (`npm start`) is not affected.

### Try it on this computer

1. Make a key at https://openrouter.ai/settings/keys, just for this site. Give it a small credit limit, such as $1. The site only uses free models, so the limit only matters if the key ever leaks.
2. `npm run key` asks for it and saves it in `.env.site`, a file that is never published.
3. `npm run site`, then open http://localhost:4748.

`npm run site -- --pretend` uses a stand-in for OpenRouter, so it needs no key.

### Publish it

    npx vercel link
    npx vercel env add OPENROUTER_API_KEY --environment production,preview    # paste the key when it asks
    npx vercel           # a preview
    npx vercel --prod    # the public site

`moments/`, moments saved as one file and `.env.site` are never sent to Vercel (`.vercelignore`) and are kept out of git (`.gitignore`).

### The daily limit

OpenRouter allows 50 free requests a day for the whole account, or 1,000 once the account has ever bought $10 of credits, and 20 a minute. All visitors share that. A world usually takes one request, and so does each change. If something can't be fixed without the AI, it can take up to three more.

- Each visitor can make 10 requests a day, or 40 when your account has the higher limit. Set `REQUESTS_PER_VISITOR` in Vercel to change it.
- When the day is used up, the site says when it opens again. The example worlds always work.
- For extra protection, add a rate limit rule for `/api/ai` under Firewall in the Vercel dashboard. The free plan includes one.

### How it works

- `api/ai.js` is the only server code. It holds the key, writes the AI's instructions itself so it can't be used for other things, counts each visitor's share, and keeps nothing people write.
- `web/openrouter.js` reads the current list of free models and tries up to five in order. `GOOD` sets which come first. Models that are down, slow, recently failed, or can't be told to think less go last.
- A model gets 30 seconds to show a sign of life and 75 to start writing. Everything ends within 285 seconds, because Vercel's free plan stops a request at 300. If time runs out, whatever has arrived becomes the world.
- Models that may store or train on what people write are skipped unless the visitor says yes. The ones that promise not to are often all busy, so visitors may well be asked.
- Laying out and measuring happen in the visitor's browser. Worlds saved before the app could measure are put in order the first time they are opened, and **Undo last change** in Settings brings the old one back.
- `web/ask.js` talks to `api/ai.js`. Moments, pictures and recordings are saved only in the visitor's browser (`web/store.js`). Speech is turned into text on their device (`web/listen.js`, English only, a 77 MB download the first time).
- `web/examples/` holds the three worlds anyone can step into.
- If something is wrong with the key or the account, the reason is in the site's logs in Vercel.

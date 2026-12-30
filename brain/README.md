# The brain: from words to a world

This folder turns a description into a world where everything has an exact place. It never draws anything, so it runs in Node and in the browser alike.

The idea behind it: **the AI says where things go in words, and the app does the measuring.** Models often get coordinates wrong, but "on the couch, next to Sam" right.

## What happens, in order

| Step | File | What it does |
|---|---|---|
| Ask | `director.js`, `prompts.js`, `guide.md`, `example.json` | Asks the AI, passes parts along as they arrive, and sends back what is wrong |
| Tidy | `tidy.js` | Puts right small slips, such as "couch" for "sofa" or "dark blue" for a color |
| Read | `where.js`, `sense.js` | Reads the words about places and finds which part each name means |
| Lay out | `lay.js`, `place.js`, `scenery.js` | Finds the best spot for everything, in the order things depend on each other: the couch for the TV, then people for the couch |
| Move | `shift.js` | Moves what doesn't fit to the nearest spot where it does |
| Film | `film.js` | Tries hundreds of camera spots and keeps the one from which the most can really be seen |
| Judge | `measure.js`, `judge.js` | Measures the world and says what doesn't make sense |
| Check | `check.js` | Makes sure every part can really be built, and keeps what works if some can't |

`rules.js` holds what both versions of the app share, and `single.js` packs one world into one web page.

`arrange()` in `sense.js` runs everything from Tidy to Judge. Laying out a finished world again must give the same world, and `npm test` checks that.

## The moment file

A world is one JSON object. `guide.md` describes all of it, and `example.json` is a full example. The heart of it is `parts`:

```json
{
  "title": "Fireworks from the tailgate",
  "light": { "time": "night" },
  "parts": [
    { "name": "the lake", "kind": "water", "where": "ahead" },
    { "name": "the fireworks", "kind": "fireworks", "where": "in the sky over the lake" },
    { "name": "the truck", "kind": "pickup", "where": "on the grass, by the lake" },
    { "name": "me", "kind": "person", "pose": "sit", "where": "on the tailgate", "lookAt": "the fireworks" },
    { "name": "the cooler", "kind": "cooler", "where": "in the back of the truck" }
  ]
}
```

Each part is a person, an animal, a place, a ready-made thing, or something the AI builds itself from basic shapes. Laying out adds the numbers: `at` in metres and `turn` in degrees. Y is up, things face +x, and "ahead" is −z.

## Teach it something new

**A thing,** such as a lawnmower:

1. Add it to `THINGS` in `src/things.js`. Build it from basic shapes, standing on y = 0 and facing +x, at its real size.
2. Say what it can do: `seats` for where people sit or lie, `top` for a flat area that holds other things. With `deck`, its `top` carries people as well, like the back of a truck. If people carry it, say how they hold it in `GRIPS` in `src/hands.js`; without that it lies on an open palm.
3. Add other words for it to `SAME` in the same file.
4. Name it in `guide.md`, so the AI knows it exists.

**An animal or a kind of place:** add it to `src/kinds.js` and describe it in `guide.md`. Scenery that belongs far away also goes in `SCENERY` in `place.js`, and `scenery.js` decides where it goes.

**Then add a test world** to `tools/worlds/` and run `npm test`. A test world says where things go in words only, and can list what must come of them:

```json
"expect": [
  { "part": "the truck", "kind": "pickup" },
  { "part": "me", "on": "the truck", "above": 0.3 },
  { "part": "the fireworks", "shown": true }
]
```

`kind` is what the part must become, `on` is what it must be on, and `above` and `below` are heights in metres. `shown` means the opening picture must show it. A world with `expect` is laid out as on the website, where shapes the AI built clumsily are swapped for ready-made things.

`tools/look.mjs` draws only finished worlds, such as the ones in `web/examples/`, not test worlds.

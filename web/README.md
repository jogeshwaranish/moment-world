# The website version

The same app for the internet, using free AI models from [OpenRouter](https://openrouter.ai) instead of Claude. Your OpenRouter key does the asking, so visitors don't sign in to anything. Your own copy (`npm start`) is not affected.

## Try it on your computer

1. Make a key at https://openrouter.ai/settings/keys, just for this site. Give it a small credit limit, such as $1. The site only uses free models, so the limit only matters if the key ever leaks.
2. `npm run key` asks for it and saves it in `.env.site`, a file that is kept out of git and never published. (On Windows, write `OPENROUTER_API_KEY=your-key` in that file yourself.)
3. `npm run site`, then open http://localhost:4748.

`npm run site -- --pretend` uses a stand-in for OpenRouter, so it needs no key.

## Publish it

It is set up for [Vercel](https://vercel.com), and stays within the time limits of its free plan:

```bash
npx vercel link
npx vercel env add OPENROUTER_API_KEY --environment production,preview    # paste the key when it asks
npx vercel --prod    # the public site
npx vercel           # a preview, to try changes first (the very first one goes public straight away)
```

`moments/`, moments saved as one file and `.env.site` are never sent to Vercel (`.vercelignore`).

## The daily limit

OpenRouter allows 50 free requests a day for the whole account, or 1,000 once the account has ever bought $10 of credits, and 20 a minute. All visitors share that. A world usually takes one request, and so does each change. If something can't be fixed without the AI, it can take up to three more.

- Each visitor can make 10 requests a day, or 40 when your account has the higher limit. Set `REQUESTS_PER_VISITOR` in Vercel to change it.
- When the day is used up, the site says when it opens again. The example worlds always work.
- For extra protection, add a rate limit rule for `/api/ai` under Firewall in the Vercel dashboard.

## Privacy

- What visitors write goes to your site's server, which passes it to OpenRouter and the model that answers. The server keeps none of it.
- Models that may store or train on what people write are skipped unless the visitor says yes. The ones that promise not to are often all busy, so visitors may well be asked.
- Moments, pictures and recordings are saved only in the visitor's browser.
- Speech is turned into text on the visitor's device, in English only. The first time, that takes a 77 MB download from Hugging Face.

## How it works

| File | What it does |
|---|---|
| `api/ai.js` | The only server code. It holds the key, writes the AI's instructions itself so it can't be used for other things, and counts each visitor's share |
| `openrouter.js` | Reads the current list of free models and tries up to five in order. `GOOD` sets which come first. Models that are down, slow or recently failed go last |
| `ask.js` | Talks to `api/ai.js` from the browser |
| `backend.js`, `store.js` | Do in the browser what `server/` does on your own copy, and save moments there |
| `listen.js` | Turns speech into text |
| `build.mjs`, `preview.mjs` | Build the site into `dist/`, and run it on your computer |
| `examples/` | The three worlds anyone can step into |

- A model gets 30 seconds to show a sign of life and 75 to start writing. Everything ends within 285 seconds, because Vercel stops a request at 300. If time runs out, whatever has arrived becomes the world.
- Laying out and measuring happen in the visitor's browser.
- If something is wrong with the key or the account, the reason is in the site's logs in Vercel.

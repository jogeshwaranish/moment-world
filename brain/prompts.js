// Every word the AI is sent, for both the app on your computer and the website.
const EDITS = `

# Changing a moment

Sometimes you are given a finished moment file and asked to change it. Then don't send the whole file. Answer with one JSON object holding only the changes:
{"note": "one short friendly sentence saying what you changed", "set": {"title": ..., "light": {...}, "camera": {...}}, "remove": ["part name"], "replace": [{whole new part with the same name}], "add": [{new part}]}
Leave out keys you don't need. "set" replaces whole top-level keys (title, feeling, invented, light, weather, music, sounds, camera, shots). "replace" swaps one top-level part for another of the same name, so give it in full. Change what was asked and whatever must follow from it, and keep the rest as it is. To move something, change its "where": everything around it is measured and laid out again.
Some files have numbers in them ("at", "turn", a camera with a position) instead of "where". Those spots were set by hand, so leave them, unless that is what has to change. New parts get a "where".`;

export const instructions = (guide, example) => guide.replace('%EXAMPLE%', example.trim()) + EDITS;

// `me` holds what the person picked themselves. The AI works out the rest.
const aboutMe = (me) => (me.skin
  ? `The user's own skin tone is ${me.skin}${me.hair && me.hairColor ? ', and the app already knows their hair and look' : ''}. That is only for drawing them, and relatives who would look like them. It says nothing about where the moment happens or what anyone wears, eats or celebrates: that comes from their words.${me.hair && me.hairColor ? '' : ' Give the `isUser` person full `looks`: that skin, and hair that fits their words.'}`
  : "The user hasn't said how they look. If their words give it away, follow them; otherwise choose a look that fits the moment. Give the `isUser` person full `looks`, and put \"how you look\" in `invented`.");

// task: { kind: 'create' | 'change' | 'review', me, said or moment, wish }, and
// { answer, wrong } as well when an answer has to be corrected.
export function words({ kind, me, said, moment, wish, answer, wrong }) {
  const { said: theirs, ...file } = moment ?? { said };
  const parts = [aboutMe(me), `Their moment, in their own words:\n<moment>\n${theirs}\n</moment>`];
  if (kind === 'create') parts.push('Write the moment file.');
  if (kind === 'change') parts.push(`The current moment file:\n${JSON.stringify(file)}`, `What they want changed:\n<wish>\n${wish}\n</wish>`, 'Answer with the changes only.');
  if (kind === 'review') parts.push(`You wrote this moment file:\n${JSON.stringify(file)}`, `The pictures show how it really looks: first the main view from \`camera\`, then the middle of each opening shot, in order. Look at each picture closely. Look for: anything that wouldn't make sense in the real place, people facing the wrong way or hidden, faces too small, cut off or too dark, hands and seats that don't touch what they should, things floating, sunk in or passing through each other, empty or dull views, anything from their words that can't be seen.`, `Answer with the changes that fix the real problems: a better "where", pose, "lookAt", colour or light, or a part that is missing. If it already looks right, answer {"note": "nothing"}.`);
  if (answer) parts.push(`You answered:\n${answer}`, `That has these problems:\n- ${wrong.join('\n- ')}`, 'Send the whole corrected answer again, in the same form.');
  return parts.join('\n\n');
}

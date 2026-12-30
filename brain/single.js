// Packs one moment and the app into one web page.
const inTag = (s) => s.replace(/<\/(script|style)/gi, '<\\/$1').replaceAll('<!--', '<\\!--');
// One moment in one file that opens anywhere, with no server and no internet.
export function single({ html, js, css }, solo) {
  const data = JSON.stringify(solo).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029');
  const name = solo.moment.title.replace(/[<>&]/g, '');
  return html.replace('<title>Moment World</title>', () => `<title>${name}</title>`).replace('<link rel="stylesheet" href="/app.css">', () => `<style>${inTag(css)}</style>`).replace('<script src="/app.js" defer></script>', '').replace('</body>', () => `<script>window.SOLO=${data}</script><script>${inTag(js)}</script></body>`);
}

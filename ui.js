/** The panel: puts the pictures from plugin.js on top of each other, measures them (measure.js) and shows what it found. */
import { judge, needed, plainInk, seen, smallestShade, squares, withInk, withShade } from './measure.js';

const list = document.getElementById('list'), news = document.getElementById('news'), start = document.getElementById('check');
const send = (message) => parent.postMessage(message, '*');
/** Rounded down, so 4.46 is never shown as a pass at 4.5. */
const ratio = (value) => `${(Math.floor(value * 10) / 10).toFixed(1)} to 1`;
const setTheme = (theme) => { document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light'; };
const make = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };

let found = { checked: 0, hard: 0, failed: 0 };
const cards = new Map();

/** Where a picture lies on the page. Blur or a border makes it larger than its shape, evenly on every side. */
function placed({ box, scale }, image) {
  const width = image.width / scale, height = image.height / scale;
  return { x: box.x - (width - box.width) / 2, y: box.y - (height - box.height) / 2, width, height };
}

const open = (bytes) => createImageBitmap(new Blob([bytes], { type: 'image/png' }));

/** The words alone, and everything under them, in the same pixels. */
async function pictures({ letters, layers }) {
  const words = await open(letters.bytes), area = placed(letters, words), { scale } = letters;
  const under = new OffscreenCanvas(words.width, words.height).getContext('2d', { willReadFrequently: true });
  under.fillStyle = '#ffffff';
  under.fillRect(0, 0, words.width, words.height);
  for (const layer of layers) {
    const image = await open(layer.bytes), at = placed(layer, image);
    under.globalCompositeOperation = layer.mode === 'normal' ? 'source-over' : layer.mode;
    under.drawImage(image, (at.x - area.x) * scale, (at.y - area.y) * scale, at.width * scale, at.height * scale);
  }
  const alone = new OffscreenCanvas(words.width, words.height).getContext('2d', { willReadFrequently: true });
  alone.drawImage(words, 0, 0);
  return { words, under: under.canvas, ground: under.getImageData(0, 0, words.width, words.height), letters: alone.getImageData(0, 0, words.width, words.height) };
}

/** The words on their photo, small, with the weak squares marked. */
function preview({ words, under }, weak, side) {
  const canvas = make('canvas', { width: Math.min(600, words.width) }), shrink = canvas.width / words.width;
  canvas.height = Math.max(1, Math.round(words.height * shrink));
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', weak.length ? 'The words on their photo, the weak spots marked in pink' : 'The words on their photo');
  const draw = canvas.getContext('2d');
  draw.scale(shrink, shrink);
  draw.drawImage(under, 0, 0);
  draw.drawImage(words, 0, 0);
  draw.fillStyle = 'rgba(255, 0, 140, 0.42)';
  for (const { x, y } of weak) draw.fillRect(x, y, side, side);
  return canvas;
}

async function show(message) {
  const need = needed(message.size, message.weight), images = await pictures(message);
  const side = Math.max(4, Math.round((message.size / 3) * message.letters.scale));
  const cells = squares(images.ground, images.letters, side);
  if (!cells.length) return;
  const verdict = judge(cells, need);
  found.checked += 1;
  if (!verdict.passes) found.hard += 1;

  const name = make('button', { type: 'button', className: 'name', title: 'Select it in Penpot', onclick: () => send({ type: 'show', id: message.id }) }, message.words);
  const line = make('p', { className: 'line' }, verdict.passes
    ? `Weakest spot ${ratio(verdict.worst)}. It needs ${need} to 1.`
    : `Weakest spot ${ratio(verdict.worst)}. It needs ${need} to 1, and ${Math.max(1, Math.round(verdict.share * 100))}% of the letters fall short.`);
  const card = make('li', { className: verdict.passes ? 'card good' : 'card bad' },
    preview(images, cells.filter((cell) => seen(cell) < need), side), make('h2', {}, name),
    make('p', { className: 'verdict' }, verdict.passes ? 'Easy to read' : 'Hard to read'), line);
  list.append(card);
  if (verdict.passes) return;

  const keys = make('div', { className: 'keys' });
  const key = (label, message_, after) => keys.append(make('button', { type: 'button', className: 'key', onclick: () => { cards.set(message.id, { card, keys, after }); send(message_); } }, label));
  const shade = smallestShade(cells, need), ink = plainInk(cells, need);
  if (shade) {
    key(`Add a soft ${shade.color === '#000000' ? 'black' : 'white'} shade, ${Math.round(shade.strength * 100)}%`, { type: 'shade', id: message.id, ...shade },
      `Shade added. The weakest spot is now ${ratio(judge(withShade(cells, shade), need).worst)}.`);
  }
  if (ink) {
    key(`Make the letters ${ink.color === '#ffffff' ? 'white' : 'black'}`, { type: 'ink', id: message.id, color: ink.color },
      `Colour changed. The weakest spot is now ${ratio(judge(withInk(cells, ink.color), need).worst)}.`);
  }
  if (keys.childElementCount) card.append(keys);
  else line.append(' No black or white shade can save these letters: move them, or pick a quieter photo.');
}

function changed({ id, ok }) {
  const { card, keys, after } = cards.get(id) ?? {};
  if (!card) return;
  const text = ok ? after : 'This text is not on the page any more. Press Check again.';
  keys.replaceWith(make('p', { className: 'after' }, text));
  if (ok) card.className = 'card good';
  news.textContent = text;
}

const several = (count, word) => `${count} ${word}${count === 1 ? '' : 's'}`;
let queue = Promise.resolve();
const handle = {
  theme: ({ theme }) => setTheme(theme),
  nothing: () => { list.replaceChildren(); start.disabled = false; news.textContent = 'Nothing to check yet. Select a text on a photo, or a whole board.'; },
  start: ({ count, left }) => { found = { checked: 0, hard: 0, failed: 0, left }; cards.clear(); list.replaceChildren(); news.textContent = `Reading ${several(count, 'text')}…`; },
  text: show,
  failed: ({ words, why }) => { found.failed += 1; list.append(make('li', { className: 'card' }, make('h2', {}, words), make('p', { className: 'line' }, `Penpot could not hand over its picture (${why}).`))); },
  done: () => {
    start.disabled = false;
    const hard = found.hard ? `${found.hard} hard to read` : 'all easy to read';
    news.textContent = found.checked ? `${several(found.checked, 'text')} checked, ${hard}.${found.left ? ` ${found.left} more in the selection were left out.` : ''}` : 'No text could be checked.';
  },
  changed,
};

window.addEventListener('message', ({ data }) => { if (data && handle[data.type]) queue = queue.then(() => handle[data.type](data)).catch((error) => { start.disabled = false; news.textContent = `That did not work: ${error.message}`; }); });
start.addEventListener('click', () => { start.disabled = true; news.textContent = 'Looking at your selection…'; send({ type: 'check' }); });
setTheme(new URLSearchParams(location.search).get('theme'));

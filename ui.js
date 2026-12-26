/** The panel: measures the words plugin.js sends (measure.js) and shows what it found, with the repairs that work. */
import { judge, needed, plainInk, rgb, seen, smallestShade, squares, withInk, withShade } from './measure.js';
import { layerFrom, stacked } from './pictures.js';

const list = document.getElementById('list'), news = document.getElementById('news'), start = document.getElementById('check');
const send = (message) => parent.postMessage(message, '*');
const make = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const setTheme = (theme) => { document.documentElement.dataset.theme = theme === 'dark' ? 'dark' : 'light'; };
/** Rounded down, so that 4.46 never reads as a pass at 4.5. */
const ratio = (value) => `${(Math.floor(value * 10) / 10).toFixed(1)} to 1`;
const percent = (share) => `${Math.max(1, Math.round(share * 100))}%`;
const shortfall = (share) => (share === 1 ? 'All of the letters fall short.' : `${percent(share)} of the letters fall short.`);

/** A few weak spots in a long text are something else than a headline nobody can read. */
const GRADES = { good: 'Easy to read', near: 'Mostly readable', bad: 'Hard to read' };
const gradeOf = ({ passes, share }) => (passes ? 'good' : share < 0.1 ? 'near' : 'bad');

let layers = new Map(), cards = new Map(), count = {}, leftOut = 0;

/** The words on their photo, with the weak squares marked. */
function preview({ words, under }, weak, side) {
  const canvas = make('canvas', { width: Math.min(620, words.width) }), shrink = canvas.width / words.width, draw = canvas.getContext('2d');
  canvas.height = Math.max(1, Math.round(words.height * shrink));
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', weak.length ? 'The words on their photo, weak spots marked in pink' : 'The words on their photo');
  draw.scale(shrink, shrink);
  draw.drawImage(under, 0, 0);
  draw.fillStyle = 'rgba(255, 0, 140, 0.6)';
  for (const { x, y } of weak) draw.fillRect(x, y, side, side);
  draw.drawImage(words, 0, 0);
  return canvas;
}

async function show({ id, words, size, weight, colour, letters, layers: under }) {
  const images = await stacked(letters, under.map(({ key, mode }) => ({ ...layers.get(key), mode })), size * 0.6);
  const side = Math.max(4, Math.round((size / 3) * letters.scale)), need = needed(size, weight);
  const cells = squares(images.ground, images.letters, side, colour && rgb(colour));
  if (!cells.length) return;
  const verdict = judge(cells, need), grade = gradeOf(verdict);
  count[grade] = (count[grade] ?? 0) + 1;

  const title = make('p', { className: 'verdict' }, GRADES[grade]);
  const line = make('p', { className: 'line' }, `Weakest spot ${ratio(verdict.worst)}, it needs ${need} to 1.${verdict.passes ? '' : ` ${shortfall(verdict.share)}`}${letters.shadow ? ' The shadow of this text is not counted.' : ''}`);
  const keys = make('div', { className: 'keys' });
  const card = make('li', { className: `card ${grade}` }, preview(images, cells.filter((cell) => seen(cell) < need), side),
    make('h2', {}, make('button', { type: 'button', className: 'name', title: 'Select it in Penpot', onclick: () => send({ type: 'show', id }) }, words)), title, line);
  list.append(card);
  if (verdict.passes) return;

  const offer = (label, message, repaired) => keys.append(make('button', {
    type: 'button', className: 'key',
    onclick: () => { cards.set(id, { card, title, line, keys, after: ratio(judge(repaired, need).worst) }); send({ id, ...message }); },
  }, label));
  const shade = smallestShade(cells, need), ink = plainInk(cells, need);
  if (shade) offer(`Add a soft ${shade.color === '#000000' ? 'black' : 'white'} shade, ${percent(shade.strength)}`, { type: 'shade', ...shade }, withShade(cells, shade));
  if (ink) offer(`Make the letters ${ink.color === '#ffffff' ? 'white' : 'black'}`, { type: 'ink', color: ink.color }, withInk(cells, ink.color));
  if (keys.childElementCount) card.append(keys);
  else line.append(' Neither a shade nor plain letters can save it: move the words, or take a calmer photo.');
}

function changed({ id, why }) {
  const { card, title, line, keys, after } = cards.get(id) ?? {};
  if (!card) return;
  if (why) { news.textContent = `Penpot did not make the change: ${why}`; return; }
  card.className = 'card good';
  title.textContent = 'Repaired';
  line.textContent = `The weakest spot is now ${after}. Undo in Penpot takes it back.`;
  keys.remove();
  news.textContent = 'Repaired. Press Check to measure again.';
}

const several = (number, word) => `${number} ${word}${number === 1 ? '' : 's'}`;
const answers = {
  theme: ({ theme }) => setTheme(theme),
  nothing: () => { start.disabled = false; list.replaceChildren(); news.textContent = 'Nothing to check yet. Select a text on a photo, or a whole board.'; },
  start: (message) => { [layers, cards, count, leftOut] = [new Map(), new Map(), {}, message.left]; list.replaceChildren(); news.textContent = `Reading ${several(message.count, 'text')}…`; },
  layer: async (message) => { layers.set(message.key, await layerFrom(message)); },
  text: show,
  failed: ({ words, why }) => { list.append(make('li', { className: 'card' }, make('h2', {}, words), make('p', { className: 'line' }, `This one could not be read: ${why}`))); },
  done: () => {
    start.disabled = false;
    layers.clear();
    const all = Object.values(count).reduce((sum, number) => sum + number, 0);
    const weak = ['bad', 'near'].filter((grade) => count[grade]).map((grade) => `${count[grade]} ${GRADES[grade].toLowerCase()}`);
    news.textContent = `${several(all, 'text')} checked${all ? `: ${weak.join(', ') || 'all easy to read'}` : ''}.${leftOut ? ` ${leftOut} more in the selection were left out.` : ''}`;
  },
  changed,
};

let queue = Promise.resolve();
window.addEventListener('message', ({ source, data }) => {
  if (source !== parent || !answers[data?.type]) return;
  queue = queue.then(() => answers[data.type](data)).catch((error) => { start.disabled = false; news.textContent = `That did not work: ${error.message}`; });
});
start.addEventListener('click', () => { start.disabled = true; news.textContent = 'Looking at your selection…'; send({ type: 'check' }); });
setTheme(new URLSearchParams(location.search).get('theme'));

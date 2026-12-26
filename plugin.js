/**
 * The part that runs inside Penpot. A check only reads: the words alone and every layer under them go to the panel
 * (index.html) as pictures, and the panel does the measuring. The file changes only when a key is pressed there.
 */
const MOST_TEXTS = 12;
const LONGEST_SIDE = 4000; // of a picture asked for, in pixels
const ROOT = '00000000-0000-0000-0000-000000000000';

penpot.flags.naturalChildOrdering = true; // children from the bottom to the top, as they lie on each other
penpot.ui.open('Words on Photos', `index.html?theme=${penpot.theme}`, { width: 340, height: 620 });

const say = (message) => penpot.ui.sendMessage(message);
const isText = (shape) => penpot.utils.types.isText(shape);
const crosses = (a, b) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const plain = ({ x, y, width, height }) => ({ x, y, width, height });

/** The texts that can be seen in what is selected: the selected ones, or those inside a selected board or group. */
function selectedTexts() {
  const found = new Map();
  const walk = (shape) => {
    if (shape.hidden) return;
    if (isText(shape)) { if (shape.characters.trim()) found.set(shape.id, shape); return; }
    for (const child of shape.children ?? []) walk(child);
  };
  penpot.selection.forEach(walk);
  return [...found.values()];
}

/** The smallest letters of a text decide which contrast it needs. */
function letters(text) {
  if (text.fontSize !== 'mixed' && text.fontWeight !== 'mixed') return { size: Number(text.fontSize), weight: Number(text.fontWeight) };
  let smallest = { size: Infinity, weight: 400 };
  for (let at = 0; at < Math.min(text.characters.length, 400); at += 1) {
    const range = text.getRange(at, at + 1), size = Number(range.fontSize), weight = Number(range.fontWeight);
    if (size < smallest.size || (size === smallest.size && weight < smallest.weight)) smallest = { size, weight };
  }
  return smallest;
}

/** Everything that lies under a shape, from the bottom up. `alone`: a board without what stands on it. */
function layersUnder(shape) {
  const layers = [];
  for (let node = shape; node.parent; node = node.parent) {
    const { parent } = node, at = parent.children.findIndex((child) => child.id === node.id);
    const beside = parent.children.slice(0, at).filter((child) => !child.hidden && crosses(child.bounds, shape.bounds));
    const own = parent.id !== ROOT && penpot.utils.types.isBoard(parent) && parent.fills.length ? [{ shape: parent, alone: true }] : [];
    layers.unshift(...own, ...beside.map((child) => ({ shape: child, alone: false })));
    if (parent.id === ROOT) break;
  }
  return layers;
}

const picture = (shape, wanted, skipChildren = false) => {
  const scale = Math.min(wanted, LONGEST_SIDE / Math.max(shape.width, shape.height, 1));
  return shape.export({ type: 'png', scale, skipChildren }).then((bytes) => ({ bytes, scale, box: plain(shape.bounds) }));
};

async function check() {
  const all = selectedTexts(), texts = all.slice(0, MOST_TEXTS);
  if (!texts.length) { say({ type: 'nothing' }); return; }
  say({ type: 'start', count: texts.length, left: all.length - texts.length });
  const asked = new Map(); // one photo often lies under several texts: it is asked for once
  for (const text of texts) {
    const { size, weight } = letters(text);
    try {
      const under = layersUnder(text).map(({ shape, alone }) => {
        const key = `${shape.id}${alone ? ' alone' : ''}`;
        if (!asked.has(key)) asked.set(key, picture(shape, 1, alone));
        return { promise: asked.get(key), mode: shape.blendMode ?? 'normal' };
      });
      const words = await picture(text, size < 24 ? 3 : size < 48 ? 2 : 1);
      const layers = [];
      for (const { promise, mode } of under) layers.push({ ...(await promise), mode });
      say({ type: 'text', id: text.id, words: text.characters.trim().slice(0, 60), size, weight, letters: words, layers });
    } catch (error) {
      say({ type: 'failed', id: text.id, words: text.characters.trim().slice(0, 60), why: String(error?.message ?? error) });
    }
  }
  say({ type: 'done' });
}

const textOf = (id) => { const shape = penpot.currentPage?.getShapeById(id); return shape && isText(shape) ? shape : null; };

/** One step back takes the whole change away. */
function inOneStep(change) {
  const block = penpot.history.undoBlockBegin();
  try { change(); } finally { penpot.history.undoBlockFinish(block); }
}

/** A soft rectangle right under the words. Its blur fades outside the letters, so they stand on its full strength. */
function addShade({ id, color, strength }) {
  const text = textOf(id);
  if (!text?.parent) return false;
  const { x, y, width, height } = text.bounds, soft = Math.max(8, Math.round(letters(text).size / 2)), room = soft * 2;
  inOneStep(() => {
    const shade = penpot.createRectangle(), { parent } = text;
    shade.name = `Shade behind "${text.characters.trim().slice(0, 24)}"`;
    shade.resize(width + room * 2, height + room * 2);
    parent.insertChild(parent.children.findIndex((child) => child.id === text.id), shade);
    if (shade.layoutChild) shade.layoutChild.absolute = true;
    shade.x = x - room;
    shade.y = y - room;
    shade.fills = [{ fillColor: color, fillOpacity: strength }];
    shade.borderRadius = soft;
    shade.blur = { value: soft };
  });
  return true;
}

function recolour({ id, color }) {
  const text = textOf(id);
  if (!text) return false;
  inOneStep(() => { text.fills = [{ fillColor: color, fillOpacity: 1 }]; });
  return true;
}

penpot.ui.onMessage((message) => {
  if (message.type === 'check') check();
  if (message.type === 'shade') say({ type: 'changed', id: message.id, ok: addShade(message) });
  if (message.type === 'ink') say({ type: 'changed', id: message.id, ok: recolour(message) });
  if (message.type === 'show') { const text = textOf(message.id); if (text) penpot.selection = [text]; }
});
penpot.on('themechange', (theme) => say({ type: 'theme', theme }));

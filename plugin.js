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
const boxOf = ({ bounds: { x, y, width, height } }) => ({ x, y, width, height });
const short = (words, most) => (words.trim().length > most ? `${words.trim().slice(0, most).trimEnd()}…` : words.trim());

/** The texts that can be seen in what is selected: the selected ones, and those inside a selected board or group. */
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
function lettersOf(text) {
  if (text.fontSize !== 'mixed' && text.fontWeight !== 'mixed') return { size: Number(text.fontSize), weight: Number(text.fontWeight) };
  let smallest = { size: Infinity, weight: 400 };
  for (let at = 0; at < Math.min(text.characters.length, 400); at += 1) {
    const range = text.getRange(at, at + 1), size = Number(range.fontSize), weight = Number(range.fontWeight);
    if (size < smallest.size || (size === smallest.size && weight < smallest.weight)) smallest = { size, weight };
  }
  return smallest;
}

/** The plain colour of a text, if it has just one. */
const colourOf = ({ fills }) => (Array.isArray(fills) && fills.length === 1 && !fills[0].fillColorGradient && !fills[0].fillImage ? fills[0].fillColor : undefined);

/** Where the longest drop shadow of a shape falls to, if it has one. */
function shadowOf({ shadows }) {
  const [longest] = [...(shadows ?? [])].filter(({ hidden, style }) => !hidden && style !== 'inner-shadow')
    .map(({ offsetX, offsetY }) => ({ x: offsetX ?? 0, y: offsetY ?? 0 })).sort((a, b) => Math.hypot(b.x, b.y) - Math.hypot(a.x, a.y));
  return longest;
}

async function pictureOf(shape, wanted) {
  const scale = Math.min(wanted, LONGEST_SIDE / Math.max(shape.width, shape.height, 1));
  return { bytes: await shape.export({ type: 'png', scale }), scale, box: boxOf(shape), shadow: shadowOf(shape) };
}

/** A board's own fills, for the panel to paint: a picture of the board would bring everything on it as well. */
async function groundOf(board) {
  const fills = await Promise.all([...board.fills].map(async ({ fillColor, fillOpacity, fillColorGradient: g, fillImage }) => ({
    color: fillColor,
    opacity: fillOpacity ?? 1,
    gradient: g && { type: g.type, from: [g.startX, g.startY], to: [g.endX, g.endY], wide: g.width ?? 1, stops: [...g.stops].map(({ color, opacity, offset }) => ({ color, opacity: opacity ?? 1, offset })) },
    image: fillImage && { bytes: await fillImage.data(), type: fillImage.mtype, cover: fillImage.keepAspectRatio === true },
  })));
  return { fills, box: boxOf(board) };
}

const covers = (board) => (board.opacity ?? 1) === 1 && [...board.fills].some((fill) => fill.fillColor && (fill.fillOpacity ?? 1) === 1);

/** What lies under a shape, from the bottom up, down to the first board that lets nothing through. */
function layersUnder(shape) {
  let layers = [];
  for (let node = shape; node.parent; node = node.parent) {
    const { parent } = node, { children } = parent, at = children.findIndex((child) => child.id === node.id);
    const below = children.slice(0, at).filter((child) => !child.hidden && crosses(child.bounds, shape.bounds));
    layers = [...below.map((child) => ({ key: child.id, mode: child.blendMode ?? 'normal', load: () => pictureOf(child, 2) })), ...layers];
    if (parent.id === ROOT) break;
    if (!penpot.utils.types.isBoard(parent)) continue;
    layers.unshift({ key: `${parent.id} ground`, mode: 'normal', load: () => groundOf(parent) });
    if (covers(parent)) break;
  }
  return layers;
}

async function check() {
  const all = selectedTexts(), texts = all.slice(0, MOST_TEXTS), sent = new Set();
  if (!texts.length) { say({ type: 'nothing' }); return; }
  say({ type: 'start', count: texts.length, left: all.length - texts.length });
  for (const text of texts) {
    const words = short(text.characters, 60);
    try {
      const { size, weight } = lettersOf(text), layers = layersUnder(text);
      for (const { key, load } of layers) {
        if (sent.has(key)) continue; // one photo often lies under several texts
        say({ type: 'layer', key, ...(await load()) });
        sent.add(key);
      }
      say({
        type: 'text', id: text.id, words, size, weight, colour: colourOf(text),
        letters: await pictureOf(text, size < 24 ? 3 : size < 48 ? 2 : 1),
        layers: layers.map(({ key, mode }) => ({ key, mode })),
      });
    } catch (error) {
      say({ type: 'failed', words, why: String(error?.message ?? error) });
    }
  }
  say({ type: 'done' });
}

function textOf(id) {
  const shape = penpot.currentPage?.getShapeById(id);
  if (!shape || !isText(shape)) throw new Error('This text is not on the page any more.');
  return shape;
}

/** A soft rectangle right under the words. Its edge fades outside the letters, so they stand on its full strength. */
function addShade({ id, color, strength }) {
  const text = textOf(id), { parent } = text, { x, y, width, height } = text.bounds;
  const soft = Math.max(8, Math.round(lettersOf(text).size / 2)), room = soft * 2;
  const shade = penpot.createRectangle();
  shade.name = `Shade behind "${short(text.characters, 24)}"`;
  shade.resize(width + room * 2, height + room * 2);
  parent.insertChild(parent.children.findIndex((child) => child.id === text.id), shade);
  if (shade.parent?.id !== parent.id) { // Penpot keeps the layers of a copy as they are, without an error
    shade.remove();
    throw new Error('this text is in a copy of a component. Repair it in the main component.');
  }
  if (shade.layoutChild) shade.layoutChild.absolute = true;
  shade.x = x - room;
  shade.y = y - room;
  shade.fills = [{ fillColor: color, fillOpacity: strength }];
  shade.borderRadius = soft;
  shade.blur = { value: soft };
}

function recolour({ id, color }) {
  textOf(id).fills = [{ fillColor: color, fillOpacity: 1 }];
}

/** One step back takes the whole change away. */
function change(repair, message) {
  const block = penpot.history.undoBlockBegin();
  let why;
  try { repair(message); } catch (error) { why = String(error?.message ?? error); } finally { penpot.history.undoBlockFinish(block); }
  say({ type: 'changed', id: message.id, why });
}

penpot.ui.onMessage((message) => {
  if (message.type === 'check') check();
  if (message.type === 'shade') change(addShade, message);
  if (message.type === 'ink') change(recolour, message);
  if (message.type === 'show') penpot.selection = [textOf(message.id)];
});
penpot.on('themechange', (theme) => say({ type: 'theme', theme }));

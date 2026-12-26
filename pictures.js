/** Puts what plugin.js sends on top of each other again: the layers under a text, and the text alone. */
import { rgb } from './measure.js';

const LONGEST_SIDE = 4000;
const open = (bytes, type = 'image/png') => createImageBitmap(new Blob([bytes], { type }));
const canvasOf = (width, height) => new OffscreenCanvas(Math.max(1, Math.round(width)), Math.max(1, Math.round(height)));

/**
 * Where a picture lies on the page. Blur makes it larger than its shape, evenly on every side; a drop shadow makes it
 * larger on the side it falls to.
 */
function placed({ box, scale, shadow }, image) {
  const width = image.width / scale, height = image.height / scale;
  const before = (more, lean) => Math.min(Math.max(more / 2 - lean, 0), Math.max(more, 0));
  return { x: box.x - before(width - box.width, shadow?.x ?? 0), y: box.y - before(height - box.height, shadow?.y ?? 0), width, height };
}

/** Fills a whole canvas with a gradient the way Penpot does: from and to are parts of the width and height. */
function fillWithGradient(draw, { type, from, to, wide, stops }) {
  const { width, height } = draw.canvas, x = from[0] * width, y = from[1] * height, dx = to[0] * width - x, dy = to[1] * height - y;
  const reach = Math.hypot(dx, dy), round = type === 'radial';
  const paint = round ? draw.createRadialGradient(0, 0, 0, 0, 0, reach) : draw.createLinearGradient(x, y, x + dx, y + dy);
  for (const { color, opacity, offset } of stops) paint.addColorStop(offset, `rgb(${rgb(color).join(' ')} / ${opacity})`);
  draw.fillStyle = paint;
  if (!round) { draw.fillRect(0, 0, width, height); return; }
  draw.save();
  draw.translate(x, y);
  draw.rotate(Math.atan2(dy, dx) + Math.PI / 2);
  draw.scale((wide * width) / height, 1);
  draw.fillRect(-1e5, -1e5, 2e5, 2e5);
  draw.restore();
}

/** The fills of a board on a canvas of their own. The first in the list lies on top. */
async function painted(fills, box) {
  const fine = Math.min(3, LONGEST_SIDE / Math.max(box.width, box.height, 1)); // small words need a sharp photo under them
  const canvas = canvasOf(box.width * fine, box.height * fine), draw = canvas.getContext('2d');
  for (const { color, opacity, gradient, image } of [...fills].reverse()) {
    draw.globalAlpha = opacity;
    if (image) {
      const photo = await open(image.bytes, image.type), grow = Math.max(canvas.width / photo.width, canvas.height / photo.height);
      const [width, height] = image.cover ? [photo.width * grow, photo.height * grow] : [canvas.width, canvas.height];
      draw.drawImage(photo, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    } else if (gradient) {
      fillWithGradient(draw, gradient);
    } else {
      draw.fillStyle = color;
      draw.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
  return canvas;
}

/** A layer as it arrives: a picture of a shape, or the fills of a board. */
export async function layerFrom(layer) {
  if (layer.fills) return { image: await painted(layer.fills, layer.box), at: layer.box };
  const image = await open(layer.bytes);
  return { image, at: placed(layer, image) };
}

/**
 * The words alone, and everything under them, pixel by pixel in the same place.
 * @param layers from the bottom up: { image, at, mode }
 * @param margin of photo to keep around the words, in pixels of the page
 */
export async function stacked(letters, layers, margin) {
  const words = await open(letters.bytes), area = placed(letters, words), { scale } = letters, pad = Math.round(margin * scale);
  const width = words.width + pad * 2, height = words.height + pad * 2;
  const [under, alone] = [0, 1].map(() => canvasOf(width, height).getContext('2d', { willReadFrequently: true }));
  under.fillStyle = '#ffffff';
  under.fillRect(0, 0, width, height);
  for (const { image, at, mode } of layers) {
    under.globalCompositeOperation = mode === 'normal' ? 'source-over' : mode;
    under.drawImage(image, (at.x - area.x) * scale + pad, (at.y - area.y) * scale + pad, at.width * scale, at.height * scale);
  }
  alone.drawImage(words, pad, pad);
  return { under: under.canvas, words: alone.canvas, ground: under.getImageData(0, 0, width, height), letters: alone.getImageData(0, 0, width, height) };
}

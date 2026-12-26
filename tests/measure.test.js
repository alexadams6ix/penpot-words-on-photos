import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, judge, needed, plainInk, rgb, smallestShade, squares, withInk, withShade } from '../measure.js';

/** A picture from a function that names the colour (and see-through part) of each pixel. */
function picture(width, height, at) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) for (let x = 0; x < width; x += 1) data.set(at(x, y), (y * width + x) * 4);
  return { data, width, height };
}
const stripes = (color, alpha = 255) => picture(120, 40, (x) => (x % 8 < 3 ? [...color, alpha] : [0, 0, 0, 0]));
const flat = (color) => picture(120, 40, () => [...color, 255]);

test('contrast gives the values WCAG names', () => {
  assert.equal(contrast([0, 0, 0], [255, 255, 255]), 21);
  assert.equal(contrast([10, 20, 30], [10, 20, 30]), 1);
  assert.equal(contrast(rgb('#767676'), rgb('#ffffff')).toFixed(2), '4.54');
  assert.equal(contrast(rgb('#777777'), rgb('#ffffff')).toFixed(2), '4.48');
});

test('large words need 3, small ones 4.5', () => {
  assert.deepEqual([needed(24, 400), needed(23, 400), needed(19, 700), needed(19, 600), needed(12, 900)], [3, 4.5, 3, 4.5, 4.5]);
});

test('on one flat colour every square gives the plain contrast', () => {
  const list = squares(flat(rgb('#767676')), stripes([255, 255, 255]), 8);
  assert.equal(list.length, 75);
  assert.equal(judge(list, 4.5).worst.toFixed(2), '4.54');
  assert.deepEqual([judge(list, 4.5).passes, judge(list, 4.5).share], [true, 0]);
});

test('a photo that is bright on one side fails there only', () => {
  const ground = picture(120, 40, (x) => (x < 80 ? [20, 20, 20, 255] : [235, 235, 235, 255]));
  const verdict = judge(squares(ground, stripes([255, 255, 255]), 8), 4.5);
  assert.equal(verdict.passes, false);
  assert.ok(verdict.worst < 1.3);
  assert.ok(Math.abs(verdict.share - 1 / 3) < 0.02);
});

test('one average over the whole text would have missed it', () => {
  const ground = picture(120, 40, (x) => (x < 100 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  const mean = [255 / 6, 255 / 6, 255 / 6];
  assert.ok(contrast([255, 255, 255], mean) > 4.5);
  assert.equal(judge(squares(ground, stripes([255, 255, 255]), 8), 4.5).passes, false);
});

test('see-through letters count as weaker', () => {
  const solid = judge(squares(flat([0, 0, 0]), stripes([255, 255, 255]), 8), 4.5).worst;
  const faint = judge(squares(flat([0, 0, 0]), stripes([255, 255, 255], 102), 8), 4.5).worst;
  assert.equal(solid.toFixed(1), '21.0');
  assert.ok(faint < 4 && faint > 2);
});

test('the soft edge of a letter does not change its colour', () => {
  const row = [[255, 0, 0, 60], [255, 255, 255, 255], [255, 255, 255, 255], [255, 0, 0, 60]];
  const letters = picture(120, 40, (x) => row[x % 8] ?? [0, 0, 0, 0]);
  for (const { ink } of squares(flat([0, 0, 0]), letters, 8)) assert.deepEqual(ink, [255, 255, 255]);
});

test('a black shadow is not taken for a letter', () => {
  const letters = picture(120, 40, (x) => (x % 8 < 3 ? [255, 255, 255, 255] : x % 8 < 5 ? [0, 0, 0, 255] : [0, 0, 0, 0]));
  const list = squares(flat([90, 90, 90]), letters, 8, [255, 255, 255]);
  assert.equal(list.length, 75);
  for (const { ink } of list) assert.deepEqual(ink, [255, 255, 255]);
});

test('nothing written, nothing measured', () => {
  assert.deepEqual(squares(flat([9, 9, 9]), picture(120, 40, () => [0, 0, 0, 0]), 8), []);
});

test('the shade is the smallest that works, and it does work', () => {
  const ground = picture(120, 40, (x) => [x * 2, x * 2, x * 2, 255]);
  const list = squares(ground, stripes([255, 255, 255]), 8);
  const shade = smallestShade(list, 4.5);
  assert.equal(shade.color, '#000000');
  assert.equal(judge(withShade(list, shade), 4.5).passes, true);
  assert.equal(judge(withShade(list, { ...shade, strength: shade.strength - 0.03 }), 4.5).passes, false);
});

test('dark letters get a white shade', () => {
  assert.equal(smallestShade(squares(flat([90, 90, 90]), stripes([20, 20, 20]), 8), 4.5).color, '#ffffff');
});

test('grey letters that no shade can save', () => {
  assert.equal(smallestShade(squares(flat([128, 128, 128]), stripes([128, 128, 128]), 8), 7), null);
});

test('plain letters: white on dark, black on bright, none on both', () => {
  assert.equal(plainInk(squares(flat([30, 30, 30]), stripes([80, 80, 80]), 8), 4.5).color, '#ffffff');
  assert.equal(plainInk(squares(flat([230, 230, 230]), stripes([200, 200, 200]), 8), 4.5).color, '#000000');
  const both = picture(120, 40, (x) => (x < 60 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  assert.equal(plainInk(squares(both, stripes([255, 255, 255]), 8), 4.5), null);
  assert.equal(judge(withInk(squares(flat([0, 0, 0]), stripes([9, 9, 9], 90), 8), '#ffffff'), 4.5).worst, 21);
});

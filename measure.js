/**
 * How well words can be read on whatever lies under them.
 *
 * Contrast as WCAG 2.2 defines it (success criterion 1.4.3), but taken square by square right where the letters stand,
 * because a photo is bright in one corner and dark in the next. Pure: pixels in, numbers out. A picture is
 * { data, width, height } with RGBA bytes, the way a canvas hands it over; a colour is [red, green, blue], 0 to 255.
 */

const channel = (value) => (value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4);
const luminance = ([red, green, blue]) => 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
const mix = (from, to, amount) => from.map((value, i) => value + (to[i] - value) * amount);

/** 1 (same colour) to 21 (black on white). */
export function contrast(a, b) {
  const [one, two] = [luminance(a), luminance(b)];
  return (Math.max(one, two) + 0.05) / (Math.min(one, two) + 0.05);
}

/** '#rrggbb' as a colour. */
export const rgb = (hex) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

/** What WCAG AA asks for: 3 for large words (24 px, or 18.66 px in bold), else 4.5. */
export const needed = (size, weight) => (size >= 24 || (size >= 18.66 && weight >= 700) ? 3 : 4.5);

/**
 * The squares that carry letters.
 * @param ground what lies under the words, without them, nothing see-through left
 * @param letters the words alone on a see-through ground, same size
 * @param side of one square, in pixels; about a third of the letter size
 * @param colour of the letters where they have just one: tells them apart from their own shadow
 */
export function squares(ground, letters, side, colour) {
  const { width, height, data } = letters;
  const inked = (at) => !colour || Math.abs(data[at] - colour[0]) + Math.abs(data[at + 1] - colour[1]) + Math.abs(data[at + 2] - colour[2]) < 96;
  let strongest = 0;
  for (let at = 0; at < data.length; at += 4) if (data[at + 3] > strongest && inked(at)) strongest = data[at + 3];
  if (strongest < 8) return [];
  // The edge of a letter is half see-through. Its colour is read where it is as solid as it gets.
  const solid = strongest * 0.8;
  const found = [];
  for (let top = 0; top < height; top += side) {
    for (let left = 0; left < width; left += side) {
      const ink = [0, 0, 0], under = [0, 0, 0];
      let weight = 0, pixels = 0;
      for (let y = top; y < Math.min(top + side, height); y += 1) {
        for (let x = left; x < Math.min(left + side, width); x += 1) {
          const at = (y * width + x) * 4;
          pixels += 1;
          for (let c = 0; c < 3; c += 1) under[c] += ground.data[at + c];
          if (data[at + 3] < solid || !inked(at)) continue;
          weight += 1;
          for (let c = 0; c < 3; c += 1) ink[c] += data[at + c];
        }
      }
      if (weight < Math.max(1, pixels * 0.02)) continue;
      found.push({ x: left, y: top, weight, ground: under.map((v) => v / pixels), ink: ink.map((v) => v / weight), alpha: strongest / 255 });
    }
  }
  return found;
}

/** The contrast a person sees in one square; letters that are see-through take on some of the ground. */
export const seen = ({ ink, ground, alpha }) => contrast(mix(ground, ink, alpha), ground);

/** The weakest square, and which part of the letters falls short. */
export function judge(list, need) {
  let worst = Infinity, short = 0, all = 0;
  for (const square of list) {
    const ratio = seen(square);
    if (ratio < worst) worst = ratio;
    if (ratio < need) short += square.weight;
    all += square.weight;
  }
  return { worst, share: all ? short / all : 0, passes: worst >= need };
}

/** On top of what is needed, so that rounding and the soft edge of a shade never leave the repair just below it. */
const SPARE = 0.15;

/** The lightest shade, black or white, that brings every square up to `need`; null when none does. */
export function smallestShade(list, need) {
  const works = (colour, strength) => list.every((s) => seen({ ...s, ground: mix(s.ground, colour, strength) }) >= need + SPARE);
  const found = [];
  for (const color of ['#000000', '#ffffff']) {
    for (let percent = 5; percent <= 95; percent += 1) {
      if (works(rgb(color), percent / 100)) { found.push({ color, strength: percent / 100 }); break; }
    }
  }
  return found.sort((a, b) => a.strength - b.strength)[0] ?? null;
}

/** The squares as they are once the shade lies between the ground and the letters. */
export const withShade = (list, { color, strength }) => list.map((s) => ({ ...s, ground: mix(s.ground, rgb(color), strength) }));

/** The squares as they are once the letters have one solid colour. */
export const withInk = (list, color) => list.map((s) => ({ ...s, ink: rgb(color), alpha: 1 }));

/** Black or white letters, whichever stay readable at their weakest square; null when neither does. */
export function plainInk(list, need) {
  const [best] = ['#ffffff', '#000000'].map((color) => ({ color, worst: judge(withInk(list, color), need).worst })).sort((a, b) => b.worst - a.worst);
  return best.worst >= need ? best : null;
}

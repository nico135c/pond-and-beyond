// Turns the names of notes into sound.
const NOTES = { C: -9, D: -7, E: -5, F: -4, G: -2, A: 0, B: 2 }; // steps from A

// "A4" or a number of vibrations per second, such as 440.
export function pitch(note) {
  if (typeof note === "number") return note;
  const [, letter, sharp, octave] = String(note).trim().match(/^([A-Ga-g])([#b]?)(\d)$/) ?? [];
  if (!letter) return NaN;
  const steps = NOTES[letter.toUpperCase()] + (sharp === "#" ? 1 : sharp === "b" ? -1 : 0);
  return 440 * 2 ** (steps / 12 + Number(octave) - 4);
}

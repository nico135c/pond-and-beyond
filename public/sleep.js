// When the duck sleeps: 8 to 10 hours, a bit different every night. The usual bedtime moves along with
// the hours you are around.
export const SLEEP_HOURS = 9; // on average
const LONGEST = 10;
export const BEDTIME = 22; // where every duck starts, and drifts back to when you don't come at night
const HOUR = 60 * 60 * 1000;

const around = hours => ((hours % 24) + 24) % 24; // 25 is 1 o'clock, and -1 is 23

// The night that is going on, or else the next one: when it starts and ends, in milliseconds.
export function nextNight(bedtime = BEDTIME, date) {
  for (let day = -2; day < 3; day++) {
    const start = new Date(date).setHours(0, 0, 0, 0) + day * 24 * HOUR;
    // The same day always gives the same two "random" numbers, so the page and the server agree.
    const chance = turn => { const wave = Math.sin((start / HOUR) * turn) * 10000; return wave - Math.floor(wave); };
    const from = start + (bedtime - 0.5 + chance(0.37)) * HOUR; // up to half an hour early or late
    const to = from + (8 + 2 * chance(0.73)) * HOUR;
    if (to > date) return { from, to };
  }
}

export const isBedtime = (bedtime, date) => nextNight(bedtime, date).from <= date;
export const secondsUntilMorning = (bedtime, date) => (nextNight(bedtime, date).to - date) / 1000;

// How many milliseconds the duck is awake between two times, to within ten minutes.
export function awakeTime(bedtime, from, to) {
  let time = 0;
  for (let now = from; now < to; now += HOUR / 6) if (!isBedtime(bedtime, new Date(now))) time += Math.min(HOUR / 6, to - now);
  return time;
}

// Call this whenever you talk to the duck, so it learns your hours.
export function noticeVisit(schedule, date) {
  const hour = date.getHours();
  const visit = `${date.toDateString()} ${hour}`;
  if (schedule.lastVisit === visit) return; // every hour of a day counts once
  schedule.lastVisit = visit;
  schedule.visits[hour]++;
}

// Once a day: moves the bedtime at most one hour towards the best one, and lets old visits fade.
export function adjustBedtime(schedule, date) {
  const today = new Date(date).setHours(12, 0, 0, 0);
  const days = Math.min(14, Math.round((today - (schedule.day ?? today)) / (24 * HOUR)));
  schedule.day = today;
  for (let i = 0; i < days; i++) {
    const shift = around(bestBedtime(schedule.visits) - schedule.bedtime + 12) - 12; // the short way round the clock
    schedule.bedtime = around(schedule.bedtime + Math.max(-1, Math.min(1, shift)));
    schedule.visits = schedule.visits.map(count => count * 0.8);
  }
}

// The bedtime with the fewest visits during the night, but as close to the normal one as possible.
// One late night is not enough to make it worth it, and a few in a row are.
function bestBedtime(visits) {
  const cost = bedtime => {
    const night = Array.from({ length: LONGEST }, (_, i) => visits[around(bedtime + i)]);
    const moved = Math.abs(around(bedtime - BEDTIME + 12) - 12);
    return Math.max(...night) + 0.25 * moved;
  };
  return visits.map((_, bedtime) => bedtime).reduce((best, bedtime) => (cost(bedtime) < cost(best) ? bedtime : best), BEDTIME);
}

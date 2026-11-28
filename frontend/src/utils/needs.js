// Needs and mood, Sims style: each need is a bar from 0 (empty) to 1 (full)
// worked out from what was logged today and the time of day. Nothing here is
// stored; the server only keeps the daily logs (see services/dailyLogService.js).
//
// A day's log (minutes are minutes since that day's midnight):
//   { sleepHours, wokeAt, water: [min], meals: [min], gym: [min], vitamins: { A: min, ... } }
//
// The day starts low on purpose: you wake up thirsty and hungry, and only
// Sleep can be full (six hours or more). The other bars drain as the day goes
// on, and each glass, meal or vitamin tops its bar back up.

import { parseDateKey, toDateKey } from './recurrence.js';

export const WATER_GLASS_ML = 250;
export const WATER_GOAL_ML = 1500;
export const VITAMINS = [
  { key: 'A', label: 'A' },
  { key: 'B', label: 'B' },
  { key: 'C', label: 'C' },
  { key: 'D', label: 'D' },
  { key: 'K', label: 'K' },
  { key: 'omega3', label: 'Omega-3' },
];

// When the day counts from if no sleep was logged and nothing was logged earlier.
export const DEFAULT_WAKE_MINUTE = 7 * 60;
// From here on the avatar looks sleepy whatever else is going on.
export const LATE_MINUTE = 22 * 60 + 30;
// Vitamins still missing after this read as "still to take".
const VITAMIN_DEADLINE_MINUTE = 12 * 60;

// Bars that start low each morning, drain by the hour, and fill by entry.
// Roughly: six glasses spread over the day keep Hydration green, and three
// meals keep Nutrition there.
const DRAINING = {
  hydration: { start: 0.1, drainPerHour: 0.06, perEntry: 0.25 },
  nutrition: { start: 0.2, drainPerHour: 0.07, perEntry: 0.45 },
};
// Sleep: 2 h or less is empty, 8 h is full, so 6 h lands right on green. It
// holds all day (six hours keeps it green); evening tiredness shows in the
// avatar's eyes instead (see LATE_MINUTE).
const SLEEP_EMPTY_HOURS = 2;
const SLEEP_FULL_HOURS = 8;
// Fitness is full right after a session and empty three days later, so it
// carries over midnight instead of resetting.
export const FITNESS_DRAIN_HOURS = 72;
export const FITNESS_LOOKBACK_DAYS = Math.ceil(FITNESS_DRAIN_HOURS / 24);

export const NEED_KEYS = ['sleep', 'hydration', 'nutrition', 'fitness', 'vitamins'];

export const MOOD_BANDS = [
  { key: 'content', min: 0.66, label: 'Content' },
  { key: 'fine', min: 0.4, label: 'Fine' },
  { key: 'uneasy', min: 0.2, label: 'Uneasy' },
  { key: 'miserable', min: -Infinity, label: 'Miserable' },
];
// Finishing every chore of the day lifts the mood on top of the needs.
export const CHORES_DONE_BONUS = 0.12;

export function emptyLog() {
  return {
    sleepHours: null,
    wokeAt: null,
    water: [],
    meals: [],
    gym: [],
    vitamins: {},
  };
}

// Fills in anything a stored log is missing, so the code below never has to.
export function normalizeLog(log) {
  return { ...emptyLog(), ...(log ?? {}) };
}

const clamp = (value) => Math.min(1, Math.max(0, value));

export function bandFor(level) {
  return MOOD_BANDS.find((band) => level >= band.min);
}

// When today started: the logged wake-up time, unless something was logged
// even earlier.
export function wakeMinute(log) {
  const entries = [...log.water, ...log.meals, ...log.gym, ...Object.values(log.vitamins)];
  return Math.min(log.wokeAt ?? DEFAULT_WAKE_MINUTE, ...entries);
}

// Walks a draining bar from wake-up to now: it drains between entries
// (never below empty) and each entry tops it up (never above full).
function drainingLevel({ start, drainPerHour, perEntry }, entries, wake, now) {
  let level = start;
  let at = wake;
  for (const entry of entries.filter((m) => m <= now).sort((a, b) => a - b)) {
    const time = Math.max(entry, wake);
    level = clamp(clamp(level - (drainPerHour * (time - at)) / 60) + perEntry);
    at = time;
  }
  return clamp(level - (drainPerHour * Math.max(0, now - at)) / 60);
}

// Hours since the most recent gym session up to now, looking back over the
// days Fitness can still remember, or null if there was none.
function hoursSinceGym(days, todayKey, now) {
  const today = parseDateKey(todayKey);
  for (let daysAgo = 0; daysAgo <= FITNESS_LOOKBACK_DAYS; daysAgo += 1) {
    const date = new Date(today);
    date.setDate(date.getDate() - daysAgo);
    const sessions = normalizeLog(days[toDateKey(date)]).gym.filter((m) => daysAgo > 0 || m <= now);
    if (sessions.length) return (daysAgo * 24 * 60 + now - Math.max(...sessions)) / 60;
  }
  return null;
}

// Every need's level for `todayKey` at `now` (minutes since midnight), plus
// the plain facts behind them for showing next to the bars.
export function computeNeeds(days, todayKey, now) {
  const log = normalizeLog(days[todayKey]);
  const wake = wakeMinute(log);
  const water = log.water.filter((m) => m <= now);
  const meals = log.meals.filter((m) => m <= now);
  const vitaminsTaken = Object.entries(log.vitamins)
    .filter(([key, m]) => m <= now && VITAMINS.some((v) => v.key === key))
    .map(([key]) => key);
  const gymHoursAgo = hoursSinceGym(days, todayKey, now);

  const levels = {
    sleep:
      log.sleepHours === null
        ? 0
        : clamp((log.sleepHours - SLEEP_EMPTY_HOURS) / (SLEEP_FULL_HOURS - SLEEP_EMPTY_HOURS)),
    hydration: drainingLevel(DRAINING.hydration, log.water, wake, now),
    nutrition: drainingLevel(DRAINING.nutrition, log.meals, wake, now),
    fitness: gymHoursAgo === null ? 0 : clamp(1 - gymHoursAgo / FITNESS_DRAIN_HOURS),
    vitamins: vitaminsTaken.length / VITAMINS.length,
  };

  return {
    levels,
    facts: {
      sleepHours: log.sleepHours,
      waterMl: water.length * WATER_GLASS_ML,
      meals: meals.length,
      gymToday: log.gym.some((m) => m <= now),
      gymHoursAgo,
      vitaminsTaken,
    },
  };
}

// The overall mood: the average need, lifted when the day's chores are done.
export function computeMood(levels, { choresAllDone = false } = {}) {
  const average = NEED_KEYS.reduce((sum, key) => sum + levels[key], 0) / NEED_KEYS.length;
  const score = clamp(average + (choresAllDone ? CHORES_DONE_BONUS : 0));
  return { score, band: bandFor(score) };
}

export function isTired(levels, now) {
  return levels.sleep < 0.4 || now >= LATE_MINUTE;
}

// Short reasons for the mood, the way the Sims shows moodlets. They are also
// the avatar's text alternative. tone: 'good' | 'bad' | 'neutral'.
export function moodletsFor({ levels, facts }, now, { choresAllDone = false } = {}) {
  const moodlets = [];
  const add = (key, label, tone) => moodlets.push({ key, label, tone });

  if (facts.sleepHours === null) add('sleep-unlogged', 'Sleep not logged', 'neutral');
  else if (facts.sleepHours >= 6) add('rested', 'Well rested', 'good');
  else add('short-sleep', 'Short on sleep', 'bad');

  if (levels.hydration < 0.3) add('thirsty', 'Thirsty', 'bad');
  else if (levels.hydration >= 0.66) add('hydrated', 'Well hydrated', 'good');

  if (levels.nutrition < 0.3) add('hungry', 'Hungry', 'bad');
  else if (levels.nutrition >= 0.66) add('fed', 'Well fed', 'good');

  if (facts.gymToday) add('worked-out', 'Worked out today', 'good');
  else if (levels.fitness < 0.25) add('restless', 'Restless, no gym lately', 'bad');

  if (facts.vitaminsTaken.length === VITAMINS.length) add('vitamins-done', 'All vitamins taken', 'good');
  else if (now >= VITAMIN_DEADLINE_MINUTE) add('vitamins-due', 'Vitamins still to take', 'bad');

  if (choresAllDone) add('chores-done', 'Chores all done', 'good');
  if (now >= LATE_MINUTE) add('late', 'Getting late', 'neutral');

  return moodlets;
}

// Needs and mood, Sims style: each need is a bar from 0 (empty) to 1 (full)
// worked out from what was logged today and the time of day. Nothing here is
// stored; the server only keeps the daily logs (see services/dailyLogService.js).
//
// A day's log (minutes are minutes since that day's midnight):
//   { sleepHours, wokeAt, water: [min], meals: { breakfast: min, lunch: min, dinner: min },
//     snacks: [min], gym: [min], vitamins: { A: min, ... } }
// A meal or vitamin that wasn't had is simply absent.
//
// A needs day runs from 04:00 to 03:59 the next morning, so a late glass of
// water or a midnight snack still counts for the day you're finishing. Those
// small hours are stored past 24:00: 01:30 is minute 1530 of the day before.
//
// The day starts low on purpose: you wake up thirsty and hungry, and only
// Sleep can be full (six hours or more). The other bars drain as the day goes
// on, and each glass, meal, snack or vitamin tops its bar back up.

import { parseDateKey, toDateKey } from './recurrence.js';

// When a new needs day begins.
export const DAY_START_MINUTE = 4 * 60;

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
export const MEALS = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'dinner', label: 'Dinner' },
];
// Snacks can be logged up to MAX_SNACKS a day. The first SNACKS_OK each top
// Nutrition up a little; every one after that takes SNACK_PENALTY off it for
// the rest of the day, however well the meals went, so ten snacks empty it.
export const MAX_SNACKS = 10;
export const SNACKS_OK = 5;
const SNACK_TOP_UP = 0.1;
const SNACK_PENALTY = 0.2;

// When the day counts from if no sleep was logged and nothing was logged earlier.
export const DEFAULT_WAKE_MINUTE = 7 * 60;
// From here on the avatar looks sleepy whatever else is going on.
export const LATE_MINUTE = 22 * 60 + 30;
// Vitamins still missing after this read as "still to take".
const VITAMIN_DEADLINE_MINUTE = 12 * 60;

// Bars that start low each morning, drain by the hour, and fill by entry.
// Roughly: six glasses spread over the day keep Hydration green, and
// breakfast, lunch and dinner keep Nutrition there.
const DRAINING = {
  hydration: { start: 0.1, drainPerHour: 0.06 },
  nutrition: { start: 0.2, drainPerHour: 0.07 },
};
const PER_GLASS = 0.25;
const PER_MEAL = 0.5;
// Sleep: 2 h or less is empty, 8 h is full, so 6 h lands right on green. It
// holds all day (six hours keeps it green); evening tiredness shows in the
// avatar's eyes instead (see LATE_MINUTE). Past OVERSLEEP_HOURS it drops
// again, a fifth per extra hour: 11 h is 0.8, 12 h is 0.6.
const SLEEP_EMPTY_HOURS = 2;
const SLEEP_FULL_HOURS = 8;
export const OVERSLEEP_HOURS = 10;
const OVERSLEEP_DROP_PER_HOUR = 0.2;
// Fitness is full right after a session and empty three days later, so it
// carries over midnight instead of resetting.
export const FITNESS_DRAIN_HOURS = 72;
export const FITNESS_LOOKBACK_DAYS = Math.ceil(FITNESS_DRAIN_HOURS / 24);

export const NEED_KEYS = ['sleep', 'hydration', 'nutrition', 'fitness', 'vitamins'];
// The mood is worked out from these alone, so skipping the gym or the
// vitamins never keeps anyone from green. Fitness and Vitamins are the extra
// mile: with every bar green the mood goes Super.
export const ESSENTIAL_KEYS = ['sleep', 'hydration', 'nutrition'];

// Bands for single bars and for the mood.
export const MOOD_BANDS = [
  { key: 'content', min: 0.66, label: 'Content' },
  { key: 'fine', min: 0.4, label: 'Fine' },
  { key: 'uneasy', min: 0.2, label: 'Uneasy' },
  { key: 'miserable', min: -Infinity, label: 'Miserable' },
];
// Above Content, for the mood only: Content, and every bar green too.
export const SUPER_MOOD = { key: 'super', label: 'Super' };
const GREEN_AT = MOOD_BANDS[0].min;
// One essential in the red keeps the mood at Uneasy at best, however good
// the others are.
const RED_BELOW = MOOD_BANDS[2].min;
const UNEASY = MOOD_BANDS[2];
// Finishing every chore of the day lifts the mood on top of the needs.
export const CHORES_DONE_BONUS = 0.12;

export function emptyLog() {
  return {
    sleepHours: null,
    wokeAt: null,
    water: [],
    meals: {},
    snacks: [],
    gym: [],
    vitamins: {},
  };
}

// Fills in anything a stored log is missing, so the code below never has to.
export function normalizeLog(log) {
  return { ...emptyLog(), ...(log ?? {}) };
}

const clamp = (value) => Math.min(1, Math.max(0, value));

// The needs day `date` falls in, and its minute in that day: before 04:00 it
// is still the day before, at 24:00 plus the time.
export function needsDay(date) {
  const minute = date.getHours() * 60 + date.getMinutes();
  if (minute >= DAY_START_MINUTE) return { dateKey: toDateKey(date), minute };
  const dayBefore = new Date(date);
  dayBefore.setDate(dayBefore.getDate() - 1);
  return { dateKey: toDateKey(dayBefore), minute: minute + 24 * 60 };
}

export function bandFor(level) {
  return MOOD_BANDS.find((band) => level >= band.min);
}

// When today started: the logged wake-up time, unless something was logged
// even earlier.
export function wakeMinute(log) {
  const entries = [...log.water, ...Object.values(log.meals), ...log.snacks, ...log.gym, ...Object.values(log.vitamins)];
  return Math.min(log.wokeAt ?? DEFAULT_WAKE_MINUTE, ...entries);
}

// Walks a draining bar from wake-up to now: it drains between entries
// (never below empty) and each entry, { at, amount }, tops it up (never above
// full).
function drainingLevel({ start, drainPerHour }, entries, wake, now) {
  let level = start;
  let at = wake;
  const passTime = (until) => {
    level = clamp(level - (drainPerHour * Math.max(0, until - at)) / 60);
  };
  for (const entry of entries.filter((e) => e.at <= now).sort((a, b) => a.at - b.at)) {
    const time = Math.max(entry.at, wake);
    passTime(time);
    level = clamp(level + entry.amount);
    at = time;
  }
  passTime(now);
  return level;
}

function sleepLevel(hours) {
  if (hours === null) return 0;
  if (hours > OVERSLEEP_HOURS) return clamp(1 - OVERSLEEP_DROP_PER_HOUR * (hours - OVERSLEEP_HOURS));
  return clamp((hours - SLEEP_EMPTY_HOURS) / (SLEEP_FULL_HOURS - SLEEP_EMPTY_HOURS));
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

// Every need's level for `todayKey` at `now` (its minute, see needsDay), plus
// the plain facts behind them for showing next to the bars.
export function computeNeeds(days, todayKey, now) {
  const log = normalizeLog(days[todayKey]);
  const wake = wakeMinute(log);
  const water = log.water.filter((m) => m <= now);
  const mealsHad = MEALS.map((meal) => meal.key).filter((key) => log.meals[key] !== undefined && log.meals[key] <= now);
  const snacks = log.snacks.filter((m) => m <= now).sort((a, b) => a - b);
  const extraSnacks = Math.max(0, snacks.length - SNACKS_OK);
  const vitaminsTaken = Object.entries(log.vitamins)
    .filter(([key, m]) => m <= now && VITAMINS.some((v) => v.key === key))
    .map(([key]) => key);
  const gymHoursAgo = hoursSinceGym(days, todayKey, now);
  const nutritionEntries = [
    ...mealsHad.map((key) => ({ at: log.meals[key], amount: PER_MEAL })),
    ...snacks.slice(0, SNACKS_OK).map((at) => ({ at, amount: SNACK_TOP_UP })),
  ];
  const nutrition = drainingLevel(DRAINING.nutrition, nutritionEntries, wake, now) - SNACK_PENALTY * extraSnacks;

  const levels = {
    sleep: sleepLevel(log.sleepHours),
    hydration: drainingLevel(DRAINING.hydration, water.map((at) => ({ at, amount: PER_GLASS })), wake, now),
    nutrition: clamp(nutrition),
    fitness: gymHoursAgo === null ? 0 : clamp(1 - gymHoursAgo / FITNESS_DRAIN_HOURS),
    vitamins: vitaminsTaken.length / VITAMINS.length,
  };

  return {
    levels,
    facts: {
      sleepHours: log.sleepHours,
      waterMl: water.length * WATER_GLASS_ML,
      mealsHad,
      snacks: snacks.length,
      tooManySnacks: extraSnacks > 0,
      gymToday: log.gym.some((m) => m <= now),
      gymHoursAgo,
      vitaminsTaken,
    },
  };
}

// The overall mood: the average essential need, lifted when the day's chores
// are done. A red essential caps it at Uneasy; Content with every bar green
// is Super, unless there were too many snacks today.
export function computeMood(levels, { choresAllDone = false, tooManySnacks = false } = {}) {
  const average = ESSENTIAL_KEYS.reduce((sum, key) => sum + levels[key], 0) / ESSENTIAL_KEYS.length;
  const score = clamp(average + (choresAllDone ? CHORES_DONE_BONUS : 0));

  let band = bandFor(score);
  if (ESSENTIAL_KEYS.some((key) => levels[key] < RED_BELOW) && band.min > UNEASY.min) band = UNEASY;
  if (band.key === 'content' && !tooManySnacks && NEED_KEYS.every((key) => levels[key] >= GREEN_AT)) band = SUPER_MOOD;
  return { score, band };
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
  else if (facts.sleepHours > OVERSLEEP_HOURS) add('overslept', 'Overslept', 'bad');
  else if (facts.sleepHours >= 6) add('rested', 'Well rested', 'good');
  else add('short-sleep', 'Short on sleep', 'bad');

  if (levels.hydration < 0.3) add('thirsty', 'Thirsty', 'bad');
  else if (levels.hydration >= 0.66) add('hydrated', 'Well hydrated', 'good');

  if (facts.tooManySnacks) add('too-many-snacks', 'Too many snacks', 'bad');
  else if (levels.nutrition < 0.3) add('hungry', 'Hungry', 'bad');
  else if (levels.nutrition >= 0.66) add('fed', 'Well fed', 'good');

  if (facts.gymToday) add('worked-out', 'Worked out today', 'good');
  else if (levels.fitness < 0.25) add('restless', 'Restless, no gym lately', 'bad');

  if (facts.vitaminsTaken.length === VITAMINS.length) add('vitamins-done', 'All vitamins taken', 'good');
  else if (now >= VITAMIN_DEADLINE_MINUTE) add('vitamins-due', 'Vitamins still to take', 'bad');

  if (choresAllDone) add('chores-done', 'Chores all done', 'good');
  if (now >= LATE_MINUTE) add('late', 'Getting late', 'neutral');

  return moodlets;
}

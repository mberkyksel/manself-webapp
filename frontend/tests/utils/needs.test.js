import { describe, expect, it } from 'vitest';
import {
  CHORES_DONE_BONUS,
  DEFAULT_WAKE_MINUTE,
  LATE_MINUTE,
  MAX_SNACKS,
  bandFor,
  computeMood,
  computeNeeds,
  emptyLog,
  isTired,
  moodletsFor,
  needsDay,
  wakeMinute,
} from '../../src/utils/needs.js';

const TODAY = '2026-11-27';
const YESTERDAY = '2026-11-26';
const at = (hour, minute = 0) => hour * 60 + minute;
const log = (fields) => ({ ...emptyLog(), ...fields });
const levelsAt = (days, now) => computeNeeds(days, TODAY, now).levels;

describe('a new day', () => {
  it("doesn't start green: after a good night everything but Sleep is low", () => {
    const needs = computeNeeds({ [TODAY]: log({ sleepHours: 7, wokeAt: at(7) }) }, TODAY, at(7, 30));
    const { levels } = needs;

    expect(bandFor(levels.sleep).key).toBe('content');
    for (const key of ['hydration', 'nutrition', 'fitness', 'vitamins']) {
      expect(levels[key], key).toBeLessThan(0.3);
    }
    expect(computeMood(levels).band.key).not.toBe('content');
    expect(moodletsFor(needs, at(7, 30)).map((m) => m.key)).toEqual(
      expect.arrayContaining(['rested', 'thirsty', 'hungry']),
    );
  });

  it('counts from 07:00 when no sleep is logged, or from an earlier entry', () => {
    expect(wakeMinute(emptyLog())).toBe(DEFAULT_WAKE_MINUTE);
    expect(wakeMinute(log({ wokeAt: at(9) }))).toBe(at(9));
    expect(wakeMinute(log({ wokeAt: at(9), water: [at(6, 30)] }))).toBe(at(6, 30));
  });

  it('works with a missing or partial log', () => {
    expect(computeNeeds({}, TODAY, at(12)).facts).toMatchObject({ sleepHours: null, waterMl: 0, mealsHad: [], snacks: 0, tooManySnacks: false });
    expect(computeNeeds({ [TODAY]: { sleepHours: 8 } }, TODAY, at(8)).levels.sleep).toBeGreaterThan(0.9);
  });
});

describe('the needs day', () => {
  it('turns over at 04:00, not midnight', () => {
    expect(needsDay(new Date(2026, 10, 27, 4, 0))).toEqual({ dateKey: TODAY, minute: at(4) });
    expect(needsDay(new Date(2026, 10, 27, 23, 59))).toEqual({ dateKey: TODAY, minute: at(23, 59) });
    expect(needsDay(new Date(2026, 10, 28, 0, 0))).toEqual({ dateKey: TODAY, minute: at(24) });
    expect(needsDay(new Date(2026, 10, 28, 1, 30))).toEqual({ dateKey: TODAY, minute: 1530 });
    expect(needsDay(new Date(2026, 10, 28, 3, 59))).toEqual({ dateKey: TODAY, minute: 1679 });
  });

  it('goes back across a month and a year', () => {
    expect(needsDay(new Date(2026, 11, 1, 2, 0))).toEqual({ dateKey: '2026-11-30', minute: at(26) });
    expect(needsDay(new Date(2027, 0, 1, 0, 30))).toEqual({ dateKey: '2026-12-31', minute: at(24, 30) });
  });

  it('counts a glass of water at 01:30 for the day before, and it is still late', () => {
    const days = { [TODAY]: log({ sleepHours: 7, wokeAt: at(7), water: [at(22), 1530] }) };
    const needs = computeNeeds(days, TODAY, 1530);
    expect(needs.facts.waterMl).toBe(500);
    expect(needs.levels.hydration).toBeCloseTo(0.25 + 0.25 - 0.06 * 3.5);
    expect(isTired(needs.levels, 1530)).toBe(true);
    expect(moodletsFor(needs, 1530).map((m) => m.key)).toContain('late');
  });

  it('carries a gym session after midnight into the next days', () => {
    const lateSession = { [YESTERDAY]: log({ gym: [at(24, 30)] }) };
    expect(computeNeeds(lateSession, TODAY, at(8, 30)).facts.gymHoursAgo).toBeCloseTo(8);
  });
});

describe('Sleep', () => {
  const sleepAfter = (hours, now = at(7)) =>
    levelsAt({ [TODAY]: log({ sleepHours: hours, wokeAt: at(7) }) }, now).sleep;

  it('is green from six hours and not below', () => {
    expect(bandFor(sleepAfter(6)).key).toBe('content');
    expect(bandFor(sleepAfter(5.5)).key).not.toBe('content');
    expect(sleepAfter(8)).toBe(1);
    expect(sleepAfter(2)).toBe(0);
  });

  it('is empty when not logged', () => {
    expect(levelsAt({}, at(10)).sleep).toBe(0);
  });

  it('holds all day, so six hours stays green into the evening', () => {
    expect(bandFor(sleepAfter(6, at(22))).key).toBe('content');
  });

  it('drops again past ten hours, a fifth per extra hour', () => {
    expect(sleepAfter(10)).toBe(1);
    expect(sleepAfter(10.5)).toBeCloseTo(0.9);
    expect(sleepAfter(11)).toBeCloseTo(0.8);
    expect(sleepAfter(12)).toBeCloseTo(0.6);
    expect(bandFor(sleepAfter(12)).key).toBe('fine');
  });
});

describe('Hydration and Nutrition', () => {
  it('fill by entry and drain by the hour', () => {
    const days = { [TODAY]: log({ wokeAt: at(7), water: [at(7)] }) };
    expect(levelsAt(days, at(7)).hydration).toBeCloseTo(0.35);
    expect(levelsAt(days, at(12)).hydration).toBeCloseTo(0.35 - 0.06 * 5);
  });

  it('never go below empty or above full', () => {
    expect(levelsAt({ [TODAY]: log({ wokeAt: at(7) }) }, at(23)).hydration).toBe(0);
    const flood = { [TODAY]: log({ wokeAt: at(7), water: Array(8).fill(at(8)) }) };
    expect(levelsAt(flood, at(8)).hydration).toBe(1);
  });

  it('six glasses spread over the day end it green', () => {
    const water = [at(7, 30), at(9, 30), at(12), at(14, 30), at(17), at(19, 30)];
    const days = { [TODAY]: log({ wokeAt: at(7), water }) };
    expect(bandFor(levelsAt(days, at(20)).hydration).key).toBe('content');
  });

  it('ignores entries later than now', () => {
    const days = { [TODAY]: log({ wokeAt: at(7), meals: { lunch: at(13) }, snacks: [at(12, 30)] }) };
    expect(levelsAt(days, at(12)).nutrition).toBeLessThan(0.2);
    expect(computeNeeds(days, TODAY, at(12)).facts).toMatchObject({ mealsHad: [], snacks: 0 });
  });
});

describe('meals and snacks', () => {
  const MEALS_SPREAD = { breakfast: at(8), lunch: at(13), dinner: at(19) };
  const day = (fields) => ({ [TODAY]: log({ sleepHours: 8, wokeAt: at(7), ...fields }) });
  // Every snack at 16:00, after lunch.
  const snacks = (count) => Array(count).fill(at(16));

  it('breakfast, lunch and dinner keep Nutrition green through the evening', () => {
    expect(bandFor(levelsAt(day({ meals: MEALS_SPREAD }), at(20)).nutrition).key).toBe('content');
    expect(computeNeeds(day({ meals: MEALS_SPREAD }), TODAY, at(20)).facts.mealsHad).toEqual(['breakfast', 'lunch', 'dinner']);
  });

  it('counts only the meals already had, in breakfast, lunch, dinner order', () => {
    const facts = computeNeeds(day({ meals: { dinner: at(19), breakfast: at(8) } }), TODAY, at(12)).facts;
    expect(facts.mealsHad).toEqual(['breakfast']);
  });

  it('tops Nutrition up a little for each of the first five snacks', () => {
    const without = levelsAt(day({ meals: { breakfast: at(8) } }), at(16)).nutrition;
    const withTwo = levelsAt(day({ meals: { breakfast: at(8) }, snacks: snacks(2) }), at(16)).nutrition;
    expect(withTwo - without).toBeCloseTo(0.2);
    expect(computeNeeds(day({ snacks: snacks(5) }), TODAY, at(16)).facts.tooManySnacks).toBe(false);
  });

  it('takes a fifth off Nutrition for every snack past the fifth, so ten empty it', () => {
    const nutrition = (count) => levelsAt(day({ meals: MEALS_SPREAD, snacks: snacks(count) }), at(20)).nutrition;
    const five = nutrition(5);
    expect(nutrition(6)).toBeCloseTo(five - 0.2);
    expect(nutrition(8)).toBeCloseTo(five - 0.6);
    expect(nutrition(MAX_SNACKS)).toBe(0);
  });

  it('keeps the penalty for the rest of the day, whatever is eaten after', () => {
    const morningSnacks = (count) => day({ meals: { lunch: at(13), dinner: at(19) }, snacks: Array(count).fill(at(10)) });
    expect(levelsAt(morningSnacks(8), at(20)).nutrition).toBeCloseTo(levelsAt(morningSnacks(5), at(20)).nutrition - 0.6);
  });

  // The reported bug: twenty meals and the critter was still happy.
  it('makes the mood unhappy with ten snacks, however good the rest of the day is', () => {
    const needs = computeNeeds(day({ meals: MEALS_SPREAD, snacks: snacks(MAX_SNACKS), water: Array(6).fill(at(19)) }), TODAY, at(20));
    expect(bandFor(needs.levels.hydration).key).toBe('content');
    expect(computeMood(needs.levels, { choresAllDone: true }).band.key).toBe('uneasy');
    const moodlets = moodletsFor(needs, at(20)).map((m) => m.key);
    expect(moodlets).toContain('too-many-snacks');
    expect(moodlets).not.toContain('fed');
  });

  it('lowers the mood a step at a time from the sixth snack on', () => {
    const mood = (count) =>
      computeMood(levelsAt(day({ meals: MEALS_SPREAD, snacks: snacks(count), water: Array(6).fill(at(19)) }), at(20))).score;
    expect(mood(5)).toBeGreaterThanOrEqual(mood(0));
    expect(mood(6)).toBeLessThan(mood(5));
    // The sixth already costs Super, even while every bar is still green.
    const sixth = computeNeeds(day({ meals: MEALS_SPREAD, snacks: snacks(6), water: Array(6).fill(at(19)), gym: [at(18)], vitamins: { A: 1, B: 1, C: 1, D: 1, K: 1, omega3: 1 } }), TODAY, at(20));
    expect(computeMood(sixth.levels).band.key).toBe('super');
    expect(computeMood(sixth.levels, { tooManySnacks: sixth.facts.tooManySnacks }).band.key).toBe('content');
    expect(mood(7)).toBeLessThan(mood(6));
  });
});

describe('Fitness', () => {
  it('is full right after the gym and empties over three days, across midnight', () => {
    expect(levelsAt({ [TODAY]: log({ gym: [at(9)] }) }, at(9))).toMatchObject({ fitness: 1 });
    const yesterdayEvening = { [YESTERDAY]: log({ gym: [at(18)] }) };
    expect(levelsAt(yesterdayEvening, at(7)).fitness).toBeCloseTo(1 - 13 / 72);
    expect(computeNeeds(yesterdayEvening, TODAY, at(7)).facts.gymHoursAgo).toBeCloseTo(13);
  });

  it('is empty with no session in the last three days', () => {
    expect(levelsAt({ '2026-11-23': log({ gym: [at(18)] }) }, at(19)).fitness).toBe(0);
    expect(computeNeeds({}, TODAY, at(12)).facts.gymHoursAgo).toBeNull();
  });

  it("doesn't count a session logged later today", () => {
    expect(levelsAt({ [TODAY]: log({ gym: [at(18)] }) }, at(12)).fitness).toBe(0);
  });
});

describe('Vitamins', () => {
  it('fills a sixth per vitamin and ignores ones it does not know', () => {
    const days = { [TODAY]: log({ vitamins: { A: at(8), D: at(8), E: at(8) } }) };
    const needs = computeNeeds(days, TODAY, at(9));
    expect(needs.levels.vitamins).toBeCloseTo(2 / 6);
    expect(needs.facts.vitaminsTaken.sort()).toEqual(['A', 'D']);
  });
});

describe('mood', () => {
  const levels = (value, extra = {}) => ({
    sleep: value,
    hydration: value,
    nutrition: value,
    fitness: value,
    vitamins: value,
    ...extra,
  });

  it('is the average essential need, in four bands', () => {
    expect(computeMood(levels(0.7, { fitness: 0 })).band.key).toBe('content');
    expect(computeMood(levels(0.5)).band.key).toBe('fine');
    expect(computeMood(levels(0.25)).band.key).toBe('uneasy');
    expect(computeMood(levels(0.1)).band.key).toBe('miserable');
  });

  it('can be green with no gym and no vitamins', () => {
    expect(computeMood(levels(0.8, { fitness: 0, vitamins: 0 })).band.key).toBe('content');
  });

  it('stays Uneasy at best while one essential is in the red', () => {
    const band = (extra) => computeMood(levels(1, extra), { choresAllDone: true }).band.key;
    expect(band({ hydration: 0.15 })).toBe('uneasy');
    expect(band({ nutrition: 0.19 })).toBe('uneasy');
    expect(band({ sleep: 0 })).toBe('uneasy');
    expect(band({ hydration: 0.2 })).toBe('content');
    // Fitness and Vitamins in the red don't cap it.
    expect(band({ fitness: 0, vitamins: 0 })).toBe('content');
    // And it never lifts a worse mood up to Uneasy.
    expect(computeMood(levels(0.1)).band.key).toBe('miserable');
  });

  it('is Super only when the mood is green and every bar is too', () => {
    expect(computeMood(levels(0.9)).band.key).toBe('super');
    expect(computeMood(levels(0.9, { vitamins: 4 / 6 })).band.key).toBe('super');
    expect(computeMood(levels(0.9, { vitamins: 3 / 6 })).band.key).toBe('content');
    expect(computeMood(levels(0.9, { fitness: 0.5 })).band.key).toBe('content');
    // Right on the green line counts.
    expect(computeMood(levels(0.66)).band.key).toBe('super');
    expect(computeMood(levels(0.9), { tooManySnacks: true }).band.key).toBe('content');
  });

  it('gets a lift when all chores are done', () => {
    const { score } = computeMood(levels(0.6), { choresAllDone: true });
    expect(score).toBeCloseTo(0.6 + CHORES_DONE_BONUS);
    expect(computeMood(levels(1), { choresAllDone: true }).score).toBe(1);
  });

  it('is tired when Sleep is low or it is late', () => {
    expect(isTired(levels(0.3), at(12))).toBe(true);
    expect(isTired(levels(0.9), at(12))).toBe(false);
    expect(isTired(levels(0.9), LATE_MINUTE)).toBe(true);
  });
});

describe('moodlets', () => {
  const keysFor = (days, now, options) => moodletsFor(computeNeeds(days, TODAY, now), now, options).map((m) => m.key);

  it('nags about vitamins only from noon', () => {
    expect(keysFor({}, at(11, 59))).not.toContain('vitamins-due');
    expect(keysFor({}, at(12))).toContain('vitamins-due');
  });

  it('praises a full set of vitamins, a workout and finished chores', () => {
    const vitamins = { A: 1, B: 1, C: 1, D: 1, K: 1, omega3: 1 };
    const keys = keysFor({ [TODAY]: log({ vitamins, gym: [at(8)] }) }, at(13), { choresAllDone: true });
    expect(keys).toEqual(expect.arrayContaining(['vitamins-done', 'worked-out', 'chores-done']));
  });

  it('says when sleep is short, too long, unlogged, or it is getting late', () => {
    expect(keysFor({ [TODAY]: log({ sleepHours: 5 }) }, at(9))).toContain('short-sleep');
    expect(keysFor({ [TODAY]: log({ sleepHours: 10 }) }, at(9))).toContain('rested');
    expect(keysFor({ [TODAY]: log({ sleepHours: 10.5 }) }, at(9))).toEqual(expect.arrayContaining(['overslept']));
    expect(keysFor({ [TODAY]: log({ sleepHours: 10.5 }) }, at(9))).not.toContain('rested');
    expect(keysFor({}, at(9))).toContain('sleep-unlogged');
    expect(keysFor({}, LATE_MINUTE)).toContain('late');
  });
});

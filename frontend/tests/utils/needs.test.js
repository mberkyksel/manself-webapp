import { describe, expect, it } from 'vitest';
import {
  CHORES_DONE_BONUS,
  DEFAULT_WAKE_MINUTE,
  LATE_MINUTE,
  bandFor,
  computeMood,
  computeNeeds,
  emptyLog,
  isTired,
  moodletsFor,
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
    expect(moodletsFor(needs, at(7, 30)).map((m) => m.key)).toEqual(expect.arrayContaining(['rested', 'thirsty', 'hungry']));
  });

  it('counts from 07:00 when no sleep is logged, or from an earlier entry', () => {
    expect(wakeMinute(emptyLog())).toBe(DEFAULT_WAKE_MINUTE);
    expect(wakeMinute(log({ wokeAt: at(9) }))).toBe(at(9));
    expect(wakeMinute(log({ wokeAt: at(9), water: [at(6, 30)] }))).toBe(at(6, 30));
  });

  it('works with a missing or partial log', () => {
    expect(computeNeeds({}, TODAY, at(12)).facts).toMatchObject({ sleepHours: null, waterMl: 0, meals: 0 });
    expect(computeNeeds({ [TODAY]: { sleepHours: 8 } }, TODAY, at(8)).levels.sleep).toBeGreaterThan(0.9);
  });
});

describe('Sleep', () => {
  const sleepAfter = (hours, now = at(7)) => levelsAt({ [TODAY]: log({ sleepHours: hours, wokeAt: at(7) }) }, now).sleep;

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
    const days = { [TODAY]: log({ wokeAt: at(7), meals: [at(13)] }) };
    expect(levelsAt(days, at(12)).nutrition).toBeLessThan(0.2);
    expect(computeNeeds(days, TODAY, at(12)).facts.meals).toBe(0);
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
  const levels = (value) => ({ sleep: value, hydration: value, nutrition: value, fitness: value, vitamins: value });

  it('is the average need, in four bands', () => {
    expect(computeMood(levels(0.7)).band.key).toBe('content');
    expect(computeMood(levels(0.5)).band.key).toBe('fine');
    expect(computeMood(levels(0.25)).band.key).toBe('uneasy');
    expect(computeMood(levels(0.1)).band.key).toBe('miserable');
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

  it('says when sleep is short, unlogged, or it is getting late', () => {
    expect(keysFor({ [TODAY]: log({ sleepHours: 5 }) }, at(9))).toContain('short-sleep');
    expect(keysFor({}, at(9))).toContain('sleep-unlogged');
    expect(keysFor({}, LATE_MINUTE)).toContain('late');
  });
});

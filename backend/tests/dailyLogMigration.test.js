import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { models, resetDatabase, closeDatabase } from './helpers.js';
import { up, down } from '../src/migrations/20261205120000-split-meals-into-meals-and-snacks.js';

const { sequelize } = models;

// Runs the meals migration over a log stored the old way and returns what it became.
async function migrate(data, step = up) {
  const user = await models.User.create({ name: 'Old Logs', email: 'old@example.test', passwordHash: 'x', timezone: 'UTC' });
  const row = await models.DailyLog.create({ userId: user.id, dateKey: '2026-11-27', data });
  await step(sequelize.getQueryInterface());
  await row.reload();
  return row.data;
}

before(resetDatabase);
beforeEach(resetDatabase);
after(closeDatabase);

describe('meals migration', () => {
  it('turns the first three meals into breakfast, lunch and dinner, in time order', async () => {
    const data = await migrate({ sleepHours: 7, water: [450], meals: [1140, 480, 750], gym: [], vitamins: { D: 480 } });
    assert.deepEqual(data, {
      sleepHours: 7,
      water: [450],
      meals: { breakfast: 480, lunch: 750, dinner: 1140 },
      snacks: [],
      gym: [],
      vitamins: { D: 480 },
    });
  });

  it('makes any meal past the third a snack, keeping at most ten', async () => {
    const twenty = Array.from({ length: 20 }, (_, i) => 480 + i * 10);
    const data = await migrate({ meals: twenty });
    assert.deepEqual(data.meals, { breakfast: 480, lunch: 490, dinner: 500 });
    assert.deepEqual(data.snacks, twenty.slice(3, 13));
  });

  it('leaves a day with fewer meals with only those', async () => {
    assert.deepEqual((await migrate({ meals: [480] })).meals, { breakfast: 480 });
  });

  it('can be undone, putting meals and snacks back into one list', async () => {
    const data = await migrate({ meals: { breakfast: 480, dinner: 1140 }, snacks: [900] }, down);
    assert.deepEqual(data, { meals: [480, 900, 1140] });
  });
});

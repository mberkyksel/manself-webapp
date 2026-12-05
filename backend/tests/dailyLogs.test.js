import { describe, it, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, models, resetDatabase, closeDatabase } from './helpers.js';

const PASSWORD = 'correct-horse-1';
const auth = (token) => ({ Authorization: `Bearer ${token}` });

async function registerUser(email) {
  const res = await request(app).post('/api/auth/register').send({ name: 'Log Tester', email, password: PASSWORD });
  assert.equal(res.status, 201);
  return res.body.token;
}

const getLogs = (token, from, to) => request(app).get('/api/daily-logs').query({ from, to }).set(auth(token));
const saveLog = (token, dateKey, body) => request(app).put(`/api/daily-logs/${dateKey}`).set(auth(token)).send(body);

const EMPTY = { sleepHours: null, wokeAt: null, water: [], meals: {}, snacks: [], gym: [], vitamins: {} };
const SAMPLE = {
  sleepHours: 7.5,
  wokeAt: 420,
  water: [450, 600],
  meals: { breakfast: 480, dinner: 1140 },
  snacks: [930],
  gym: [1110],
  vitamins: { A: 480, omega3: 485 },
};

before(resetDatabase);
beforeEach(resetDatabase);
after(closeDatabase);

describe('daily logs API', () => {
  it('needs a login', async () => {
    assert.equal((await request(app).get('/api/daily-logs').query({ from: '2026-11-01', to: '2026-11-02' })).status, 401);
    assert.equal((await request(app).put('/api/daily-logs/2026-11-01').send(SAMPLE)).status, 401);
  });

  it('gives a new user no days at all', async () => {
    const token = await registerUser('new@example.test');
    const res = await getLogs(token, '2026-11-01', '2026-11-30');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body, { days: {} });
  });

  it('saves a day, returns it in a range, and a later save replaces it', async () => {
    const token = await registerUser('a@example.test');

    const saved = await saveLog(token, '2026-11-27', SAMPLE);
    assert.equal(saved.status, 200);
    assert.deepEqual(saved.body, SAMPLE);
    await saveLog(token, '2026-11-25', { sleepHours: 6 });

    const { days } = (await getLogs(token, '2026-11-24', '2026-11-27')).body;
    assert.deepEqual(Object.keys(days), ['2026-11-25', '2026-11-27'], 'only days with a log, oldest first');
    assert.deepEqual(days['2026-11-27'], SAMPLE);
    assert.deepEqual(days['2026-11-25'], { ...EMPTY, sleepHours: 6 }, 'missing fields are filled in');

    await saveLog(token, '2026-11-27', { ...EMPTY, water: [500] });
    assert.deepEqual((await getLogs(token, '2026-11-27', '2026-11-27')).body.days['2026-11-27'], { ...EMPTY, water: [500] });
    assert.equal(await models.DailyLog.count(), 2, 'still one row per day');
  });

  it('only returns days inside the range', async () => {
    const token = await registerUser('range@example.test');
    for (const day of ['2026-10-31', '2026-11-01', '2026-11-30', '2026-12-01']) await saveLog(token, day, SAMPLE);
    const { days } = (await getLogs(token, '2026-11-01', '2026-11-30')).body;
    assert.deepEqual(Object.keys(days), ['2026-11-01', '2026-11-30']);
  });

  it('keeps each user\'s logs to themselves', async () => {
    const alice = await registerUser('alice@example.test');
    const bob = await registerUser('bob@example.test');
    await saveLog(alice, '2026-11-27', SAMPLE);
    await saveLog(bob, '2026-11-27', { sleepHours: 4 });

    assert.deepEqual((await getLogs(alice, '2026-11-27', '2026-11-27')).body.days['2026-11-27'], SAMPLE);
    assert.equal((await getLogs(bob, '2026-11-27', '2026-11-27')).body.days['2026-11-27'].sleepHours, 4);
  });

  it('deletes the logs along with the account', async () => {
    const token = await registerUser('gone@example.test');
    await saveLog(token, '2026-11-27', SAMPLE);
    const res = await request(app).delete('/api/auth/account').set(auth(token)).send({ currentPassword: PASSWORD });
    assert.equal(res.status, 204);
    assert.equal(await models.DailyLog.count(), 0);
  });

  describe('range validation', () => {
    const cases = {
      'a missing from': [undefined, '2026-11-02'],
      'a date that does not exist': ['2026-02-30', '2026-03-01'],
      'from after to': ['2026-11-02', '2026-11-01'],
      'more than a year': ['2025-01-01', '2026-01-02'],
    };
    for (const [name, [from, to]] of Object.entries(cases)) {
      it(`rejects ${name}`, async () => {
        const token = await registerUser('r@example.test');
        assert.equal((await getLogs(token, from, to)).status, 400);
      });
    }

    it('accepts a whole leap year', async () => {
      const token = await registerUser('year@example.test');
      assert.equal((await getLogs(token, '2024-01-01', '2024-12-31')).status, 200);
    });
  });

  describe('log validation', () => {
    const cases = {
      'a body that is not an object': ['nope'],
      'sleep that is not in half hours': [{ sleepHours: 7.3 }],
      'negative sleep': [{ sleepHours: -1 }],
      'more sleep than a day allows': [{ sleepHours: 17 }],
      'a time past 03:59 the next morning': [{ wokeAt: 1680 }],
      'a glass of water past 03:59 the next morning': [{ water: [1680] }],
      'water that is not a list': [{ water: 3 }],
      'meals as a plain list (the old format)': [{ meals: [480] }],
      'an unknown meal': [{ meals: { brunch: 600 } }],
      'a meal time that is not a whole minute': [{ meals: { lunch: 750.5 } }],
      'more than ten snacks': [{ snacks: Array(11).fill(900) }],
      'too many glasses of water': [{ water: Array(41).fill(600) }],
      'an unknown vitamin': [{ vitamins: { E: 480 } }],
      'a vitamin without a time': [{ vitamins: { A: true } }],
    };
    for (const [name, [body]] of Object.entries(cases)) {
      it(`rejects ${name}`, async () => {
        const token = await registerUser('v@example.test');
        assert.equal((await saveLog(token, '2026-11-27', body)).status, 400);
        assert.deepEqual((await getLogs(token, '2026-11-27', '2026-11-27')).body.days, {}, 'nothing was stored');
      });
    }

    it('rejects a date in the path that is not a date', async () => {
      const token = await registerUser('p@example.test');
      assert.equal((await saveLog(token, 'today', SAMPLE)).status, 400);
    });

    it('takes times after midnight up to 03:59, which still belong to the day', async () => {
      const token = await registerUser('late@example.test');
      const late = { ...EMPTY, water: [1440, 1530, 1679], vitamins: { D: 1679 } };
      const res = await saveLog(token, '2026-11-27', late);
      assert.equal(res.status, 200);
      assert.deepEqual(res.body, late);
    });

    it('drops unknown keys', async () => {
      const token = await registerUser('extra@example.test');
      const res = await saveLog(token, '2026-11-27', { ...SAMPLE, mood: 'great' });
      assert.deepEqual(res.body, SAMPLE);
    });
  });
});

describe('demo daily logs', () => {
  it('seeds yesterday and today relative to the browser\'s today, and resets them on the next demo login', async () => {
    const first = await request(app).post('/api/auth/demo').send({ today: '2026-11-27' });
    assert.equal(first.status, 200);
    const { days } = (await getLogs(first.body.token, '2026-11-20', '2026-11-30')).body;
    assert.deepEqual(Object.keys(days), ['2026-11-26', '2026-11-27']);
    assert.equal(days['2026-11-26'].gym.length, 1, 'gym yesterday, so Fitness starts part-full');
    assert.equal(days['2026-11-27'].sleepHours, 7);

    await saveLog(first.body.token, '2026-11-27', EMPTY);
    const second = await request(app).post('/api/auth/demo').send({ today: '2026-11-27' });
    const again = (await getLogs(second.body.token, '2026-11-27', '2026-11-27')).body.days['2026-11-27'];
    assert.equal(again.sleepHours, 7);
  });
});

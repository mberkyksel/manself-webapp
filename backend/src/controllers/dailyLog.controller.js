import { Op } from 'sequelize';
import { DailyLog } from '../models/index.js';

// One day's log. Times are minutes since that day's midnight in the user's
// own day, the same way chores are keyed by the browser's date. A needs day
// runs until 03:59 the next morning, so times go up to 27:59 (minute 1679):
// 01:30 after midnight is 1530.
//   sleepHours  hours slept the night before, in half hours, or null
//   wokeAt      when the sleep was logged, or null
//   water       one entry per 250 ml glass
//   meals       { breakfast, lunch, dinner }: when each was had, absent if not
//   snacks      one entry per snack, at most 10
//   gym         one entry per session
//   vitamins    { A, B, C, D, K, omega3 }: when each was taken, absent if not
export const EMPTY_DAILY_LOG = { sleepHours: null, wokeAt: null, water: [], meals: {}, snacks: [], gym: [], vitamins: {} };

export const MEALS = ['breakfast', 'lunch', 'dinner'];
export const VITAMINS = ['A', 'B', 'C', 'D', 'K', 'omega3'];
const LIST_LIMITS = { water: 40, snacks: 10, gym: 10 };
const MAX_SLEEP_HOURS = 16;
// A year at a time (a leap year included, both ends counted) is plenty for
// any history view and keeps one request bounded.
const MAX_RANGE_DAYS = 366;

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const LAST_MINUTE = 28 * 60 - 1;

function isMinute(value) {
  return Number.isInteger(value) && value >= 0 && value <= LAST_MINUTE;
}

// A real calendar date in YYYY-MM-DD form (rejects 2026-02-30).
export function isDateKey(value) {
  if (typeof value !== 'string' || !DATE_KEY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

// Checks a day's log and returns it with only the known keys (missing ones
// filled in), or an error message.
export function parseDailyLog(body) {
  if (!isPlainObject(body)) return { error: 'the log must be an object' };

  const sleepHours = body.sleepHours ?? null;
  if (sleepHours !== null && !(typeof sleepHours === 'number' && sleepHours >= 0 && sleepHours <= MAX_SLEEP_HOURS && Number.isInteger(sleepHours * 2))) {
    return { error: `sleepHours must be 0 to ${MAX_SLEEP_HOURS} in half hours, or null` };
  }
  const wokeAt = body.wokeAt ?? null;
  if (wokeAt !== null && !isMinute(wokeAt)) return { error: 'wokeAt must be a minute of the day, or null' };

  const value = { sleepHours, wokeAt };
  for (const [key, limit] of Object.entries(LIST_LIMITS)) {
    const list = body[key] ?? [];
    if (!Array.isArray(list) || !list.every(isMinute)) return { error: `${key} must be a list of minutes of the day` };
    if (list.length > limit) return { error: `too many ${key} entries (limit ${limit})` };
    value[key] = list;
  }

  const meals = body.meals ?? {};
  if (!isPlainObject(meals)) return { error: 'meals must be an object' };
  for (const [name, at] of Object.entries(meals)) {
    if (!MEALS.includes(name)) return { error: `unknown meal "${name}"` };
    if (!isMinute(at)) return { error: `${name} needs the minute it was had` };
  }
  value.meals = meals;

  const vitamins = body.vitamins ?? {};
  if (!isPlainObject(vitamins)) return { error: 'vitamins must be an object' };
  for (const [name, at] of Object.entries(vitamins)) {
    if (!VITAMINS.includes(name)) return { error: `unknown vitamin "${name}"` };
    if (!isMinute(at)) return { error: `vitamin ${name} needs the minute it was taken` };
  }
  value.vitamins = vitamins;

  return { value };
}

// GET /api/daily-logs?from=YYYY-MM-DD&to=YYYY-MM-DD → { days: { dateKey: log } }
// Days with nothing logged are left out.
export async function getDailyLogs(req, res, next) {
  try {
    const { from, to } = req.query;
    if (!isDateKey(from) || !isDateKey(to)) {
      return res.status(400).json({ error: { message: 'from and to must be YYYY-MM-DD dates' } });
    }
    const span = (Date.parse(to) - Date.parse(from)) / DAY_MS;
    if (span < 0) return res.status(400).json({ error: { message: 'from must not be after to' } });
    if (span + 1 > MAX_RANGE_DAYS) {
      return res.status(400).json({ error: { message: `ask for at most ${MAX_RANGE_DAYS} days at a time` } });
    }

    const rows = await DailyLog.findAll({
      where: { userId: req.user.id, dateKey: { [Op.between]: [from, to] } },
      order: [['dateKey', 'ASC']],
    });
    res.json({ days: Object.fromEntries(rows.map((row) => [row.dateKey, { ...EMPTY_DAILY_LOG, ...row.data }])) });
  } catch (err) {
    next(err);
  }
}

// PUT /api/daily-logs/:dateKey replaces that day's log.
export async function saveDailyLog(req, res, next) {
  try {
    const { dateKey } = req.params;
    if (!isDateKey(dateKey)) return res.status(400).json({ error: { message: 'the date must be YYYY-MM-DD' } });

    const { value, error } = parseDailyLog(req.body);
    if (error) return res.status(400).json({ error: { message: error } });

    // One statement (INSERT ... ON CONFLICT), so two saves of the same day
    // arriving together can't both try to create the row.
    await DailyLog.upsert({ userId: req.user.id, dateKey, data: value }, { conflictFields: ['user_id', 'date_key'] });

    res.json(value);
  } catch (err) {
    next(err);
  }
}

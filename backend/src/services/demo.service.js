import crypto from 'node:crypto';
import bcrypt from 'bcrypt';
import { sequelize } from '../config/database.js';
import { User, Board, Task, CalendarEvent, Note, ChoreState, DailyLog } from '../models/index.js';

export const DEMO_EMAIL = 'demo@manself.local';
export const DEMO_PASSWORD = 'demo-manself';

const DEMO_NAME = 'Alex';
const DEMO_TIMEZONE = 'Europe/Berlin';
// Weather city for when the browser won't share its location.
const DEMO_LOCATION = 'Berlin';
const SALT_ROUNDS = 10;

function dayAt(offset, hour = 0, minute = 0) {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute);
}

function dateOnly(offset) {
  const d = dayAt(offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Everything is relative to "today", so the demo always has something due
// today, something overdue, and events in the coming days no matter when it's
// (re)seeded - fixed dates would go stale within a day.
function buildTasks() {
  return [
    { title: 'Book dentist appointment', status: 'todo', priority: 'high', dueDate: dateOnly(-2), position: 1 },
    { title: 'Renew gym membership', status: 'todo', priority: 'medium', dueDate: dateOnly(0), position: 2 },
    {
      title: 'Plan weekend trip itinerary',
      description: 'Trains, the hostel booking, and a rainy-day backup plan.',
      status: 'todo',
      priority: 'medium',
      dueDate: dateOnly(3),
      position: 3,
    },
    { title: 'Read chapter 4 of the data book', status: 'todo', priority: 'low', dueDate: null, position: 4 },
    {
      title: 'Prepare Friday demo slides',
      description: 'Keep it to five slides and one live walkthrough.',
      status: 'in_progress',
      priority: 'high',
      dueDate: dateOnly(0),
      position: 1,
    },
    { title: 'Refactor the settings page', status: 'in_progress', priority: 'medium', dueDate: dateOnly(2), position: 2 },
    { title: 'Set up the CI pipeline', status: 'done', priority: 'low', dueDate: null, position: 1 },
    { title: 'Pay electricity bill', status: 'done', priority: 'medium', dueDate: dateOnly(-1), position: 2 },
  ];
}

function buildEvents(demoSlidesTaskId) {
  const allDay = (offset) => ({ startTime: dayAt(offset, 0, 0), endTime: dayAt(offset, 23, 59), allDay: true });
  const timed = (offset, [h1, m1], [h2, m2]) => ({
    startTime: dayAt(offset, h1, m1),
    endTime: dayAt(offset, h2, m2),
    allDay: false,
  });

  return [
    { title: 'Team standup', ...timed(0, [9, 0], [9, 15]) },
    { title: 'Demo rehearsal', ...timed(1, [15, 0], [16, 0]), taskId: demoSlidesTaskId },
    { title: 'Lunch with Anna', ...timed(2, [12, 30], [13, 30]) },
    { title: 'Rent due', ...allDay(4) },
    { title: 'Weekend trip', ...allDay(5) },
    { title: 'Sprint planning', ...timed(7, [9, 30], [10, 30]) },
  ];
}

// X is far past any real viewport on purpose: StickyNote clamps its on-screen
// position to the viewport, so this pins the pile to the right-hand edge at
// any screen width instead of covering the welcome message in the middle.
const NOTES = [
  { text: 'Welcome to manself! Jot things down here.', color: 'yellow', positionX: 9999, positionY: 340 },
  { text: 'Groceries: oat milk, eggs, basil', color: 'cyan', positionX: 9999, positionY: 450 },
  { text: 'Call mum on Sunday', color: 'green', positionX: 9999, positionY: 560 },
];

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/;

function toDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

// Chores are keyed by calendar day in the *visitor's* day, so the browser tells
// us what its "today" is; a missing or malformed value falls back to the server's.
export function resolveToday(today) {
  return typeof today === 'string' && DATE_KEY.test(today) && !Number.isNaN(Date.parse(today)) ? today : toDateKey(new Date());
}

// The demo's chores, relative to `today` like the rest of the sample data.
// Today is deliberately one chore short of done, so finishing the last one shows
// off the celebration. The weekly trash series only needs its rule here: the
// app fills in the upcoming occurrences itself when it loads them.
function buildChoreState(today) {
  const [y, m, d] = today.split('-').map(Number);
  const keyFor = (offset) => toDateKey(new Date(y, m - 1, d + offset));
  const chore = (type, { state = null, isDone = false } = {}) => ({
    id: crypto.randomUUID(),
    type,
    state,
    isDone,
    seriesId: null,
  });

  return {
    choresByDate: {
      [keyFor(0)]: [
        chore('sweep', { isDone: true }),
        chore('groceries', { isDone: true }),
        chore('laundry', { state: 'colors' }),
      ],
      [keyFor(1)]: [chore('plants')],
      [keyFor(2)]: [chore('mop')],
      [keyFor(3)]: [chore('meals', { state: 'prep' })],
    },
    recurringSeries: {
      [crypto.randomUUID()]: { type: 'trash', state: 'grey', recurrence: 'weekly', anchorDateKey: keyFor(2) },
    },
  };
}

// The demo's needs logs: a full day yesterday (including the gym, so Fitness
// starts part-full) and a morning's worth today. Times are minutes since
// midnight; anything later than the visitor's current time simply doesn't
// count yet, so the bars still make sense whenever the demo is opened.
function buildDailyLogs(today) {
  const [y, m, d] = today.split('-').map(Number);
  const at = (hour, minute = 0) => hour * 60 + minute;
  return [
    {
      dateKey: toDateKey(new Date(y, m - 1, d - 1)),
      data: {
        sleepHours: 7.5,
        wokeAt: at(7),
        water: [at(7, 30), at(9, 30), at(11), at(13), at(15, 30), at(18)],
        meals: { breakfast: at(8), lunch: at(12, 30), dinner: at(19) },
        snacks: [at(16)],
        gym: [at(18, 30)],
        vitamins: { A: at(8), B: at(8), C: at(8), D: at(8), K: at(8), omega3: at(8) },
      },
    },
    {
      dateKey: today,
      data: {
        sleepHours: 7,
        wokeAt: at(7),
        water: [at(7, 30)],
        meals: { breakfast: at(8) },
        snacks: [],
        gym: [],
        vitamins: { D: at(8) },
      },
    },
  ];
}

// Creates the demo account if it doesn't exist, restores its credentials
// (a visitor may have been poking at the profile), and replaces everything it
// owns with fresh sample data. Safe to call repeatedly.
export async function resetDemoAccount({ today } = {}) {
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, SALT_ROUNDS);

  return sequelize.transaction(async (transaction) => {
    const [user] = await User.findOrCreate({
      where: { email: DEMO_EMAIL },
      defaults: { name: DEMO_NAME, passwordHash, timezone: DEMO_TIMEZONE, location: DEMO_LOCATION },
      transaction,
    });
    await user.update(
      { name: DEMO_NAME, passwordHash, timezone: DEMO_TIMEZONE, location: DEMO_LOCATION },
      { transaction },
    );

    const where = { userId: user.id };
    await CalendarEvent.destroy({ where, transaction });
    await Task.destroy({ where, transaction });
    await Note.destroy({ where, transaction });
    await ChoreState.destroy({ where, transaction });
    await DailyLog.destroy({ where, transaction });
    await Board.destroy({ where, transaction });

    const board = await Board.create({ userId: user.id, name: 'My Board' }, { transaction });

    const tasks = await Task.bulkCreate(
      buildTasks().map((task) => ({ ...task, boardId: board.id, userId: user.id })),
      { transaction, returning: true }
    );
    const demoSlides = tasks.find((task) => task.title === 'Prepare Friday demo slides');

    await CalendarEvent.bulkCreate(
      buildEvents(demoSlides.id).map((event) => ({ ...event, userId: user.id })),
      { transaction }
    );

    await Note.bulkCreate(
      NOTES.map((note, index) => ({ ...note, zIndex: index + 1, userId: user.id })),
      { transaction }
    );

    const demoToday = resolveToday(today);
    await ChoreState.create({ userId: user.id, data: buildChoreState(demoToday) }, { transaction });
    await DailyLog.bulkCreate(
      buildDailyLogs(demoToday).map((log) => ({ ...log, userId: user.id })),
      { transaction }
    );

    return user;
  });
}

export function isDemoUser(user) {
  return user?.email === DEMO_EMAIL;
}

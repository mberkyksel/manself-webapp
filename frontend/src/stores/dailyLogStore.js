import { defineStore } from 'pinia';
import { dailyLogService } from '../services/dailyLogService.js';
import { useToast } from '../composables/useToast.js';
import { parseDateKey, toDateKey } from '../utils/recurrence.js';
import { FITNESS_LOOKBACK_DAYS, MAX_SNACKS, MEALS, VITAMINS, needsDay, normalizeLog } from '../utils/needs.js';

// What the user logged for their needs, by day, kept on the server per user.
// Works like the chore store: loaded after sign-in, saved a moment after the
// last change, dropped when the session ends.

const SAVE_DELAY_MS = 400;
const LIST_KINDS = ['water', 'snacks', 'gym'];
const LIST_LIMITS = { snacks: MAX_SNACKS };

let saveTimer = null;
// Days changed since they were last saved.
const dirtyDays = new Set();
// Bumped by every load() and reset(), so a response that arrives after the
// user signed out (or another sign-in began) is ignored instead of applied.
let generation = 0;

function addDays(dateKey, offset) {
  const date = parseDateKey(dateKey);
  date.setDate(date.getDate() + offset);
  return toDateKey(date);
}

export const useDailyLogStore = defineStore('dailyLog', {
  state: () => ({
    days: {},
    // False until the signed-in user's logs have been fetched; edits are
    // ignored until then, so a failed load can never overwrite a day on the
    // server with an empty one.
    loaded: false,
    loadFailed: false,
  }),

  actions: {
    // Today (the needs day, see needsDay) plus the days Fitness still remembers.
    async load(todayKey = needsDay(new Date()).dateKey) {
      const mine = ++generation;
      clearTimeout(saveTimer);
      saveTimer = null;
      dirtyDays.clear();
      this.loaded = false;
      this.loadFailed = false;

      try {
        const { days } = await dailyLogService.getRange(addDays(todayKey, -FITNESS_LOOKBACK_DAYS), todayKey);
        if (mine !== generation) return;
        this.days = days ?? {};
        this.loaded = true;
      } catch (err) {
        if (mine !== generation) return;
        console.error(err);
        this.loadFailed = true;
        useToast().error("Couldn't load your daily log. Reload the page to try again.", {
          key: 'daily-log-load-failed',
        });
      }
    },

    reset() {
      generation += 1;
      clearTimeout(saveTimer);
      saveTimer = null;
      dirtyDays.clear();
      this.days = {};
      this.loaded = false;
      this.loadFailed = false;
    },

    // Applies `change` to a copy of the day's log and schedules a save.
    edit(dateKey, change) {
      if (!this.loaded) return;
      const log = normalizeLog(this.days[dateKey]);
      change(log);
      this.days = { ...this.days, [dateKey]: log };
      dirtyDays.add(dateKey);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(() => this.flush(), SAVE_DELAY_MS);
    },

    async flush() {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (!this.loaded || dirtyDays.size === 0) return;

      const mine = generation;
      const pending = [...dirtyDays];
      dirtyDays.clear();
      const results = await Promise.allSettled(
        pending.map((dateKey) => dailyLogService.save(dateKey, this.days[dateKey])),
      );
      if (mine !== generation) return;

      const failed = pending.filter((_, i) => results[i].status === 'rejected');
      if (failed.length) {
        // Kept dirty, so the next change or flush tries them again.
        failed.forEach((dateKey) => dirtyDays.add(dateKey));
        results.filter((r) => r.status === 'rejected').forEach((r) => console.error(r.reason));
        useToast().error("Couldn't save your daily log. Recent changes may be lost if you close this page.", {
          key: 'daily-log-save-failed',
        });
      }
    },

    // Hours slept last night (null clears it). Logging it also marks when the
    // day started.
    setSleep(dateKey, hours, minute) {
      this.edit(dateKey, (log) => {
        log.sleepHours = hours;
        log.wokeAt = hours === null ? null : (log.wokeAt ?? minute);
      });
    },

    // One glass of water, one snack or one gym session, at `minute`.
    addEntry(dateKey, kind, minute) {
      if (!LIST_KINDS.includes(kind)) return;
      if (normalizeLog(this.days[dateKey])[kind].length >= (LIST_LIMITS[kind] ?? Infinity)) return;
      this.edit(dateKey, (log) => {
        log[kind] = [...log[kind], minute];
      });
    },

    // Takes back the most recent glass, snack or session (for a mis-tap).
    removeLastEntry(dateKey, kind) {
      if (!LIST_KINDS.includes(kind) || !normalizeLog(this.days[dateKey])[kind].length) return;
      this.edit(dateKey, (log) => {
        const latest = log[kind].indexOf(Math.max(...log[kind]));
        log[kind] = log[kind].filter((_, i) => i !== latest);
      });
    },

    // Breakfast, lunch or dinner: had (at `minute`) or not.
    toggleMeal(dateKey, key, minute) {
      if (!MEALS.some((m) => m.key === key)) return;
      this.edit(dateKey, (log) => {
        const { [key]: had, ...rest } = log.meals;
        log.meals = had === undefined ? { ...log.meals, [key]: minute } : rest;
      });
    },

    toggleVitamin(dateKey, key, minute) {
      if (!VITAMINS.some((v) => v.key === key)) return;
      this.edit(dateKey, (log) => {
        const { [key]: taken, ...rest } = log.vitamins;
        log.vitamins = taken === undefined ? { ...log.vitamins, [key]: minute } : rest;
      });
    },
  },
});

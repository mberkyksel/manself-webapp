import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

const service = vi.hoisted(() => ({ getRange: vi.fn(), save: vi.fn() }));
vi.mock('../../src/services/dailyLogService.js', () => ({ dailyLogService: service }));

const { useDailyLogStore } = await import('../../src/stores/dailyLogStore.js');
const { useToast } = await import('../../src/composables/useToast.js');

const TODAY = '2026-11-27';
const at = (hour, minute = 0) => hour * 60 + minute;

async function loadedStore(days = {}) {
  service.getRange.mockResolvedValueOnce({ days });
  const store = useDailyLogStore();
  await store.load(TODAY);
  return store;
}

beforeEach(() => {
  vi.useFakeTimers();
  service.getRange.mockReset();
  service.save.mockReset().mockResolvedValue({});
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('loading', () => {
  it('fetches today and the three days Fitness remembers', async () => {
    const store = await loadedStore({ '2026-11-26': { gym: [at(18)] } });
    expect(service.getRange).toHaveBeenCalledWith('2026-11-24', TODAY);
    expect(store.loaded).toBe(true);
    expect(store.days['2026-11-26'].gym).toEqual([at(18)]);
  });

  it("loads the day before when it's not yet 04:00", async () => {
    vi.setSystemTime(new Date(2026, 10, 28, 1, 30));
    service.getRange.mockResolvedValueOnce({ days: {} });
    await useDailyLogStore().load();
    expect(service.getRange).toHaveBeenCalledWith('2026-11-24', TODAY);

    vi.setSystemTime(new Date(2026, 10, 28, 4, 0));
    service.getRange.mockResolvedValueOnce({ days: {} });
    await useDailyLogStore().load();
    expect(service.getRange).toHaveBeenLastCalledWith('2026-11-25', '2026-11-28');
  });

  it('ignores edits until loaded, so a failed load never overwrites the server', async () => {
    service.getRange.mockRejectedValueOnce(new Error('offline'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = useDailyLogStore();
    await store.load(TODAY);

    store.addEntry(TODAY, 'water', at(8));
    await vi.runAllTimersAsync();

    expect(store.loadFailed).toBe(true);
    expect(store.days).toEqual({});
    expect(service.save).not.toHaveBeenCalled();
  });

  it('drops a response that arrives after the session ended', async () => {
    let resolve;
    service.getRange.mockReturnValueOnce(new Promise((r) => (resolve = r)));
    const store = useDailyLogStore();
    const loading = store.load(TODAY);
    store.reset();
    resolve({ days: { [TODAY]: { sleepHours: 8 } } });
    await loading;

    expect(store.days).toEqual({});
    expect(store.loaded).toBe(false);
  });
});

describe('logging', () => {
  it('adds glasses, a meal, a snack and a gym session at the given minute, saving the day once', async () => {
    const store = await loadedStore();
    store.addEntry(TODAY, 'water', at(8));
    store.addEntry(TODAY, 'water', at(9));
    store.toggleMeal(TODAY, 'breakfast', at(8, 15));
    store.addEntry(TODAY, 'snacks', at(16));
    store.addEntry(TODAY, 'gym', at(18));

    expect(service.save).not.toHaveBeenCalled();
    await vi.runAllTimersAsync();

    expect(service.save).toHaveBeenCalledTimes(1);
    expect(service.save).toHaveBeenCalledWith(TODAY, {
      sleepHours: null,
      wokeAt: null,
      water: [at(8), at(9)],
      meals: { breakfast: at(8, 15) },
      snacks: [at(16)],
      gym: [at(18)],
      vitamins: {},
    });
  });

  it('takes back the most recent entry', async () => {
    const store = await loadedStore({ [TODAY]: { water: [at(10), at(8)] } });
    store.removeLastEntry(TODAY, 'water');
    expect(store.days[TODAY].water).toEqual([at(8)]);

    store.removeLastEntry(TODAY, 'snacks');
    expect(store.days[TODAY].snacks).toEqual([]);
  });

  it('toggles breakfast, lunch and dinner, each at most once a day', async () => {
    const store = await loadedStore();
    store.toggleMeal(TODAY, 'lunch', at(12));
    store.toggleMeal(TODAY, 'dinner', at(19));
    expect(store.days[TODAY].meals).toEqual({ lunch: at(12), dinner: at(19) });

    store.toggleMeal(TODAY, 'lunch', at(13));
    expect(store.days[TODAY].meals).toEqual({ dinner: at(19) });

    store.toggleMeal(TODAY, 'brunch', at(11));
    expect(store.days[TODAY].meals).toEqual({ dinner: at(19) });
  });

  it('stops at ten snacks a day', async () => {
    const store = await loadedStore();
    for (let i = 0; i < 12; i += 1) store.addEntry(TODAY, 'snacks', at(15) + i);
    expect(store.days[TODAY].snacks).toHaveLength(10);
  });

  it('ignores kinds it does not know', async () => {
    const store = await loadedStore();
    store.addEntry(TODAY, 'coffee', at(8));
    store.addEntry(TODAY, 'meals', at(8));
    store.toggleVitamin(TODAY, 'E', at(8));
    expect(store.days).toEqual({});
  });

  it('ticks a vitamin on and off', async () => {
    const store = await loadedStore();
    store.toggleVitamin(TODAY, 'D', at(8));
    expect(store.days[TODAY].vitamins).toEqual({ D: at(8) });
    store.toggleVitamin(TODAY, 'D', at(9));
    expect(store.days[TODAY].vitamins).toEqual({});
  });

  it('records sleep with the time it was logged, and keeps that time when the hours change', async () => {
    const store = await loadedStore();
    store.setSleep(TODAY, 7, at(7, 10));
    store.setSleep(TODAY, 7.5, at(9));
    expect(store.days[TODAY]).toMatchObject({ sleepHours: 7.5, wokeAt: at(7, 10) });

    store.setSleep(TODAY, null, at(9));
    expect(store.days[TODAY]).toMatchObject({ sleepHours: null, wokeAt: null });
  });
});

describe('saving', () => {
  it('keeps a day that failed to save and retries it on the next flush', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const store = await loadedStore();
    service.save.mockRejectedValueOnce(new Error('offline'));

    store.addEntry(TODAY, 'water', at(8));
    await store.flush();
    expect(useToast().toasts.value.some((t) => /daily log/.test(t.message))).toBe(true);

    await store.flush();
    expect(service.save).toHaveBeenCalledTimes(2);
    expect(service.save.mock.calls[1][1].water).toEqual([at(8)]);
  });

  it('has nothing to save when nothing changed', async () => {
    const store = await loadedStore();
    await store.flush();
    expect(service.save).not.toHaveBeenCalled();
  });

  it('forgets pending edits on reset', async () => {
    const store = await loadedStore();
    store.addEntry(TODAY, 'water', at(8));
    store.reset();
    await vi.runAllTimersAsync();
    expect(service.save).not.toHaveBeenCalled();
    expect(store.days).toEqual({});
  });
});

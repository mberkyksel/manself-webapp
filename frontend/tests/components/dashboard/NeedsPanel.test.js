import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const service = vi.hoisted(() => ({ getRange: vi.fn(), save: vi.fn() }));
vi.mock('../../../src/services/dailyLogService.js', () => ({ dailyLogService: service }));

const { default: NeedsPanel } = await import('../../../src/components/dashboard/NeedsPanel.vue');
const { useDailyLogStore } = await import('../../../src/stores/dailyLogStore.js');

// Unmounting stops the shared clock (composables/useNow.js), so the next
// panel reads the time its test set.
enableAutoUnmount(afterEach);

const TODAY = '2026-11-27';
const at = (hour, minute = 0) => hour * 60 + minute;

async function mountPanel(days = {}) {
  service.getRange.mockResolvedValueOnce({ days });
  const store = useDailyLogStore();
  await store.load(TODAY);
  const wrapper = mount(NeedsPanel);
  return { wrapper, store };
}

const meter = (wrapper, name) => wrapper.find(`[role="meter"][aria-label="${name}"]`);
const buttonNamed = (wrapper, text) => wrapper.findAll('button').find((b) => b.text().includes(text));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 27, 10, 0));
  service.getRange.mockReset();
  service.save.mockReset().mockResolvedValue({});
  setActivePinia(createPinia());
});

afterEach(() => {
  vi.useRealTimers();
});

describe('NeedsPanel', () => {
  it('shows a meter for each need with its level', async () => {
    const { wrapper } = await mountPanel({ [TODAY]: { sleepHours: 8, wokeAt: at(7) } });

    for (const name of ['Sleep', 'Hydration', 'Nutrition', 'Fitness', 'Vitamins']) {
      expect(meter(wrapper, name).exists(), name).toBe(true);
    }
    expect(Number(meter(wrapper, 'Sleep').attributes('aria-valuenow'))).toBeGreaterThan(80);
    expect(meter(wrapper, 'Vitamins').attributes('aria-valuenow')).toBe('0');
    expect(wrapper.text()).toContain('8 h last night');
  });

  it('logs breakfast with a toggle that can be taken back', async () => {
    const { wrapper, store } = await mountPanel({ [TODAY]: { wokeAt: at(7) } });
    const before = Number(meter(wrapper, 'Nutrition').attributes('aria-valuenow'));
    const breakfast = () => buttonNamed(wrapper, 'Breakfast');

    await breakfast().trigger('click');
    expect(store.days[TODAY].meals).toEqual({ breakfast: at(10) });
    expect(breakfast().attributes('aria-pressed')).toBe('true');
    expect(Number(meter(wrapper, 'Nutrition').attributes('aria-valuenow'))).toBeGreaterThan(before);
    expect(wrapper.text()).toContain('1 of 3 meals');

    await breakfast().trigger('click');
    expect(store.days[TODAY].meals).toEqual({});
    expect(breakfast().attributes('aria-pressed')).toBe('false');
  });

  it('counts snacks up to ten, and past five turns Nutrition red with a moodlet', async () => {
    const { wrapper, store } = await mountPanel({
      [TODAY]: { sleepHours: 8, wokeAt: at(7), meals: { breakfast: at(8) }, water: [at(8), at(9), at(9, 30)] },
    });
    const add = wrapper.find('button[aria-label="Add a snack"]');
    const remove = wrapper.find('button[aria-label="Remove the last snack"]');
    expect(remove.attributes('disabled')).toBeDefined();

    for (let i = 0; i < 5; i += 1) await add.trigger('click');
    expect(wrapper.text()).toContain('5 snacks');
    expect(wrapper.text()).not.toContain('Too many snacks');

    for (let i = 0; i < 5; i += 1) await add.trigger('click');
    expect(store.days[TODAY].snacks).toHaveLength(10);
    expect(add.attributes('disabled')).toBeDefined();
    expect(meter(wrapper, 'Nutrition').attributes('aria-valuenow')).toBe('0');
    expect(wrapper.text()).toContain('1 of 3 meals, 10 snacks (too many)');
    expect(wrapper.text()).toContain('Too many snacks');
    expect(wrapper.text()).not.toMatch(/Mood: (Content|Super)/);

    await remove.trigger('click');
    expect(store.days[TODAY].snacks).toHaveLength(9);
  });

  it('logs a glass of water now and fills Hydration', async () => {
    const { wrapper, store } = await mountPanel({ [TODAY]: { wokeAt: at(7) } });
    const before = Number(meter(wrapper, 'Hydration').attributes('aria-valuenow'));

    await buttonNamed(wrapper, 'Glass, 250 ml').trigger('click');

    expect(store.days[TODAY].water).toEqual([at(10)]);
    expect(Number(meter(wrapper, 'Hydration').attributes('aria-valuenow'))).toBeGreaterThan(before);
    expect(wrapper.text()).toContain('250 of 1,500 ml');
  });

  it('only offers to take a glass back once there is one', async () => {
    const { wrapper } = await mountPanel();
    expect(wrapper.find('[aria-label="Remove the last glass"]').exists()).toBe(false);

    await buttonNamed(wrapper, 'Glass, 250 ml').trigger('click');
    await wrapper.find('[aria-label="Remove the last glass"]').trigger('click');

    expect(wrapper.text()).toContain('0 of 1,500 ml');
  });

  it("logs a glass at 01:30 on the day before, and counts that day's chores", async () => {
    vi.setSystemTime(new Date(2026, 10, 28, 1, 30));
    const { useChoreStore } = await import('../../../src/stores/choreStore.js');
    useChoreStore().choresByDate = { [TODAY]: [{ id: 1, isDone: true }], '2026-11-28': [{ id: 2, isDone: false }] };
    const { wrapper, store } = await mountPanel({ [TODAY]: { wokeAt: at(7) } });

    await buttonNamed(wrapper, 'Glass, 250 ml').trigger('click');

    expect(store.days[TODAY].water).toEqual([1530]);
    expect(store.days['2026-11-28']).toBeUndefined();
    expect(wrapper.text()).toContain('Chores all done');
    expect(wrapper.text()).toContain('Getting late');
  });

  it('records hours slept from the picker', async () => {
    const { wrapper, store } = await mountPanel();
    await wrapper.find('select[aria-label="Hours slept last night"]').setValue('6.5');
    expect(store.days[TODAY]).toMatchObject({ sleepHours: 6.5, wokeAt: at(10) });
  });

  it('ticks vitamins as toggle buttons', async () => {
    const { wrapper, store } = await mountPanel();
    const omega = buttonNamed(wrapper, 'Omega-3');
    expect(omega.attributes('aria-pressed')).toBe('false');

    await omega.trigger('click');

    expect(store.days[TODAY].vitamins).toEqual({ omega3: at(10) });
    expect(omega.attributes('aria-pressed')).toBe('true');
    expect(wrapper.text()).toContain('1 of 6 taken');
  });

  it('shows the mood and the reasons for it', async () => {
    const { wrapper } = await mountPanel({ [TODAY]: { sleepHours: 7, wokeAt: at(7) } });
    expect(wrapper.text()).toMatch(/Mood: (Uneasy|Miserable)/);
    expect(wrapper.text()).toContain('Well rested');
    expect(wrapper.text()).toContain('Thirsty');
  });

  it('says so when the log could not be loaded', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    service.getRange.mockRejectedValueOnce(new Error('offline'));
    await useDailyLogStore().load(TODAY);
    const wrapper = mount(NeedsPanel);
    expect(wrapper.text()).toContain("Couldn't load your daily log");
  });
});

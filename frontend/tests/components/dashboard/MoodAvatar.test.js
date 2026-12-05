import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const service = vi.hoisted(() => ({ getRange: vi.fn(), save: vi.fn() }));
vi.mock('../../../src/services/dailyLogService.js', () => ({ dailyLogService: service }));

const { default: MoodAvatar } = await import('../../../src/components/dashboard/MoodAvatar.vue');
const { useDailyLogStore } = await import('../../../src/stores/dailyLogStore.js');
const { useUserStore } = await import('../../../src/stores/userStore.js');

const TODAY = '2026-11-27';
const at = (hour, minute = 0) => hour * 60 + minute;
const FULL_DAY = {
  sleepHours: 8,
  wokeAt: at(7),
  water: [at(8), at(9), at(9, 30)],
  meals: { breakfast: at(8) },
  snacks: [at(9), at(9, 30)],
  gym: [at(9)],
  vitamins: { A: at(8), B: at(8), C: at(8), D: at(8), K: at(8), omega3: at(8) },
};
// Everything that matters for the mood, but no gym and no vitamins.
const ESSENTIALS_DAY = { ...FULL_DAY, gym: [], vitamins: {} };

async function mountWith(days) {
  service.getRange.mockResolvedValueOnce({ days });
  await useDailyLogStore().load(TODAY);
  const wrapper = mount(MoodAvatar);
  // The critter drawing is loaded on demand.
  await vi.waitFor(async () => {
    await flushPromises();
    expect(wrapper.find('img').exists()).toBe(true);
  });
  return wrapper;
}

beforeEach(() => {
  vi.setSystemTime(new Date(2026, 10, 27, 10, 0));
  service.getRange.mockReset();
  setActivePinia(createPinia());
  useUserStore().user = { id: 42, name: 'Tester' };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('MoodAvatar', () => {
  it('shows a content critter with a green plumbob on a good day, gym or not', async () => {
    const wrapper = await mountWith({ [TODAY]: ESSENTIALS_DAY });
    expect(wrapper.classes()).toContain('mood-avatar--content');
    expect(wrapper.attributes('role')).toBe('img');
    expect(wrapper.attributes('aria-label')).toMatch(/^Your critter feels content: .*Well rested/);
    expect(wrapper.find('img').attributes('src')).toMatch(/^data:image\/svg\+xml/);
  });

  it('goes Super, with a different face, when every bar is green', async () => {
    const content = (await mountWith({ [TODAY]: ESSENTIALS_DAY })).find('img').attributes('src');
    setActivePinia(createPinia());
    useUserStore().user = { id: 42, name: 'Tester' };
    const wrapper = await mountWith({ [TODAY]: FULL_DAY });

    expect(wrapper.classes()).toContain('mood-avatar--super');
    expect(wrapper.attributes('aria-label')).toMatch(/^Your critter feels super: .*Worked out today/);
    expect(wrapper.find('img').attributes('src')).not.toBe(content);
  });

  it('looks worse, and says why, on a neglected day', async () => {
    const wrapper = await mountWith({});
    expect(wrapper.classes()).toContain('mood-avatar--miserable');
    expect(wrapper.attributes('aria-label')).toMatch(/Thirsty.*Hungry/);
  });

  it('draws the same critter for the same user, with a different face for a different mood', async () => {
    const good = (await mountWith({ [TODAY]: FULL_DAY })).find('img').attributes('src');
    setActivePinia(createPinia());
    useUserStore().user = { id: 42, name: 'Tester' };
    const goodAgain = (await mountWith({ [TODAY]: FULL_DAY })).find('img').attributes('src');
    setActivePinia(createPinia());
    useUserStore().user = { id: 42, name: 'Tester' };
    const bad = (await mountWith({})).find('img').attributes('src');

    expect(goodAgain).toBe(good);
    expect(bad).not.toBe(good);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import WelcomeBanner from '../../../src/components/dashboard/WelcomeBanner.vue';
import { useCalendarStore } from '../../../src/stores/calendarStore.js';
import { useChoreStore } from '../../../src/stores/choreStore.js';
import { useTaskStore } from '../../../src/stores/taskStore.js';
import { useUserStore } from '../../../src/stores/userStore.js';

enableAutoUnmount(afterEach);

const TODAY = '2026-11-27';

function mountBanner(props = {}) {
  // The critter has its own tests (MoodAvatar.test.js).
  return mount(WelcomeBanner, { props, global: { stubs: { MoodAvatar: true } } });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 27, 10, 0));
  setActivePinia(createPinia());
  useUserStore().user = { id: 1, name: 'Alex' };
});

afterEach(() => {
  vi.useRealTimers();
});

describe('WelcomeBanner', () => {
  it('names the chores toggle and says whether the widget is showing', async () => {
    const wrapper = mountBanner({ choresOpen: false });
    const toggle = wrapper.find('.welcome-banner__chores-toggle');

    expect(toggle.attributes('aria-label')).toBe('House Chores widget');
    expect(toggle.attributes('aria-pressed')).toBe('false');
    expect(toggle.find('svg').attributes('aria-hidden')).toBe('true');

    await wrapper.setProps({ choresOpen: true });
    expect(toggle.attributes('aria-label')).toBe('House Chores widget');
    expect(toggle.attributes('aria-pressed')).toBe('true');

    await toggle.trigger('click');
    expect(wrapper.emitted('toggle-chores')).toHaveLength(1);
  });

  it('hides the stat emojis from screen readers and reads chores as "x of y"', () => {
    useCalendarStore().events = [{ id: 1, startTime: new Date(2026, 10, 27, 15, 0).toISOString() }];
    useTaskStore().tasks = [
      { id: 1, dueDate: TODAY, status: 'todo' },
      { id: 2, dueDate: TODAY, status: 'todo' },
    ];
    useChoreStore().choresByDate = {
      [TODAY]: [
        { id: 1, isDone: true },
        { id: 2, isDone: true },
        { id: 3, isDone: false },
      ],
    };
    const wrapper = mountBanner();
    const stats = wrapper.findAll('.welcome-banner__stat');

    expect(stats).toHaveLength(3);
    for (const stat of stats) {
      const hidden = stat.find('[aria-hidden="true"]');
      expect(hidden.exists()).toBe(true);
      expect(hidden.text()).toMatch(/^(📅|✓|🧹)/u);
    }
    // What a screen reader gets: the visible text minus the hidden parts.
    const spoken = (el) => {
      const clone = el.element.cloneNode(true);
      clone.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove());
      return clone.textContent.replace(/\s+/g, ' ').trim();
    };
    expect(stats.map(spoken)).toEqual(['1 event', '2 todos', '2 of 3 house duties']);
    expect(stats[2].find('[aria-hidden="true"]').text()).toBe('🧹 2/3');
  });

  it('greets the user by name', () => {
    expect(mountBanner().find('h1').text()).toBe('Good morning, Alex');
  });
});

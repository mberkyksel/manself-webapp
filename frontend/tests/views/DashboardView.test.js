import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

// Counts requests at the HTTP layer, the same place the browser's network tab
// does, so it catches a repeated fetch whichever store or component makes it.
const api = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
  put: vi.fn(),
  patch: vi.fn(),
  delete: vi.fn(),
}));
vi.mock('../../src/services/api.js', () => ({ TOKEN_STORAGE_KEY: 'manself_token', api }));

const { default: DashboardView } = await import('../../src/views/DashboardView.vue');
const { useUserStore } = await import('../../src/stores/userStore.js');

const TODAY = '2026-11-27';
const USER = { id: 7, name: 'Demo User', email: 'demo@example.test', timezone: 'Europe/Berlin', location: null, isDemo: true };

const RESPONSES = {
  '/auth/me': { user: USER },
  '/chores': { choresByDate: { [TODAY]: [{ id: 'c1', type: 'trash', state: 'grey', isDone: false, seriesId: null }] }, recurringSeries: {} },
  '/daily-logs': { days: {} },
  '/tasks': [{ id: 1, title: 'Write tests', status: 'todo', priority: 'medium', position: 1, dueDate: TODAY }],
  '/calendar-events': [],
  '/notes': [],
  '/weather': { city: 'Berlin', temperature: 3, condition: 'cloudy' },
};

// Endpoint -> how many GETs it got, ignoring query strings.
function getCounts() {
  const counts = {};
  for (const [url] of api.get.mock.calls) {
    const path = url.split('?')[0];
    counts[path] = (counts[path] ?? 0) + 1;
  }
  return counts;
}

const ONE_OF_EACH = { '/chores': 1, '/daily-logs': 1, '/tasks': 1, '/calendar-events': 1, '/notes': 1 };

async function mountDashboard() {
  const wrapper = mount(DashboardView, { global: { stubs: { teleport: true, WeatherWidget: true } } });
  await vi.waitFor(async () => {
    await flushPromises();
    expect(wrapper.find('.welcome-banner').exists()).toBe(true);
  });
  // Let any save that a load schedules go out too.
  await vi.advanceTimersByTimeAsync(1000);
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  vi.setSystemTime(new Date(2026, 10, 27, 10, 0));
  localStorage.clear();
  setActivePinia(createPinia());
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));

  api.get.mockReset().mockImplementation(async (url) => {
    const path = url.split('?')[0];
    if (!(path in RESPONSES)) throw new Error(`unexpected GET ${url}`);
    return { data: structuredClone(RESPONSES[path]) };
  });
  api.post.mockReset().mockImplementation(async (url) => {
    if (url === '/auth/demo' || url === '/auth/login') return { data: { token: 'tok', user: USER } };
    throw new Error(`unexpected POST ${url}`);
  });
  api.put.mockReset().mockImplementation(async (url, body) => ({ data: body }));
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('dashboard data loading', () => {
  it('fetches each kind of data once after a demo login', async () => {
    expect(await useUserStore().loginAsDemo()).toBe(true);
    const wrapper = await mountDashboard();

    expect(getCounts()).toEqual(ONE_OF_EACH);
    // Nothing changed, so nothing was saved back.
    expect(api.put).not.toHaveBeenCalled();
    // And what was fetched is what the dashboard shows.
    expect(wrapper.text()).toContain('Write tests');
  });

  it('fetches each kind of data once when a stored session is restored on reload', async () => {
    localStorage.setItem('manself_token', 'stored');
    setActivePinia(createPinia());

    await useUserStore().fetchCurrentUser();
    await mountDashboard();

    expect(getCounts()).toEqual({ '/auth/me': 1, ...ONE_OF_EACH });
    expect(api.put).not.toHaveBeenCalled();
  });

  it('does not fetch again when the dashboard is opened a second time in the same session', async () => {
    await useUserStore().login({ email: USER.email, password: 'pw' });
    (await mountDashboard()).unmount();
    await mountDashboard();

    expect(getCounts()).toEqual(ONE_OF_EACH);
  });
});

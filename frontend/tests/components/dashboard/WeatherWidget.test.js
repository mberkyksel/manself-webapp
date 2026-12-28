import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';

const apiGet = vi.hoisted(() => vi.fn());
vi.mock('../../../src/services/api.js', () => ({ TOKEN_STORAGE_KEY: 'manself_token', api: { get: apiGet } }));

const { default: WeatherWidget } = await import('../../../src/components/dashboard/WeatherWidget.vue');

enableAutoUnmount(afterEach);

const REPORT = {
  location: 'Berlin',
  temperature: 4,
  feelsLike: 1,
  humidity: 80,
  windSpeed: 3.2,
  description: 'light rain',
  icon: '10d',
};

async function mountWith(report) {
  apiGet.mockResolvedValue({ data: report });
  const wrapper = mount(WeatherWidget, { global: { stubs: { RouterLink: true, WeatherIcon: true } } });
  await flushPromises();
  return wrapper;
}

beforeEach(() => {
  setActivePinia(createPinia());
  // The location is shared, so the card has no "saved location" line.
  Object.defineProperty(navigator, 'geolocation', {
    value: { getCurrentPosition: (ok) => ok({ coords: { latitude: 52.5, longitude: 13.4 } }) },
    configurable: true,
  });
});

afterEach(() => {
  Reflect.deleteProperty(navigator, 'geolocation');
});

describe('WeatherWidget', () => {
  it('credits Open-Meteo, with a link, when the data came from there', async () => {
    const wrapper = await mountWith({ ...REPORT, provider: 'open-meteo' });
    const credit = wrapper.find('.weather-card__credit');

    expect(credit.text()).toBe('Weather data by Open-Meteo.com');
    const link = credit.find('a');
    expect(link.attributes('href')).toBe('https://open-meteo.com/');
    expect(link.attributes('target')).toBe('_blank');
    expect(link.attributes('rel')).toBe('noopener noreferrer');
  });

  it('credits OpenWeather when that answered instead', async () => {
    const wrapper = await mountWith({ ...REPORT, provider: 'openweather' });
    expect(wrapper.find('.weather-card__credit').text()).toBe('Weather data by OpenWeather');
    expect(wrapper.find('.weather-card__credit a').attributes('href')).toBe('https://openweathermap.org/');
  });

  it('shows no credit when it does not know the source', async () => {
    const wrapper = await mountWith(REPORT);
    expect(wrapper.find('.weather-card__body').exists()).toBe(true);
    expect(wrapper.find('.weather-card__credit').exists()).toBe(false);
  });
});

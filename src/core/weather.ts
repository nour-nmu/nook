import { computed, effect, signal } from '@preact/signals';
import { backend } from './backend';
import { minute, state } from './store';
import type { Weather } from './types';

export const weather = signal<Weather | null>(null);
const WORDS: [number, string][] = [[0, 'Clear'], [3, 'Cloudy'], [48, 'Foggy'], [67, 'Rainy'], [77, 'Snowy'], [82, 'Showers'], [86, 'Snowy'], [99, 'Stormy']];
export const weatherWord = (code: number): string => WORDS.find(([max]) => code <= max)?.[1] ?? '';
export const degrees = (celsius: number): string => `${Math.round(state.value.style.fahrenheit ? celsius * 1.8 + 32 : celsius)}°`;

const key = computed(() => `${Math.floor(minute.value / 30)}\n${state.value.city}`);
let started = false;
/** Fetches once for the whole window, and again every half hour. */
export function useWeather(): Weather | null {
  if (!started) {
    started = true;
    queueMicrotask(() => effect(() => {
      const city = key.value.split('\n')[1];
      if (!city) { weather.value = null; return; }
      let stale = false;
      backend().weatherGet(city).then((w) => { if (!stale) weather.value = w; }, console.warn);
      return () => { stale = true; };
    }));
  }
  return weather.value;
}

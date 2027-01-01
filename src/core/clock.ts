import { minute, state } from './store';

export const timeText = (d: Date, zone?: string): string => d.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit', hour12: state.value.style.hour12, timeZone: zone }).replace(/^0(?=\d:)|\s?[ap]m$/gi, '');

/** The wall clock, re-rendered every minute. */
export function useClock() {
  void minute.value;
  const d = new Date();
  return { time: timeText(d), date: d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }) };
}

import { describe, expect, it } from 'vitest';
import { formatDate, i18n, loadLocale } from '../i18n';
import { savedWhen } from './OfflineBanner';

const now = new Date(2026, 11, 16, 15, 0);
const at = (day: number, hour: number, minute: number): Date => new Date(2026, 11, day, hour, minute);
const time = (date: Date): string => formatDate(date, { hour: 'numeric', minute: '2-digit' });

describe('savedWhen', () => {
  const en = i18n.getFixedT('en');

  it('gives the time for a copy from today', () => {
    expect(savedWhen(en, at(16, 14, 32).getTime(), now)).toBe(`from ${time(at(16, 14, 32))}`);
  });

  it('says yesterday, with the time', () => {
    expect(savedWhen(en, at(15, 21, 10).getTime(), now)).toBe(`from yesterday, ${time(at(15, 21, 10))}`);
  });

  it('gives the date for anything older', () => {
    expect(savedWhen(en, at(3, 9, 0).getTime(), now)).toBe(`from ${formatDate(at(3, 9, 0), { day: 'numeric', month: 'short' })}`);
  });

  it('reads in Hebrew', async () => {
    await loadLocale('he');
    const he = i18n.getFixedT('he');
    expect(savedWhen(he, at(15, 21, 10).getTime(), now)).toBe(`אתמול ב־${time(at(15, 21, 10))}`);
    expect(he('offline.banner', { when: 'ב־14:32' })).toBe('אין חיבור · מוצג העותק שנשמר במכשיר ב־14:32');
  });
});

import { describe, expect, it } from 'vitest';
import { changeText, chartTop, dayText, matchesText } from './overview';

describe('admin overview', () => {
  it('says how a figure changed', () => {
    expect(changeText(5, 2, 'the 7 days before')).toBe('3 more than the 7 days before');
    expect(changeText(0, 1200, 'the 30 days before')).toBe('1,200 fewer than the 30 days before');
    expect(changeText(4, 4, 'yesterday by this time')).toBe('Same as yesterday by this time');
  });

  it('ends the chart on a round number that fits every bar', () => {
    expect(chartTop([])).toBe(1);
    expect(chartTop([0, 0])).toBe(1);
    expect(chartTop([2, 3])).toBe(5);
    expect(chartTop([10])).toBe(10);
    expect(chartTop([11])).toBe(20);
    expect(chartTop([730])).toBe(1000);
  });

  it('names days and matches', () => {
    expect(dayText('2026-12-05')).toMatch(/^5 Dec/);
    expect(matchesText(1)).toBe('1 match');
    expect(matchesText(0)).toBe('0 matches');
  });
});

import { describe, expect, it } from 'vitest';
import { answerLine, clockTotal, firstSentence, openingWords, paceLine, pinText, shortClock, statusLine, turnDurations } from './room';

const base = { myTurn: true, turns: 0, opponent: 'theo_v', sending: false, endRequestedByMe: false, startsIn: 0, connection: 'ok' as const };

describe('statusLine', () => {
  it('counts down the grace period, naming who opens', () => {
    expect(statusLine({ ...base, startsIn: 3 })).toEqual({ text: 'You open the debate. The clocks start in 3 seconds.', tone: 'wait' });
    expect(statusLine({ ...base, myTurn: false, startsIn: 1 }).text).toBe('theo_v opens the debate. The clocks start in 1 second.');
  });
  it('says whose turn it is', () => {
    expect(statusLine(base)).toEqual({ text: 'You open the debate. Your clock is running.', tone: 'live' });
    expect(statusLine({ ...base, turns: 3 }).text).toBe('Your turn. Your clock is running.');
    expect(statusLine({ ...base, myTurn: false, turns: 3 }).text).toBe('theo_v is writing.');
    expect(statusLine({ ...base, endRequestedByMe: true, myTurn: false }).text).toBe('End requested. Waiting for theo_v.');
  });
  it('puts the connection first', () => {
    expect(statusLine({ ...base, connection: 'reconnecting' }).tone).toBe('warn');
    expect(statusLine({ ...base, connection: 'offline', sending: true }).text).toMatch(/offline/);
  });
  it('never hides that it is your turn behind a connection problem', () => {
    expect(statusLine({ ...base, turns: 2, connection: 'reconnecting' }).text).toMatch(/^Your turn\. Your clock is running\. Reconnecting/);
    expect(statusLine({ ...base, turns: 2, connection: 'offline' }).text).toMatch(/^Your turn, and you’re offline/);
    expect(statusLine({ ...base, myTurn: false, connection: 'reconnecting' }).text).toMatch(/^Reconnecting\./);
    expect(statusLine({ ...base, startsIn: 4, connection: 'reconnecting' }).text).toMatch(/^Reconnecting\./);
  });
});

describe('turn times and pace', () => {
  it('times the first turn from the start (after the grace) and the rest from the previous turn', () => {
    expect(turnDurations('2026-12-16T12:00:00Z', ['2026-12-16T12:00:38Z', '2026-12-16T12:01:20Z'])).toEqual([30, 42]);
    expect(turnDurations('2026-12-16T12:00:00Z', ['2026-12-16T12:00:05Z'])).toEqual([0]);
  });
  it('projects the pace from two turns on', () => {
    expect(paceLine([40], 200)).toBeNull();
    expect(paceLine([40, 44], 130)).toEqual({ avg: 42, more: 'about 3 more' });
    expect(paceLine([40, 44], 50)?.more).toBe('about one more');
    expect(paceLine([40, 44], 10)?.more).toBe('less than one more');
  });
  it('infers the clock length from what is left and what was used', () => {
    expect(clockTotal([300, 300], [0, 0])).toBe(300);
    expect(clockTotal([20, 150], [150, 28])).toBe(180);
    expect(clockTotal([30, 55], [29, 4])).toBe(60);
  });
});

describe('text helpers', () => {
  it('starts a reply line at the caret, within the limit', () => {
    expect(answerLine('', 0, 'Crows plan.')).toEqual({ draft: 'On “Crows plan.”: ', caret: 18 });
    expect(answerLine('First point.', 12, 'x…').draft).toBe('First point.\n\nOn “x”: ');
    expect(answerLine('a'.repeat(1995), 1995, 'long phrase').draft).toHaveLength(2000);
  });
  it('tidies pins and outline words', () => {
    expect(pinText('  a\n  b ')).toBe('a b');
    expect(pinText('x'.repeat(200))).toHaveLength(178);
    expect(firstSentence('One. Two.')).toBe('One.');
    expect(openingWords('one two three four five six seven eight')).toBe('one two three four five six seven…');
    expect(shortClock(62)).toBe('1:02');
  });
});

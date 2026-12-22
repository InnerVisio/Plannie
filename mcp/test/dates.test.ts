import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatLocal, parseDateInput, weekdayCs } from '../src/dates.js';

const TZ = 'Europe/Prague';

test('wall-clock time in Prague, winter (UTC+1) and summer (UTC+2)', () => {
  assert.equal(new Date(parseDateInput('2026-12-20T10:00', TZ)).toISOString(), '2026-12-20T09:00:00.000Z');
  assert.equal(new Date(parseDateInput('2026-07-01 10:00', TZ)).toISOString(), '2026-07-01T08:00:00.000Z');
});

test('bare date → 09:00, startOfDay → 00:00', () => {
  assert.equal(formatLocal(parseDateInput('2026-12-20', TZ), TZ), '2026-12-20T09:00');
  assert.equal(formatLocal(parseDateInput('2026-12-20T15:30', TZ, { startOfDay: true }), TZ), '2026-12-20T00:00');
});

test('DST switch days', () => {
  assert.equal(formatLocal(parseDateInput('2026-03-29T12:00', TZ), TZ), '2026-03-29T12:00');
  assert.equal(formatLocal(parseDateInput('2026-10-25T12:00', TZ), TZ), '2026-10-25T12:00');
});

test('ISO with offset is taken literally', () => {
  assert.equal(parseDateInput('2026-12-20T09:00:00Z', TZ), Date.UTC(2026, 11, 20, 9));
});

test('rejects nonsense', () => {
  assert.throws(() => parseDateInput('2026-02-30', TZ));
  assert.throws(() => parseDateInput('2026-12-20T25:00', TZ));
  assert.throws(() => parseDateInput('příští úterý', TZ));
});

test('czech weekday', () => {
  assert.equal(weekdayCs(parseDateInput('2026-12-21', TZ), TZ), 'po');
});

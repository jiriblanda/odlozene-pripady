'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { validateEvent, normalizeEvents, summarizeSince } = require('./coop-core');

const event = (eventId, sequence, actorName = 'Jirka') => ({
  eventId, caseId: 'case-12345678', sequence, actorId: 'user-1',
  actorName, type: 'evidence.acquired', payload: { evidenceId: 'E-001' }
});

test('accepts a valid co-op event', () => {
  assert.equal(validateEvent(event('event-12345678', 1)).ok, true);
});

test('rejects unknown actors and event types', () => {
  assert.equal(validateEvent({ ...event('event-12345678', 1), actorName: 'Někdo' }).ok, false);
  assert.equal(validateEvent({ ...event('event-12345678', 1), type: 'admin.secret.read' }).ok, false);
});

test('deduplicates events by stable eventId', () => {
  assert.equal(normalizeEvents([event('event-12345678', 1), event('event-12345678', 1)]).length, 1);
});

test('builds a colleague report from events after the last seen sequence', () => {
  const report = summarizeSince([
    event('event-12345678', 1),
    event('event-22345678', 2, 'Simča')
  ], 1);
  assert.equal(report.total, 1);
  assert.equal(report.toSequence, 2);
  assert.equal(report.actors['Simča'], 1);
});

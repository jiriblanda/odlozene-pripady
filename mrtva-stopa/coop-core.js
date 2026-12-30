'use strict';

/**
 * MRTVÁ STOPA — společné vyšetřování.
 * Čisté funkce pro validaci a skládání append-only událostí.
 * Tento modul neobsahuje přístup k databázi ani tajný scénář.
 */

const EVENT_TYPES = new Set([
  'evidence.acquired',
  'evidence.reviewed',
  'interview.completed',
  'photo.annotation.added',
  'camera.marker.added',
  'hypothesis.created',
  'link.created',
  'note.added',
  'note.updated',
  'location.checked',
  'verdict.submitted'
]);

const ACTORS = new Set(['Jirka', 'Simča']);

function isPlainObject(value) {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}

function validateEvent(input) {
  if (!isPlainObject(input)) return { ok: false, error: 'Událost musí být objekt.' };
  const required = ['eventId', 'caseId', 'actorId', 'actorName', 'type', 'payload'];
  for (const key of required) {
    if (!(key in input)) return { ok: false, error: 'Chybí pole: ' + key };
  }
  if (typeof input.eventId !== 'string' || input.eventId.length < 8 || input.eventId.length > 128)
    return { ok: false, error: 'Neplatné eventId.' };
  if (typeof input.caseId !== 'string' || input.caseId.length < 8 || input.caseId.length > 128)
    return { ok: false, error: 'Neplatné caseId.' };
  if (typeof input.actorId !== 'string' || input.actorId.length < 1 || input.actorId.length > 128)
    return { ok: false, error: 'Neplatné actorId.' };
  if (!ACTORS.has(input.actorName)) return { ok: false, error: 'Neznámý člen týmu.' };
  if (!EVENT_TYPES.has(input.type)) return { ok: false, error: 'Nepovolený typ události.' };
  if (!isPlainObject(input.payload)) return { ok: false, error: 'payload musí být objekt.' };
  const bytes = Buffer.byteLength(JSON.stringify(input.payload), 'utf8');
  if (bytes > 16000) return { ok: false, error: 'Událost je příliš velká.' };
  return { ok: true };
}

/**
 * Složí události do stabilního seznamu. Opakované eventId se započítá pouze jednou.
 * Serverové pořadí sequence má přednost; při shodě rozhoduje eventId.
 */
function normalizeEvents(events) {
  const unique = new Map();
  for (const event of Array.isArray(events) ? events : []) {
    if (!event || typeof event.eventId !== 'string') continue;
    if (!unique.has(event.eventId)) unique.set(event.eventId, event);
  }
  return Array.from(unique.values()).sort((a, b) => {
    const sa = Number.isFinite(a.sequence) ? a.sequence : Number.MAX_SAFE_INTEGER;
    const sb = Number.isFinite(b.sequence) ? b.sequence : Number.MAX_SAFE_INTEGER;
    return sa - sb || String(a.eventId).localeCompare(String(b.eventId));
  });
}

function summarizeSince(events, afterSequence) {
  const fresh = normalizeEvents(events).filter(e =>
    Number.isFinite(e.sequence) && e.sequence > (Number(afterSequence) || 0)
  );
  const counts = {};
  const actors = {};
  for (const event of fresh) {
    counts[event.type] = (counts[event.type] || 0) + 1;
    const name = event.actorName || 'Neznámý vyšetřovatel';
    actors[name] = (actors[name] || 0) + 1;
  }
  return {
    fromSequence: Number(afterSequence) || 0,
    toSequence: fresh.reduce((max, e) => Math.max(max, e.sequence), Number(afterSequence) || 0),
    total: fresh.length,
    counts,
    actors,
    events: fresh
  };
}

module.exports = { EVENT_TYPES, validateEvent, normalizeEvents, summarizeSince };

'use strict';

const admin = require('firebase-admin');
const { EVENT_TYPES } = require('../../mrtva-stopa/coop-core');

function getAdmin() {
  if (admin.apps.length) return admin;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  const databaseURL = process.env.FIREBASE_DATABASE_URL;
  if (!raw || !databaseURL) throw new Error('FIREBASE_ADMIN_NOT_CONFIGURED');
  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch (_) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT_INVALID');
  }
  admin.initializeApp({
    credential: admin.credential.cert(serviceAccount),
    databaseURL
  });
  return admin;
}

function safeId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}

function sendError(res, status, error) {
  return res.status(status).json({ ok: false, error });
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store, private');
  res.setHeader('Vary', 'Authorization');

  if (req.method !== 'GET' && req.method !== 'POST')
    return sendError(res, 405, 'METHOD_NOT_ALLOWED');

  const match = String(req.headers.authorization || '').match(/^Bearer (.+)$/);
  if (!match) return sendError(res, 401, 'AUTH_REQUIRED');

  let fb;
  let decoded;
  try {
    fb = getAdmin();
    decoded = await fb.auth().verifyIdToken(match[1], true);
  } catch (error) {
    if (error && error.message === 'FIREBASE_ADMIN_NOT_CONFIGURED')
      return sendError(res, 503, 'SERVER_AUTH_NOT_CONFIGURED');
    if (error && error.message === 'FIREBASE_SERVICE_ACCOUNT_INVALID')
      return sendError(res, 503, 'SERVER_AUTH_MISCONFIGURED');
    return sendError(res, 401, 'INVALID_AUTH');
  }

  const roomId = String(req.query.roomId || '');
  if (!safeId(roomId)) return sendError(res, 400, 'INVALID_ROOM');

  const db = fb.database();
  const room = db.ref('mrtva-stopa/rooms/' + roomId);
  const memberSnap = await room.child('members/' + decoded.uid).get();
  if (!memberSnap.exists()) return sendError(res, 403, 'NOT_A_ROOM_MEMBER');

  const member = memberSnap.val() || {};
  const actorName = member.displayName;
  if (actorName !== 'Jirka' && actorName !== 'Simča')
    return sendError(res, 403, 'INVALID_MEMBER_PROFILE');

  if (req.method === 'POST') {
    let body = req.body;
    if (typeof body === 'string') {
      try { body = JSON.parse(body); } catch (_) { return sendError(res, 400, 'INVALID_JSON'); }
    }
    if (!body || typeof body !== 'object' || Array.isArray(body))
      return sendError(res, 400, 'INVALID_EVENT');
    if (!safeId(body.eventId) || !EVENT_TYPES.has(body.type))
      return sendError(res, 400, 'INVALID_EVENT');
    if (!body.payload || typeof body.payload !== 'object' || Array.isArray(body.payload))
      return sendError(res, 400, 'INVALID_PAYLOAD');
    if (Buffer.byteLength(JSON.stringify(body.payload), 'utf8') > 16000)
      return sendError(res, 413, 'PAYLOAD_TOO_LARGE');

    const eventRef = room.child('events/' + body.eventId);
    const event = {
      eventId: body.eventId,
      caseId: roomId,
      actorId: decoded.uid,
      actorName,
      type: body.type,
      payload: body.payload,
      createdAt: fb.database.ServerValue.TIMESTAMP
    };
    const result = await eventRef.transaction(current => current === null ? event : undefined);
    return res.status(result.committed ? 201 : 200).json({
      ok: true,
      duplicate: !result.committed,
      eventId: body.eventId
    });
  }

  const since = Math.max(0, Number(req.query.since) || 0);
  const snap = await room.child('events').orderByChild('createdAt').startAt(since + 1).limitToLast(500).get();
  const events = [];
  snap.forEach(child => events.push(child.val()));
  events.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0) ||
    String(a.eventId).localeCompare(String(b.eventId)));
  return res.status(200).json({ ok: true, events, serverTime: Date.now() });
};

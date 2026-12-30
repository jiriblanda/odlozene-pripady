# MRTVÁ STOPA — Firebase API setup

This API is intentionally separate from the existing campaigns.

## Required Vercel environment

Set these as encrypted/sensitive variables for the Vercel project:

- `FIREBASE_DATABASE_URL`: the Realtime Database URL shown in Firebase Console.
- `FIREBASE_SERVICE_ACCOUNT`: the complete service-account JSON for the same Firebase project.

Never commit the service-account JSON, send it in chat, or put it in browser JavaScript. The current project has a database URL variable, but the service-account variable was previously found empty. Until both values are configured, the API deliberately returns `503 SERVER_AUTH_NOT_CONFIGURED`.

Firebase Authentication must be enabled for the project. Each player signs in and sends a Firebase ID token as `Authorization: Bearer <idToken>`. The server verifies the token with Firebase Admin.

## Room membership

Before a player can read or append events, create a room membership record in the Realtime Database:

```json
{
  "mrtva-stopa": {
    "rooms": {
      "ROOM_ID": {
        "members": {
          "FIREBASE_UID_FOR_JIRKA": { "displayName": "Jirka" },
          "FIREBASE_UID_FOR_SIMCA": { "displayName": "Simča" }
        }
      }
    }
  }
}
```

Use a random room ID of 8–100 letters, digits, underscores, or hyphens. Do not use a guessable email address or password as a room ID. Do not replace the rest of the database tree when adding this record.

## Client API

Append one event:

```
POST /api/mrtva-stopa/events?roomId=ROOM_ID
Authorization: Bearer FIREBASE_ID_TOKEN
Content-Type: application/json

{
  "eventId": "client-generated-unique-id",
  "type": "evidence.acquired",
  "payload": { "evidenceId": "E-001" }
}
```

Read recent events after a millisecond timestamp:

```
GET /api/mrtva-stopa/events?roomId=ROOM_ID&since=0
Authorization: Bearer FIREBASE_ID_TOKEN
```

The server derives the player identity from the verified token and room membership. Client-supplied actor names and timestamps are ignored. Event IDs are idempotent: a duplicate request does not create a second event.

## Database rules

The browser must not read or write this private room tree directly. The server uses the Admin SDK, which bypasses Realtime Database client rules. Keep client access denied for `mrtva-stopa/rooms`; do not replace existing rules for other campaigns without reviewing them. The events query orders by `createdAt`, so add an index on that child at the room level when merging rules:

```json
"mrtva-stopa": {
  "rooms": {
    "$roomId": {
      ".read": false,
      ".write": false,
      "events": { ".indexOn": ["createdAt"] }
    }
  }
}
```

## Current limitations

- No player sign-in UI or room-creation/invitation flow is implemented yet.
- Room memberships must be provisioned securely before either player can use the API.
- No live deployment or two-device test has been performed.
- The API returns no story solution or author-only campaign data.

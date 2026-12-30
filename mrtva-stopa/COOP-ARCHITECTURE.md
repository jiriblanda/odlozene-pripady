# MRTVÁ STOPA — společné vyšetřování

Tento adresář je vyhrazen nové kampani. Stávající kampaně a jejich soubory se nemění.

## Zásady společného případu

- Jeden případ má jedno centrální ID a jeden společný stav.
- Každá změna je samostatná událost s ID, časem serveru, autorem (Jirka / Simča), typem úkonu a odkazem na dotčený záznam.
- Klient nikdy nepřepisuje celý společný spis. Odesílá pouze nové události; tím se předchází přepisování změn druhého hráče.
- Oba klienti pravidelně načítají nové události a promítají je do stejného spisu, nástěnky, časové osy a evidence osob.
- Události mají stabilní ID a deduplikují se. Opakované doručení nesmí vytvořit druhý důkaz ani druhý výslech.
- Při návratu hráče se vytvoří přehled od posledního potvrzeného bodu: provedené úkony, nově získané důkazy, změněné závěry, nové rozpory a otevřené úkoly.
- Zpráva od kolegy je generována z reálného seznamu událostí, nikoli z předem připraveného textu.
- Závěrečný protokol je společný a zaznamená oba autory práce.

## Datový model události

```json
{
  "eventId": "uuid",
  "caseId": "opaque-room-id",
  "sequence": 123,
  "actorId": "player-1",
  "actorName": "Jirka",
  "type": "evidence.reviewed",
  "entityId": "E-014",
  "createdAt": "server timestamp",
  "payload": {}
}
```

Příklady typů: `evidence.acquired`, `evidence.reviewed`, `interview.completed`, `photo.annotation.added`, `camera.marker.added`, `hypothesis.created`, `link.created`, `note.updated`, `location.checked`, `verdict.submitted`.

## Zásady souběhu

- Události jsou append-only; žádný hráč nemaže ani nepřepisuje historii druhého.
- Upravitelné poznámky mají revizi a autora. Při souběžné úpravě se změny nesmějí potichu ztratit.
- Při konfliktu se zobrazí obě verze a hráči zvolí sloučení.
- Stav případu se rekonstruuje z událostí; server ověřuje oprávnění hráče ke konkrétnímu případu.
- Přístupové kódy a tajný autorský scénář nejsou součástí klientského balíčku ani veřejných souborů.

## Stav infrastruktury při zahájení implementace

Projekt má připojený privátní Vercel Blob store `odlozene-pripady-mistnosti`, ale Vercel jej aktuálně hlásí jako `limits-exceeded-suspended` a `usageQuotaExceeded: true`. Dokud nebude úložiště znovu aktivní nebo nebude připraven jiné funkční serverové úložiště, nelze poctivě nasadit a otestovat živou synchronizaci dvou telefonů.

Firebase proměnné v projektu samy o sobě nestačí k bezpečnému serverovému zápisu: service-account proměnná je prázdná. Nepoužívat klientské obcházení pravidel databáze.

## Testy před označením za hotové

1. Dva telefony otevřou stejný případ.
2. Úkon na telefonu A se objeví na telefonu B bez ručního obnovení.
3. Oba současně přidají různé události; žádná se neztratí.
4. Odpojený telefon se znovu připojí a stáhne všechny chybějící události.
5. Zpráva od kolegy přesně shrne rozdíl od posledního přihlášení.
6. Opakované doručení nezdvojí důkazy.
7. Nepřihlášený hráč nemůže číst cizí případ.
8. Tajný scénář a kontrola závěrečného protokolu zůstávají pouze na serveru.

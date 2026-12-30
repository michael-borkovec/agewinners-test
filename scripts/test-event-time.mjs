/** Check D1 event timestamps and UI labels across client time zones. */
import assert from "node:assert/strict";
import { eventDate, formatAbsoluteUiTimestamp, formatRelativeUiTimestamp } from "../lib/utils/timeFormat.ts";

for (const zone of ["Europe/Prague", "UTC", "America/New_York"]) {
  process.env.TZ = zone;
  for (const raw of ["2026-12-30 07:10:01", "2026-07-01 10:15:00.123", "2026-03-29 01:00:00", "2026-10-25 01:00:00"]) {
    const iso = raw.replace(" ", "T") + "Z";
    assert.equal(eventDate(raw).getTime(), Date.parse(iso));
    assert.equal(formatAbsoluteUiTimestamp(raw), formatAbsoluteUiTimestamp(iso));
  }
  const recent = new Date(Date.now() - 5000).toISOString().slice(0,19).replace("T", " ");
  assert.match(formatRelativeUiTimestamp(recent), /^0 min/);
  assert.equal(eventDate("2026-07-01T12:00:00+02:00").getUTCHours(), 10);
  assert.equal(eventDate("2026-07-01T12:00:00").getHours(), 12);
  assert.equal(eventDate("2026-01-01").toISOString(), "2026-01-01T00:00:00.000Z");
  console.log(zone, "OK");
}

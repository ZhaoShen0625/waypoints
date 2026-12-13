const test = require("node:test");
const assert = require("node:assert");
const WP = require("../core.js");

test("dateRange covers both ends and month boundaries", () => {
  assert.deepStrictEqual(WP.dateRange("2026-12-30", "2027-01-02"), ["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepStrictEqual(WP.dateRange("2026-05-02", "2026-05-01"), ["2026-05-02"]);
});

test("sortItems puts timed items first, in time order", () => {
  const s = WP.sortItems([{ id: "a" }, { id: "b", start: "14:00" }, { id: "c", start: "09:05" }]);
  assert.deepStrictEqual(s.map((i) => i.id), ["c", "b", "a"]);
});

test("findConflicts flags overlaps but not back-to-back items", () => {
  const c = WP.findConflicts([
    { id: "a", start: "09:00", end: "10:00" }, { id: "b", start: "10:00", end: "11:00" },
    { id: "c", start: "10:30", end: "12:00" }, { id: "d", start: "15:00" }, { id: "e" }]);
  assert.deepStrictEqual([...c].sort(), ["b", "c"]);
});

test("budgetSummary converts currencies and reports missing rates", () => {
  const trip = { currency: "GBP", rates: { AED: 0.2 }, days: { "2026-12-04": [
    { cost: 100, currency: "AED", category: "Food" }, { cost: 50, category: "Transport" }, { cost: 10, currency: "USD" }] } };
  const b = WP.budgetSummary(trip);
  assert.strictEqual(b.total, 70); assert.strictEqual(b.byCategory.Food, 20); assert.deepStrictEqual(b.missingRates, ["USD"]);
});

test("toICS writes valid timed and all-day events with escaping", () => {
  const ics = WP.toICS([{ id: "x1", date: "2026-12-06", start: "17:00", end: "19:00", title: "Race; Abu Dhabi, Yas", place: "Yas Marina" },
                        { id: "x2", date: "2026-12-07", title: "Fly home" }], "Trip");
  assert.match(ics, /DTSTART:20261206T170000\r\nDTEND:20261206T190000/);
  assert.ok(ics.includes("SUMMARY:Race" + String.fromCharCode(92) + "; Abu Dhabi" + String.fromCharCode(92) + ", Yas"));
  assert.match(ics, /DTSTART;VALUE=DATE:20261207\r\nDTEND;VALUE=DATE:20261208/);
  assert.ok(ics.split("\r\n").every((l) => l.length <= 75));
  assert.ok(ics.startsWith("BEGIN:VCALENDAR") && ics.trim().endsWith("END:VCALENDAR"));
});

test("carryOver keeps only unfinished tasks with new ids", () => {
  const out = WP.carryOver([{ id: "1", title: "a", done: true }, { id: "2", title: "b", done: false }]);
  assert.strictEqual(out.length, 1); assert.strictEqual(out[0].title, "b"); assert.notStrictEqual(out[0].id, "2");
});

test("completion returns n days with null for empty days", () => {
  const p = { "2026-12-13": { tasks: [{ done: true }, { done: false }] } };
  const c = WP.completion(p, "2026-12-13", 3);
  assert.deepStrictEqual(c.map((d) => d.rate), [null, null, 0.5]);
});

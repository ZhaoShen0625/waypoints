# Waypoints: Trip and Day Planner

A planner I built for my own trips and days. Each day is drawn as a rail line: every plan is a stop, clashes turn red and finished stops turn green. It runs entirely in the browser and works offline once installed on a phone. Nothing is sent to a server.

**Live app:** https://zhaoshen0625.github.io/waypoints/

![Trip view](docs/trips.png)

## Trips
- **Day-by-day itinerary.** Flights, hotels, tickets, meals and sights, sorted by time.
- **Clash detection.** Overlapping stops are flagged straight away; back-to-back stops are not.
- **Budget in your home currency.** Costs can be entered in any currency. You set the exchange rates, and the app tells you when one is missing instead of silently dropping the cost.
- **Packing lists.** Start from a template (City, Beach, Business or Camera kit) and tick items off.
- **Calendar export.** The whole trip downloads as an `.ics` file for Google, Apple or Outlook Calendar.
- **Printable itinerary.** Every day of the trip on paper.

## Day planner
- **Time blocks.** The block happening now is highlighted.
- **Move unfinished to tomorrow.** One click carries over everything that is not done.
- **Notes and history.** A note for each day, and your completion rate for the last 7 days.

<p><img src="docs/day-planner.png" width="64%"> <img src="docs/mobile.png" width="30%"></p>

## How it works
| File | Role |
|---|---|
| `core.js` | Pure logic with no DOM: date ranges, sorting, clash detection, currency conversion, iCalendar (RFC 5545) export, carry-over and completion stats |
| `app.js` | Interface and state, saved to `localStorage` |
| `sw.js`, `manifest.webmanifest` | Offline support and "Add to Home Screen" |
| `tests/core.test.js` | Unit tests for the logic (`node --test tests/core.test.js`) |

There are no frameworks and no build step: plain HTML, CSS and JavaScript. **Download backup** saves everything as a JSON file, and **Restore backup** loads it on another device.

The sample trip is the 2026 Abu Dhabi Grand Prix weekend. Session times are the real ones, converted to local time.

## Run locally
```bash
python -m http.server 8000      # then open http://localhost:8000
node --test tests/core.test.js  # 7 tests
```

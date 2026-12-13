/* Waypoints core: pure functions shared by the app and the tests. No DOM access here. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.WP = factory();
})(typeof self !== "undefined" ? self : this, function () {
  const CATEGORIES = ["Transport", "Stay", "Food", "Sights", "Event", "Other"];
  const PACKING = {
    City: ["Passport / ID", "Phone charger", "Power adapter", "Travel card", "Walking shoes", "Rain jacket", "Toiletries", "Medication"],
    Beach: ["Passport / ID", "Swimwear", "Sunscreen", "Sunglasses", "Hat", "Sandals", "Phone charger", "Power adapter"],
    Business: ["Passport / ID", "Laptop + charger", "Suit / smart outfit", "Business cards", "Notebook", "Phone charger", "Power adapter"],
    Camera: ["Fujifilm X-H2 + batteries", "Nikon ZR + batteries", "Memory cards", "Lens cloth", "Charger", "ND filter", "Card reader"],
  };

  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
  const pad = (n) => String(n).padStart(2, "0");
  const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseISO = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const addDays = (iso, n) => { const d = parseISO(iso); d.setDate(d.getDate() + n); return toISO(d); };

  function dateRange(start, end) {
    if (!start || !end || end < start) return start ? [start] : [];
    const out = []; let d = start;
    while (d <= end && out.length < 366) { out.push(d); d = addDays(d, 1); }
    return out;
  }

  const minutes = (t) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

  function sortItems(items) {
    return [...items].sort((a, b) => {
      const x = minutes(a.start), y = minutes(b.start);
      if (x === null && y === null) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return x - y;
    });
  }

  /* ids of items whose time ranges overlap; an item with no end time lasts 1 minute */
  function findConflicts(items) {
    const timed = items.filter((i) => i.start).map((i) => {
      const s = minutes(i.start); let e = minutes(i.end);
      if (e === null || e <= s) e = s + 1;
      return { id: i.id, s, e };
    }).sort((a, b) => a.s - b.s);
    const clash = new Set();
    for (let i = 0; i < timed.length; i++)
      for (let j = i + 1; j < timed.length && timed[j].s < timed[i].e; j++) { clash.add(timed[i].id); clash.add(timed[j].id); }
    return clash;
  }

  /* totals in the trip's home currency; rates map a currency code to units of home currency per 1 unit */
  function budgetSummary(trip) {
    const home = trip.currency || "GBP"; const rates = { ...(trip.rates || {}), [home]: 1 };
    const byCategory = Object.fromEntries(CATEGORIES.map((c) => [c, 0]));
    const byDay = {}; const missing = new Set(); let total = 0;
    for (const [day, items] of Object.entries(trip.days || {})) {
      byDay[day] = 0;
      for (const it of items) {
        const amt = Number(it.cost) || 0; if (!amt) continue;
        const cur = (it.currency || home).toUpperCase(); const r = rates[cur];
        if (r === undefined) { missing.add(cur); continue; }
        const v = amt * r; total += v; byDay[day] += v; byCategory[it.category || "Other"] += v;
      }
    }
    return { home, total, byCategory, byDay, missingRates: [...missing] };
  }

  const icsEscape = (s) => String(s || "").replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/([,;])/g, "\\$1");
  function fold(line) {                     // RFC 5545: lines longer than 75 octets continue with a leading space
    const out = []; let rest = line;
    while (rest.length > 73) { out.push(rest.slice(0, 73)); rest = " " + rest.slice(73); }
    out.push(rest); return out.join("\r\n");
  }
  const icsStamp = (iso, t) => iso.replace(/-/g, "") + "T" + t.replace(":", "") + "00";

  /* events: [{date, start, end, title, place, notes}] -> iCalendar text (floating local times) */
  function toICS(events, calName) {
    const now = new Date(); const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}T${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}00Z`;
    const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Waypoints//Planner//EN", "CALSCALE:GREGORIAN", `X-WR-CALNAME:${icsEscape(calName)}`];
    for (const e of events) {
      L.push("BEGIN:VEVENT", `UID:${e.id || uid()}@waypoints`, `DTSTAMP:${stamp}`);
      if (e.start) {
        L.push(`DTSTART:${icsStamp(e.date, e.start)}`);
        const end = e.end && minutes(e.end) > minutes(e.start) ? e.end : null;
        if (end) L.push(`DTEND:${icsStamp(e.date, end)}`); else L.push("DURATION:PT1H");
      } else {
        L.push(`DTSTART;VALUE=DATE:${e.date.replace(/-/g, "")}`, `DTEND;VALUE=DATE:${addDays(e.date, 1).replace(/-/g, "")}`);
      }
      L.push(`SUMMARY:${icsEscape(e.title)}`);
      if (e.place) L.push(`LOCATION:${icsEscape(e.place)}`);
      if (e.notes) L.push(`DESCRIPTION:${icsEscape(e.notes)}`);
      L.push("END:VEVENT");
    }
    L.push("END:VCALENDAR");
    return L.map(fold).join("\r\n") + "\r\n";
  }

  /* unfinished tasks copied (fresh ids, not done) for the next day */
  const carryOver = (tasks) => tasks.filter((t) => !t.done).map((t) => ({ ...t, id: uid(), done: false, carried: true }));

  /* completion rate for each of the n days ending on `upto`; days with no tasks give null */
  function completion(planner, upto, n = 7) {
    return Array.from({ length: n }, (_, k) => {
      const d = addDays(upto, k - n + 1); const tasks = (planner[d] && planner[d].tasks) || [];
      return { date: d, rate: tasks.length ? tasks.filter((t) => t.done).length / tasks.length : null, count: tasks.length };
    });
  }

  return { CATEGORIES, PACKING, uid, toISO, parseISO, addDays, dateRange, minutes, sortItems, findConflicts,
           budgetSummary, toICS, carryOver, completion };
});

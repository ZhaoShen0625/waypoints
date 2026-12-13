/* Waypoints UI. State lives in localStorage; all calculations come from core.js (window.WP). */
(function () {
  const KEY = "waypoints.v1";
  const $ = (s, el = document) => el.querySelector(s);
  const app = $("#app");
  const today = () => WP.toISO(new Date());
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmtDay = (iso, opts = { weekday: "short", day: "numeric", month: "short" }) =>
    new Intl.DateTimeFormat("en-GB", opts).format(WP.parseISO(iso));
  const money = (v, cur) => {
    try { return new Intl.NumberFormat("en-GB", { style: "currency", currency: cur, maximumFractionDigits: 0 }).format(v); }
    catch { return `${Math.round(v)} ${cur}`; }
  };

  // ---------- storage ----------
  let memory = null;
  function load() {
    try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return memory; }
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { memory = state; }
  }

  function sampleTrip() {
    const it = (start, end, title, place, category, cost, currency, notes) =>
      ({ id: WP.uid(), start, end, title, place, category, cost, currency, notes, done: false });
    return {
      id: WP.uid(), name: "Abu Dhabi Grand Prix", start: "2026-12-04", end: "2026-12-07", currency: "GBP",
      rates: { AED: 0.21 }, sample: true,
      days: {
        "2026-12-04": [
          it("", "", "Weekend grandstand ticket", "Yas Marina Circuit", "Event", 1650, "AED", "Collect wristband at the North Gate."),
          it("08:00", "15:30", "Flight LHR to AUH", "Heathrow Terminal 4", "Transport", 450, "GBP", ""),
          it("16:30", "17:00", "Check in", "Yas Island hotel", "Stay", 1800, "AED", "3 nights"),
          it("17:00", "18:00", "Practice 2", "Yas Marina Circuit", "Event", 0, "AED", ""),
          it("17:30", "19:00", "Dinner", "Yas Bay", "Food", 180, "AED", "Clashes with Practice 2: move it later."),
        ],
        "2026-12-05": [
          it("10:00", "12:00", "Louvre Abu Dhabi", "Saadiyat Island", "Sights", 63, "AED", ""),
          it("14:30", "15:30", "Practice 3", "Yas Marina Circuit", "Event", 0, "AED", ""),
          it("18:00", "19:00", "Qualifying", "Yas Marina Circuit", "Event", 0, "AED", "Bring the ND filter for the sunset shots."),
        ],
        "2026-12-06": [
          it("12:30", "13:30", "Lunch", "Yas Mall", "Food", 120, "AED", ""),
          it("17:00", "18:45", "Race", "Yas Marina Circuit", "Event", 0, "AED", "Final round of the season."),
          it("21:00", "22:30", "Night photos of the marina", "Yas Marina", "Other", 0, "AED", "Fujifilm Night Neg recipe."),
        ],
        "2026-12-07": [
          it("09:00", "09:40", "Taxi to the airport", "Yas Island", "Transport", 90, "AED", ""),
          it("11:00", "15:00", "Flight AUH to LHR", "Abu Dhabi Airport", "Transport", 0, "GBP", "Return leg of the same booking."),
        ],
      },
      packing: WP.PACKING.Camera.concat(["Passport / ID", "Sunglasses", "Ear plugs"]).map((t) => ({ id: WP.uid(), text: t, done: false })),
    };
  }

  function fresh() {
    const t = sampleTrip();
    const d = today();
    return {
      view: "trips", activeTrip: t.id, activeDay: t.start, trips: [t], plannerDate: d,
      planner: { [d]: { note: "", tasks: [
        { id: WP.uid(), start: "09:00", end: "10:00", title: "Plan the week", priority: "High", done: false },
        { id: WP.uid(), start: "12:30", end: "13:15", title: "Run, 5 km", priority: "Normal", done: false },
        { id: WP.uid(), start: "19:00", end: "20:30", title: "Edit photos from the weekend", priority: "Normal", done: false },
      ] } },
    };
  }

  let state = load() || fresh();
  let editing = null;        // id of the stop or task being edited
  let justAdded = null;      // id to animate once

  const trip = () => state.trips.find((t) => t.id === state.activeTrip) || null;
  const dayOf = (date) => (state.planner[date] ||= { note: "", tasks: [] });

  // ---------- shared: the line ----------
  function lineHTML(items, { checkbox, metaFn, nowMarker }) {
    if (!items.length) return "";
    const clash = WP.findConflicts(items);
    const nowMin = nowMarker ? new Date().getHours() * 60 + new Date().getMinutes() : null;
    return `<ol class="line">${WP.sortItems(items).map((i) => {
      const s = WP.minutes(i.start), e = WP.minutes(i.end);
      const now = nowMin !== null && s !== null && nowMin >= s && nowMin < (e ?? s + 60) && !i.done;
      const cls = ["stop", i.done && "done", clash.has(i.id) && "clash", now && "now", !i.start && "untimed", i.id === justAdded && "arrived"].filter(Boolean).join(" ");
      const time = i.start ? `${esc(i.start)}${i.end ? `<small>to ${esc(i.end)}</small>` : ""}` : "All day";
      return `<li class="${cls}" data-id="${i.id}">
        <div class="time">${time}</div><div class="dot" aria-hidden="true"></div>
        <div class="body">
          <div class="title">${esc(i.title)}</div>
          <div class="meta">${metaFn(i).filter(Boolean).map((m) => `<span>${m}</span>`).join("")}${clash.has(i.id) ? `<span class="flag">Overlaps another stop</span>` : ""}</div>
          ${i.notes ? `<p class="notes">${esc(i.notes)}</p>` : ""}
        </div>
        <div class="tools">
          ${checkbox ? `<input type="checkbox" data-act="done" ${i.done ? "checked" : ""} aria-label="Mark ${esc(i.title)} as done">` : ""}
          <button type="button" data-act="edit">Edit</button><button type="button" data-act="del" aria-label="Delete ${esc(i.title)}">Delete</button>
        </div></li>`;
    }).join("")}</ol>`;
  }

  // ---------- trips view ----------
  function renderTrips() {
    const t = trip();
    const list = `<nav class="trip-list" aria-label="Trips"><h3>Your trips</h3><ul>${state.trips.map((x) => `
      <li><button type="button" data-trip="${x.id}" aria-current="${x.id === state.activeTrip}">${esc(x.name)}
      <small>${fmtDay(x.start, { day: "numeric", month: "short" })} to ${fmtDay(x.end, { day: "numeric", month: "short", year: "numeric" })}</small></button></li>`).join("")}
      </ul><button type="button" class="ghost" id="newTrip">New trip</button></nav>`;
    if (!t) {
      app.innerHTML = `<div class="trips-layout">${list}<section><h2>Plan your first trip</h2>
        <p class="sub">Create a trip, then add each day's stops: flights, hotels, tickets, meals, sights.</p></section></div>`;
      return;
    }
    const days = WP.dateRange(t.start, t.end);
    if (!days.includes(state.activeDay)) state.activeDay = days[0];
    days.forEach((d) => (t.days[d] ||= []));
    const items = t.days[state.activeDay];
    const b = WP.budgetSummary(t);
    const maxCat = Math.max(1, ...Object.values(b.byCategory));
    const ed = editing && items.find((i) => i.id === editing);
    const currencies = [...new Set(Object.values(t.days).flat().map((i) => (i.currency || t.currency).toUpperCase()))].filter((c) => c !== t.currency);

    app.innerHTML = `<div class="trips-layout">${list}
    <section aria-labelledby="tripName">
      <h2 id="tripName">${esc(t.name)}</h2>
      <p class="sub">${fmtDay(t.start, { weekday: "short", day: "numeric", month: "long" })} to ${fmtDay(t.end, { weekday: "short", day: "numeric", month: "long", year: "numeric" })}, ${days.length} days${t.sample ? ". This is a sample trip: edit it or delete it." : ""}</p>
      <div class="days" role="tablist" aria-label="Days">${days.map((d, k) => `<button type="button" role="tab" data-day="${d}" aria-current="${d === state.activeDay}">
        <b>Day ${k + 1}</b><span>${fmtDay(d)}</span></button>`).join("")}</div>
      ${lineHTML(items, { checkbox: true, metaFn: (i) => [esc(i.place), esc(i.category), Number(i.cost) ? money(Number(i.cost), (i.currency || t.currency).toUpperCase()) : ""] }) || `<p class="empty">Nothing planned for ${fmtDay(state.activeDay)} yet. Add the first stop below.</p>`}
      <form class="add panel" id="stopForm" autocomplete="off">
        <h3 class="full">${ed ? "Edit stop" : `Add a stop on ${fmtDay(state.activeDay)}`}</h3>
        <label>Start<input type="time" name="start" value="${esc(ed?.start)}"></label>
        <label>End<input type="time" name="end" value="${esc(ed?.end)}"></label>
        <label class="w2">What<input name="title" required maxlength="80" placeholder="Flight, hotel, museum…" value="${esc(ed?.title)}"></label>
        <label class="w2">Category<select name="category">${WP.CATEGORIES.map((c) => `<option ${ed?.category === c ? "selected" : ""}>${c}</option>`).join("")}</select></label>
        <label class="w4">Where<input name="place" maxlength="80" value="${esc(ed?.place)}"></label>
        <label>Cost<input type="number" name="cost" min="0" step="0.01" inputmode="decimal" value="${esc(ed?.cost || "")}"></label>
        <label>Currency<input name="currency" maxlength="3" value="${esc(ed?.currency || t.currency)}"></label>
        <label class="full">Notes<input name="notes" maxlength="200" placeholder="Booking reference, gate, who to meet" value="${esc(ed?.notes)}"></label>
        <div class="actions"><button class="primary">${ed ? "Save stop" : "Add stop"}</button>${ed ? `<button type="button" class="ghost" id="cancelEdit">Cancel</button>` : ""}</div>
      </form>
      <div class="toolbar">
        <button type="button" class="ghost" id="ics">Add trip to calendar (.ics)</button>
        <button type="button" class="ghost" id="print">Print itinerary</button>
        <button type="button" class="ghost" id="editTrip">Edit trip</button>
        <button type="button" class="danger" id="delTrip">Delete trip</button>
      </div>
    </section>
    <aside class="side">
      <div class="panel"><h3>Budget</h3><p class="total">${money(b.total, b.home)}</p>
        <div class="bars">${WP.CATEGORIES.filter((c) => b.byCategory[c] > 0).map((c) => `<div class="b"><span>${c}</span>
          <div class="track"><div class="fill" style="width:${(b.byCategory[c] / maxCat) * 100}%"></div></div><span>${money(b.byCategory[c], b.home)}</span></div>`).join("") || `<p class="sub">Add costs to your stops to see the total here.</p>`}</div>
        ${b.missingRates.length ? `<p class="warn">Add an exchange rate for ${b.missingRates.join(", ")} to include those costs.</p>` : ""}
        ${currencies.length || b.missingRates.length ? `<form class="rates" id="ratesForm">${[...new Set([...currencies, ...b.missingRates])].map((c) => `
          <label>${c}<input type="number" step="0.0001" min="0" name="${c}" value="${t.rates?.[c] ?? ""}"></label><span>${b.home} per 1 ${c}</span><span></span>`).join("")}
          <button class="ghost" style="grid-column:1/-1">Save rates</button></form>` : ""}
      </div>
      <div class="panel"><h3>Packing list</h3>
        <ul class="checklist">${t.packing.map((p) => `<li class="${p.done ? "ok" : ""}"><input type="checkbox" id="p-${p.id}" data-pack="${p.id}" ${p.done ? "checked" : ""}>
          <label for="p-${p.id}" class="sr">${esc(p.text)}</label><span>${esc(p.text)}</span><button type="button" data-unpack="${p.id}" aria-label="Remove ${esc(p.text)}">×</button></li>`).join("")}</ul>
        <form class="inline" id="packForm"><input name="item" maxlength="60" placeholder="Add an item" aria-label="Packing item"><button class="ghost">Add</button></form>
        <form class="inline" id="tplForm" style="margin-top:.5rem"><select name="tpl" aria-label="Packing template">${Object.keys(WP.PACKING).map((k) => `<option>${k}</option>`).join("")}</select><button class="ghost">Add template</button></form>
      </div>
    </aside></div>
    <div class="print-only" hidden></div>`;
  }

  // ---------- day planner view ----------
  function renderDay() {
    const d = state.plannerDate; const day = dayOf(d);
    const ed = editing && day.tasks.find((x) => x.id === editing);
    const week = WP.completion(state.planner, d, 7);
    const isToday = d === today();
    app.innerHTML = `<div class="day-layout"><section aria-labelledby="dayTitle">
      <div class="datenav"><button type="button" id="prevDay" aria-label="Previous day">‹</button>
        <h2 id="dayTitle">${isToday ? "Today" : fmtDay(d, { weekday: "long" })}</h2>
        <button type="button" id="nextDay" aria-label="Next day">›</button></div>
      <p class="sub">${fmtDay(d, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${isToday ? "" : ` <button type="button" class="ghost" id="goToday" style="margin-left:.5rem;padding:.2rem .6rem">Back to today</button>`}</p>
      <div style="height:1.2rem"></div>
      ${lineHTML(day.tasks, { checkbox: true, nowMarker: isToday, metaFn: (x) => [x.priority === "High" ? "High priority" : "", x.carried ? "Moved from yesterday" : ""] }) || `<p class="empty">No plans yet. Add a time block below.</p>`}
      <form class="add panel" id="taskForm" autocomplete="off">
        <h3 class="full">${ed ? "Edit block" : "Add a time block"}</h3>
        <label>Start<input type="time" name="start" value="${esc(ed?.start)}"></label>
        <label>End<input type="time" name="end" value="${esc(ed?.end)}"></label>
        <label class="w3">Task<input name="title" required maxlength="80" placeholder="Gym, call, deep work…" value="${esc(ed?.title)}"></label>
        <label>Priority<select name="priority"><option ${ed?.priority !== "High" ? "selected" : ""}>Normal</option><option ${ed?.priority === "High" ? "selected" : ""}>High</option></select></label>
        <div class="actions"><button class="primary">${ed ? "Save block" : "Add block"}</button>${ed ? `<button type="button" class="ghost" id="cancelEdit">Cancel</button>` : ""}</div>
      </form>
      <div class="toolbar">
        <button type="button" class="ghost" id="carry">Move unfinished to tomorrow</button>
        <button type="button" class="ghost" id="dayIcs">Add day to calendar (.ics)</button>
      </div>
    </section>
    <aside class="side">
      <div class="panel"><h3>Notes for the day</h3><label class="sr" for="note">Notes for the day</label>
        <textarea id="note" placeholder="What happened, what to remember">${esc(day.note)}</textarea></div>
      <div class="panel"><h3>Last 7 days</h3>
        <div class="week">${week.map((w) => `<div class="col ${w.date === d ? "today" : ""}" title="${w.count ? Math.round(w.rate * 100) + "% of " + w.count + " done" : "No plans"}">
          <div class="barv ${w.rate === null ? "none" : ""}" style="height:${w.rate === null ? 2 : Math.max(4, w.rate * 80)}px"></div>${fmtDay(w.date, { weekday: "narrow" })}</div>`).join("")}</div>
        <p class="sub">Share of planned blocks completed each day.</p></div>
    </aside></div>`;
  }

  function render() {
    document.querySelectorAll(".tabs button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === state.view)));
    state.view === "trips" ? renderTrips() : renderDay();
    justAdded = null;
    save();
  }

  // ---------- helpers ----------
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  const fileName = (s) => s.replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "plan";

  function printItinerary() {
    const t = trip(); const box = $(".print-only");
    box.innerHTML = WP.dateRange(t.start, t.end).map((d, k) => `<h3>Day ${k + 1}: ${fmtDay(d, { weekday: "long", day: "numeric", month: "long" })}</h3>
      ${lineHTML(t.days[d] || [], { checkbox: false, metaFn: (i) => [esc(i.place), esc(i.category)] }) || "<p>Free day.</p>"}`).join("");
    const main = $("section", app); main.hidden = true; box.hidden = false;
    window.print();
    main.hidden = false; box.hidden = true;
  }

  const tripDialog = $("#tripDialog");
  function openTripDialog(existing) {
    const f = $("#tripForm"); f.reset();
    $("#tripDialogTitle").textContent = existing ? "Edit trip" : "New trip";
    $("#tripDialogOk").textContent = existing ? "Save trip" : "Create trip";
    const start = existing?.start || WP.addDays(today(), 14);
    f.name.value = existing?.name || ""; f.start.value = start; f.end.value = existing?.end || WP.addDays(start, 3);
    f.currency.value = existing?.currency || "GBP";
    tripDialog.dataset.editing = existing ? existing.id : "";
    tripDialog.showModal();
  }
  tripDialog.addEventListener("close", () => {
    if (tripDialog.returnValue !== "ok") return;
    const f = $("#tripForm"); let start = f.start.value, end = f.end.value;
    if (end < start) [start, end] = [end, start];
    const data = { name: f.name.value.trim(), start, end, currency: f.currency.value.trim().toUpperCase() };
    const id = tripDialog.dataset.editing;
    if (id) { const t = state.trips.find((x) => x.id === id); Object.assign(t, data); t.sample = false; }
    else {
      const t = { id: WP.uid(), ...data, rates: {}, days: {}, packing: WP.PACKING.City.map((x) => ({ id: WP.uid(), text: x, done: false })) };
      state.trips.unshift(t); state.activeTrip = t.id; state.activeDay = t.start;
    }
    render();
  });

  // ---------- events ----------
  document.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-view]"); if (!b) return;
    state.view = b.dataset.view; editing = null; render();
  });

  app.addEventListener("click", (e) => {
    const el = e.target.closest("button, input[type=checkbox]"); if (!el) return;
    const t = trip();
    if (el.dataset.trip) { state.activeTrip = el.dataset.trip; editing = null; return render(); }
    if (el.dataset.day) { state.activeDay = el.dataset.day; editing = null; return render(); }
    if (el.id === "newTrip") return openTripDialog(null);
    if (el.id === "editTrip") return openTripDialog(t);
    if (el.id === "delTrip") {
      if (!confirm(`Delete "${t.name}" and everything in it?`)) return;
      state.trips = state.trips.filter((x) => x.id !== t.id); state.activeTrip = state.trips[0]?.id || null; return render();
    }
    if (el.id === "ics") {
      const events = Object.entries(t.days).flatMap(([date, items]) => items.map((i) => ({ ...i, date })));
      return download(`${fileName(t.name)}.ics`, WP.toICS(events, t.name), "text/calendar");
    }
    if (el.id === "print") return printItinerary();
    if (el.id === "cancelEdit") { editing = null; return render(); }
    if (el.dataset.pack) { const p = t.packing.find((x) => x.id === el.dataset.pack); p.done = el.checked; return render(); }
    if (el.dataset.unpack) { t.packing = t.packing.filter((x) => x.id !== el.dataset.unpack); return render(); }
    if (el.id === "prevDay" || el.id === "nextDay") { state.plannerDate = WP.addDays(state.plannerDate, el.id === "prevDay" ? -1 : 1); editing = null; return render(); }
    if (el.id === "goToday") { state.plannerDate = today(); return render(); }
    if (el.id === "carry") {
      const d = state.plannerDate; const moved = WP.carryOver(dayOf(d).tasks);
      if (!moved.length) { el.textContent = "Everything is done"; return; }
      dayOf(WP.addDays(d, 1)).tasks.push(...moved);
      dayOf(d).tasks = dayOf(d).tasks.filter((x) => x.done);
      state.plannerDate = WP.addDays(d, 1); return render();
    }
    if (el.id === "dayIcs") {
      const d = state.plannerDate;
      return download(`Plan_${d}.ics`, WP.toICS(dayOf(d).tasks.map((x) => ({ ...x, date: d })), `Plan for ${d}`), "text/calendar");
    }
    const row = el.closest(".stop"); if (!row) return;
    const list = state.view === "trips" ? t.days[state.activeDay] : dayOf(state.plannerDate).tasks;
    const item = list.find((x) => x.id === row.dataset.id);
    if (el.dataset.act === "done") { item.done = el.checked; return render(); }
    if (el.dataset.act === "edit") {
      editing = item.id; render();
      const form = $("form.add"); form.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      return form.title.focus();
    }
    if (el.dataset.act === "del") {
      const i = list.indexOf(item); list.splice(i, 1); if (editing === item.id) editing = null; return render();
    }
  });

  app.addEventListener("submit", (e) => {
    e.preventDefault(); const f = e.target; const t = trip();
    if (f.id === "stopForm" || f.id === "taskForm") {
      const fd = Object.fromEntries(new FormData(f));
      fd.title = fd.title.trim(); if (!fd.title) return;
      if (fd.currency) fd.currency = fd.currency.trim().toUpperCase() || t.currency;
      const list = f.id === "stopForm" ? t.days[state.activeDay] : dayOf(state.plannerDate).tasks;
      if (editing) Object.assign(list.find((x) => x.id === editing), fd);
      else { const n = { id: WP.uid(), done: false, ...fd }; list.push(n); justAdded = n.id; }
      if (t) t.sample = false;
      editing = null; render();
      const nf = $("form.add"); nf && nf.title.focus();
    }
    if (f.id === "ratesForm") {
      for (const [k, v] of new FormData(f)) { if (v !== "") t.rates[k] = Number(v); else delete t.rates[k]; }
      render();
    }
    if (f.id === "packForm" && f.item.value.trim()) { t.packing.push({ id: WP.uid(), text: f.item.value.trim(), done: false }); render(); $("#packForm").item.focus(); }
    if (f.id === "tplForm") {
      const have = new Set(t.packing.map((p) => p.text));
      WP.PACKING[f.tpl.value].filter((x) => !have.has(x)).forEach((x) => t.packing.push({ id: WP.uid(), text: x, done: false }));
      render();
    }
  });

  app.addEventListener("input", (e) => { if (e.target.id === "note") { dayOf(state.plannerDate).note = e.target.value; save(); } });

  $("#backup").addEventListener("click", () => download(`waypoints_backup_${today()}.json`, JSON.stringify(state, null, 1), "application/json"));
  $("#restore").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.trips) || typeof data.planner !== "object") throw new Error("not a Waypoints backup");
      if (!confirm("Replace everything here with this backup?")) return;
      state = data; render();
    } catch (err) { alert(`That file could not be restored: ${err.message}.`); }
    e.target.value = "";
  });

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {});
  render();
})();

"use strict";

const API = "https://api.frankfurter.dev/v2/";
const DAY = 86_400_000;
const locale = "en-AU";
const longDate = new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" });
const shortDate = new Intl.DateTimeFormat(locale, { day: "numeric", month: "short", timeZone: "UTC" });
const monthDate = new Intl.DateTimeFormat(locale, { month: "short", year: "2-digit", timeZone: "UTC" });
const rateFormat = new Intl.NumberFormat(locale, { maximumSignificantDigits: 7 });
const percentFormat = new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
const popular = ["AUD", "USD", "EUR", "GBP", "LKR", "INR", "JPY", "CAD"];
const aliases = { GBP: "UK Britain England Scotland Wales", USD: "USA America United States of America", EUR: "Europe European Union", KRW: "South Korea", KPW: "North Korea", CZK: "Czech Republic", MMK: "Burma", TRY: "Turkey", CNY: "RMB renminbi" };
const byId = (id) => document.getElementById(id);
const amountInput = byId("amount");
const dateInput = byId("compare-date");
const frame = byId("chart-frame");
const canvas = byId("history-canvas");
const tooltip = byId("chart-tooltip");
const periodButtons = [...byId("periods").querySelectorAll("button")];
const dialog = byId("currency-dialog");
const search = byId("currency-search");
const options = byId("currency-options");
const inputFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
const numbers = new Map();
const requestCache = new Map();
const requests = {};

const countries = Object.fromEntries(Object.entries(currencyCatalog).map(([code, [name, flags, regions, label]]) => {
  const regionList = regions.map((region) => regionNames.of(region));
  const flagRegion = flags.toUpperCase();
  const country = label || (regions.includes(flagRegion) ? regionNames.of(flagRegion) : (regionList[0] || ""));
  return [code, { name, flags: flags.split(" ").filter(Boolean), country, query: normalize([code, name, country, ...regionList, aliases[code] || ""].join(" ")) }];
}));
const currencyCodes = Object.keys(countries);
const currentDate = new Date();
const today = dateKey(new Date(Date.UTC(currentDate.getFullYear(), currentDate.getMonth(), currentDate.getDate())));
const state = {
  from: "AUD",
  to: "LKR",
  date: periodStart("month"),
  start: periodStart("month"),
  period: "month",
  amount: 1000,
  latest: null,
  historical: null,
  points: [],
  group: "",
  activePoint: -1,
  coordinates: []
};
let currencySide = "from";
let dialogTrigger;
let keyboardPoint = -1;

function normalize(value) {
  return value.toLocaleLowerCase("en").normalize("NFD").replace(/\p{Diacritic}/gu, "");
}

function dateKey(date) {
  return date.toISOString().slice(0, 10);
}

function timestamp(date) {
  return Date.parse(date + "T00:00:00Z");
}

function dateString(date, formatter = longDate) {
  return formatter.format(timestamp(date));
}

function periodStart(period) {
  const end = new Date(timestamp(today));
  if (period === "week") return dateKey(new Date(+end - 7 * DAY));
  const months = { month: 1, quarter: 3, year: 12 }[period];
  const first = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - months, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  first.setUTCDate(Math.min(end.getUTCDate(), lastDay));
  return dateKey(first);
}

function formatter(currency, withCode = true, signed = false) {
  const key = [currency, withCode, signed].join("-");
  if (!numbers.has(key)) {
    const digits = new Intl.NumberFormat(locale, { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
    const settings = { minimumFractionDigits: digits, maximumFractionDigits: digits, signDisplay: signed ? "exceptZero" : "auto" };
    if (withCode) Object.assign(settings, { style: "currency", currency, currencyDisplay: "code" });
    numbers.set(key, new Intl.NumberFormat(locale, settings));
  }
  return numbers.get(key);
}

function valueText(node, amount, withCode, signed) {
  node.textContent = amount === null || !Number.isFinite(amount) ? "—" : formatter(state.to, withCode, signed).format(amount || 0);
}

function createFlag(code) {
  const flagGroup = document.createElement("span");
  flagGroup.className = "flag-group";
  flagGroup.setAttribute("aria-hidden", "true");
  for (const flag of countries[code].flags) {
    const image = new Image(28, 21);
    image.className = "flag";
    image.src = "./assets/flags/" + flag + ".png";
    image.alt = "";
    image.decoding = "async";
    flagGroup.append(image);
  }
  if (!flagGroup.children.length) {
    flagGroup.innerHTML = '<svg class="region-icon" viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c-4 4-4 14 0 18 4-4 4-14 0-18Z"/></svg>';
  }
  return flagGroup;
}

function renderPair() {
  for (const side of ["from", "to"]) {
    const code = state[side];
    const country = countries[code];
    const button = byId(side + "-button");
    const oldFlag = button.querySelector(".flag-group, .flag");
    oldFlag.replaceWith(createFlag(code));
    button.querySelector(":scope > span:nth-child(2)").textContent = code;
    button.setAttribute("aria-label", (side === "from" ? "From" : "To") + " currency, " + country.name + " (" + code + ")");
    byId(side + "-country").textContent = country.country;
  }
  byId("pair-label").textContent = state.from + " to " + state.to;
}

function renderComparison() {
  const { latest, historical, amount, date, from, to } = state;
  const now = latest && amount !== null ? amount * latest.rate : null;
  const then = historical && amount !== null ? amount * historical.rate : null;
  valueText(byId("result"), now, false);
  valueText(byId("now-value"), now);
  valueText(byId("then-value"), then);
  const rateLabel = latest ? "1 " + from + " = " + rateFormat.format(latest.rate) + " " + to : "";
  const latestMessage = state.latestState === "missing" ? "No latest rate for this pair." : "Couldn’t load the latest rate.";
  byId("unit-rate").textContent = rateLabel || (state.latestState === "loading" ? "Fetching the latest reference rate…" : latestMessage);
  byId("retry").hidden = ![state.latestState, state.historicalState, state.chartState].includes("error");
  byId("data-status").dataset.state = latest ? "ready" : (state.latestState === "loading" ? "loading" : "error");
  byId("data-status-text").textContent = latest ? "As of " + dateString(latest.date) : (state.latestState === "loading" ? "Loading rates" : "Rate unavailable");
  byId("then-date").textContent = dateString(historical?.date || date);
  byId("now-date").textContent = latest ? dateString(latest.date) : "Latest reference rate";

  const digits = formatter(to).resolvedOptions().maximumFractionDigits;
  const precision = 10 ** digits;
  const delta = now === null || then === null ? null : (Math.round(now * precision) - Math.round(then * precision)) / precision;
  valueText(byId("delta-value"), delta, true, true);
  byId("difference").dataset.direction = delta > 0 ? "up" : (delta < 0 ? "down" : "neutral");
  const rateChange = latest && historical ? (latest.rate - historical.rate) / historical.rate : null;
  byId("delta-note").textContent = rateChange === null ? "Change in converted amount" : percentFormat.format(rateChange) + " in the reference rate";

  let note = "";
  if (state.historicalState === "loading") note = "Looking up the selected date…";
  if (state.historicalState === "missing") note = "No rate was available on or near " + dateString(date) + ". Try a more recent date.";
  if (state.historicalState === "error") note = "Couldn’t load the rate for that date.";
  if (historical && historical.date !== date) note = "Showing the rate from " + dateString(historical.date) + ", the closest available date before " + dateString(date) + ".";
  byId("comparison-note").hidden = !note;
  byId("comparison-note").textContent = note;
}

async function fetchRates(path, request) {
  const cached = requestCache.get(path);
  if (cached && Date.now() - cached.time < 10 * 60 * 1000) return cached.data;
  const signal = typeof AbortSignal.any === "function"
    ? AbortSignal.any([request.signal, AbortSignal.timeout(15_000)])
    : request.signal;
  const response = await fetch(API + path, { signal });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error("Rates returned status " + response.status);
  const data = await response.json();
  requestCache.set(path, { data, time: Date.now() });
  if (requestCache.size > 80) requestCache.delete(requestCache.keys().next().value);
  return data;
}

async function runRequest(kind, path, onSuccess, onError) {
  requests[kind]?.abort();
  const request = new AbortController();
  requests[kind] = request;
  try {
    const result = await path(request);
    if (!request.signal.aborted) onSuccess(result);
  } catch {
    if (!request.signal.aborted) onError();
  }
}

function validRate(row) {
  return row && typeof row.date === "string" && Number.isFinite(timestamp(row.date)) && Number.isFinite(row.rate) && row.rate > 0;
}

function seriesPath(from, to, start, end, group = "") {
  const params = new URLSearchParams({ base: from, quotes: to, from: start, to: end });
  if (group) params.set("group", group);
  return "rates?" + params;
}

function pairPath(from, to) {
  return "rate/" + from + "/" + to;
}

function loadLatest() {
  state.latest = null;
  state.latestState = "loading";
  const { from, to } = state;
  runRequest("latest", (request) => from === to ? { date: today, rate: 1 } : fetchRates(pairPath(from, to), request), (row) => {
    state.latest = validRate(row) ? row : null;
    state.latestState = state.latest ? "ready" : "missing";
    renderComparison();
  }, () => {
    state.latestState = "error";
    renderComparison();
  });
}

function loadHistorical() {
  const { from, to, date } = state;
  state.historical = null;
  state.historicalState = "loading";
  renderComparison();
  runRequest("historical", async (request) => {
    if (from === to) return { date, rate: 1 };
    const row = await fetchRates(pairPath(from, to) + "?date=" + date, request);
    if (validRate(row) && row.date <= date) return row;
    const earliest = dateKey(new Date(timestamp(date) - 14 * DAY));
    const previous = await fetchRates(seriesPath(from, to, earliest, date), request);
    return (previous || []).filter((item) => validRate(item) && item.date <= date).sort((a, b) => b.date.localeCompare(a.date))[0];
  }, (row) => {
    state.historical = row || null;
    state.historicalState = row ? "ready" : "missing";
    renderComparison();
    drawChart();
  }, () => {
    state.historicalState = "error";
    renderComparison();
  });
}

function setChartState(status, message = "") {
  state.chartState = status;
  frame.dataset.state = status;
  byId("chart-state").textContent = message;
  renderComparison();
}

function loadChart() {
  const { from, to, start } = state;
  const span = (timestamp(today) - timestamp(start)) / DAY;
  const group = span > 1100 ? "month" : (span > 400 ? "week" : "");
  state.group = group;
  state.points = [];
  state.coordinates = [];
  state.activePoint = -1;
  keyboardPoint = -1;
  tooltip.hidden = true;
  setChartState("loading", "Loading exchange rate history…");
  runRequest("chart", (request) => {
    if (from === to) {
      const count = Math.min(30, span + 1);
      return Array.from({ length: count }, (_, index) => ({ date: dateKey(new Date(timestamp(start) + Math.round(span * index / Math.max(count - 1, 1)) * DAY)), rate: 1 }));
    }
    return fetchRates(seriesPath(from, to, start, today, group), request);
  }, (result) => {
    state.points = (result || []).filter(validRate).map((row) => ({
      ...row,
      date: group && row.date < start ? start : row.date
    })).sort((a, b) => a.date.localeCompare(b.date));
    setChartState(state.points.length ? "ready" : "missing", "No history was available for this range.");
    const cadence = group === "month" ? "Monthly average" : (group === "week" ? "Weekly average" : "Daily reference rate");
    byId("chart-legend").textContent = cadence;
    canvas.setAttribute("aria-label", "Exchange rate history, " + from + " to " + to + ". Use left and right arrow keys to explore and Enter to compare.");
    drawChart();
  }, () => setChartState("error", "Couldn’t load the exchange rate history."));
}

function loadPair() {
  renderPair();
  loadLatest();
  loadHistorical();
  loadChart();
}

function setDate(date, period = null, keepChart = false) {
  if (!date || date < dateInput.min || date > dateInput.max) return;
  const oldStart = state.start;
  const oldDate = state.date;
  state.date = date;
  state.period = period;
  dateInput.value = date;
  periodButtons.forEach((button) => button.setAttribute("aria-pressed", String(button.dataset.period === period)));
  if (!keepChart) state.start = date;
  if (date !== oldDate || state.historicalState === "error") loadHistorical();
  if (state.start !== oldStart || state.chartState === "error") loadChart();
  drawChart();
}

function tickStep(span) {
  const rough = span / 4;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  return [1, 2, 2.5, 5, 10].find((factor) => factor * magnitude >= rough) * magnitude;
}

function drawChart() {
  if (!state.points.length) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(width * pixelRatio);
  canvas.height = Math.round(height * pixelRatio);
  const context = canvas.getContext("2d");
  context.scale(pixelRatio, pixelRatio);
  const css = getComputedStyle(document.documentElement);
  const color = (name) => css.getPropertyValue(name).trim();
  context.font = "11px " + css.fontFamily;
  const values = state.points.map((point) => point.rate);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const extra = (max - min || max * .14) * .17;
  const step = tickStep(max - min + extra * 2);
  const floor = Math.max(0, Math.floor((min - extra) / step) * step);
  const ceiling = Math.ceil((max + extra) / step) * step;
  const ticks = Array.from({ length: Math.round((ceiling - floor) / step) + 1 }, (_, i) => ceiling - i * step);
  const tickLabels = ticks.map((tick) => rateFormat.format(Math.max(0, tick)));
  const left = 5;
  const right = width - Math.max(...tickLabels.map((label) => context.measureText(label).width)) - 14;
  const top = 13;
  const bottom = height - 24;
  const timeStart = Math.max(timestamp(state.start), Math.min(timestamp(state.points[0].date), timestamp(today)));
  const timeEnd = timestamp(today);
  const xFor = (date) => timeEnd === timeStart ? (left + right) / 2 : left + Math.max(0, timestamp(date) - timeStart) * (right - left) / (timeEnd - timeStart);
  const yFor = (value) => top + (ceiling - value) * (bottom - top) / (ceiling - floor);

  context.lineWidth = 1;
  context.strokeStyle = color("--grid");
  context.fillStyle = color("--subtle");
  context.textBaseline = "middle";
  ticks.forEach((tick, index) => {
    const y = yFor(tick);
    context.beginPath();
    context.moveTo(left, y);
    context.lineTo(right, y);
    context.stroke();
    context.fillText(tickLabels[index], right + 8, y);
  });

  const coordinates = state.points.map((point) => ({ x: xFor(point.date), y: yFor(point.rate) }));
  state.coordinates = coordinates;
  const stepCount = timeEnd === timeStart ? 1 : (width < 400 ? 3 : 5);
  const dateFormat = timeEnd - timeStart > 460 * DAY ? monthDate : shortDate;
  for (let i = 0; i < stepCount; i++) {
    const progress = i / Math.max(1, stepCount - 1);
    const day = Math.round((timeStart + progress * (timeEnd - timeStart)) / DAY) * DAY;
    context.textAlign = i === 0 ? "left" : (i === stepCount - 1 ? "right" : "center");
    context.fillText(dateFormat.format(day), left + progress * (right - left), height - 9);
  }
  context.textAlign = "left";

  const line = new Path2D();
  line.moveTo(coordinates[0].x, coordinates[0].y);
  for (const point of coordinates.slice(1)) line.lineTo(point.x, point.y);
  const area = new Path2D(line);
  area.lineTo(coordinates.at(-1).x, bottom);
  area.lineTo(coordinates[0].x, bottom);
  area.closePath();
  const gradient = context.createLinearGradient(0, top, 0, bottom);
  gradient.addColorStop(0, color("--chart-fill"));
  gradient.addColorStop(1, color("--panel"));
  context.fillStyle = gradient;
  context.fill(area);
  context.strokeStyle = color("--chart-line");
  context.lineWidth = 2;
  context.lineJoin = "round";
  context.lineCap = "round";
  context.stroke(line);

  const comparisonDate = state.historical?.date || state.date;
  const selected = state.points.findIndex((point) => point.date === comparisonDate);
  const active = state.activePoint >= 0 ? state.activePoint : selected;
  const marker = coordinates[active] || coordinates.at(-1);
  if (active >= 0) {
    context.setLineDash([3, 4]);
    context.beginPath();
    context.moveTo(marker.x, top);
    context.lineTo(marker.x, bottom);
    context.strokeStyle = color("--accent");
    context.lineWidth = 1;
    context.stroke();
    context.setLineDash([]);
  }
  context.beginPath();
  context.arc(marker.x, marker.y, active >= 0 ? 4.4 : 3.7, 0, 2 * Math.PI);
  context.fillStyle = color("--chart-line");
  context.fill();
  context.strokeStyle = color("--panel");
  context.lineWidth = 1.5;
  context.stroke();
}

function pointAt(event) {
  const x = event.clientX - canvas.getBoundingClientRect().left;
  return state.coordinates.reduce((hit, point, index, all) => hit < 0 || Math.abs(point.x - x) < Math.abs(all[hit].x - x) ? index : hit, -1);
}

function showPoint(index, announce = false) {
  if (!state.points[index]) return;
  state.activePoint = index;
  drawChart();
  const point = state.points[index];
  const { x, y } = state.coordinates[index];
  const day = dateString(point.date, shortDate);
  const value = rateFormat.format(point.rate) + " " + state.to;
  byId("tooltip-date").textContent = day + (state.group ? " · " + state.group + " average" : "");
  byId("tooltip-rate").textContent = value;
  tooltip.hidden = false;
  tooltip.style.left = Math.max(0, Math.min(frame.clientWidth - tooltip.offsetWidth, x + 10)) + "px";
  tooltip.style.top = Math.max(0, y - tooltip.offsetHeight - 9) + "px";
  if (announce) byId("chart-announcement").textContent = dateString(point.date) + ", " + value;
}

function clearPoint() {
  state.activePoint = -1;
  tooltip.hidden = true;
  drawChart();
}

function selectPoint(index) {
  if (!state.points[index]) return;
  const date = state.points[index].date;
  setDate(date, date === state.start ? state.period : null, true);
}

function renderOptions() {
  const words = normalize(search.value.trim()).split(/\s+/).filter(Boolean);
  const matches = currencyCodes.filter((code) => words.every((word) => countries[code].query.includes(word)));
  const exact = matches.indexOf(search.value.trim().toUpperCase());
  if (exact > 0) matches.unshift(matches.splice(exact, 1)[0]);
  const current = state[currencySide];
  const fragment = document.createDocumentFragment();
  const addGroup = (label, codes) => {
    if (label) {
      const title = document.createElement("p");
      title.className = "option-group-title";
      title.textContent = label;
      fragment.append(title);
    }
    for (const code of codes) {
      const { name, country } = countries[code];
      const button = document.createElement("button");
      button.type = "button";
      button.className = "currency-option";
      button.dataset.code = code;
      if (code === current) button.setAttribute("aria-current", "true");
      const labels = document.createElement("span");
      labels.className = "option-label";
      const title = document.createElement("strong");
      title.textContent = name;
      labels.append(title);
      if (country) {
        const subtitle = document.createElement("small");
        subtitle.textContent = country;
        labels.append(subtitle);
      }
      const abbreviation = document.createElement("span");
      abbreviation.className = "option-code";
      abbreviation.textContent = code;
      button.append(createFlag(code), labels, abbreviation);
      fragment.append(button);
    }
  };
  if (!words.length) {
    addGroup("Popular currencies", popular);
    addGroup("All other currencies", matches.filter((code) => !popular.includes(code)));
  } else if (matches.length) {
    addGroup("", matches);
  } else {
    const empty = document.createElement("p");
    empty.className = "empty-search";
    empty.textContent = "No currencies match your search.";
    fragment.append(empty);
  }
  options.replaceChildren(fragment);
  options.scrollTop = 0;
  byId("search-status").textContent = matches.length + (matches.length === 1 ? " currency" : " currencies") + " found";
}

function chooseCurrency(code) {
  if (!code) return;
  dialog.close();
  if (state[currencySide] === code) return;
  state[currencySide] = code;
  loadPair();
}

function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  const next = theme === "dark" ? "light" : "dark";
  const label = "Switch to " + next + " theme";
  const button = byId("theme-toggle");
  button.title = label;
  button.setAttribute("aria-label", label);
  drawChart();
}

amountInput.addEventListener("input", () => {
  const value = amountInput.value.trim();
  const numeric = value.replaceAll(",", "");
  const valid = /^(?:\d{1,12}(?:\.\d{0,6})?|\.\d{1,6})$/.test(numeric) && (!value.includes(",") || /^\d{1,3}(?:,\d{3})+(?:\.\d{0,6})?$/.test(value));
  state.amount = valid ? Number(numeric) : null;
  byId("amount-error").hidden = valid || !value;
  amountInput.setAttribute("aria-invalid", String(!valid && !!value));
  renderComparison();
});
amountInput.addEventListener("blur", () => {
  if (state.amount !== null) amountInput.value = inputFormat.format(state.amount);
});

for (const side of ["from", "to"]) {
  byId(side + "-button").addEventListener("click", (event) => {
    currencySide = side;
    dialogTrigger = event.currentTarget;
    byId("dialog-title").textContent = side === "from" ? "Select sending currency" : "Select receiving currency";
    search.value = "";
    renderOptions();
    dialog.showModal();
  });
}
dialog.addEventListener("close", () => dialogTrigger.focus());
dialog.addEventListener("click", (event) => {
  if (event.target !== dialog) return;
  const box = dialog.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) dialog.close();
});
search.addEventListener("input", renderOptions);
options.addEventListener("click", (event) => chooseCurrency(event.target.closest("button")?.dataset.code));
dialog.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    event.preventDefault();
    dialog.close();
    return;
  }
  const buttons = [...options.querySelectorAll("button")];
  if (event.target === search && event.key === "Enter") {
    event.preventDefault();
    chooseCurrency(buttons[0]?.dataset.code);
  }
  if (!["ArrowUp", "ArrowDown"].includes(event.key)) return;
  if (event.target !== search && !options.contains(event.target)) return;
  event.preventDefault();
  const index = buttons.indexOf(document.activeElement);
  if (event.key === "ArrowUp" && index === 0) search.focus();
  else buttons[Math.max(0, Math.min(buttons.length - 1, index + (event.key === "ArrowDown" ? 1 : -1)))]?.focus();
});

byId("swap").addEventListener("click", () => {
  [state.from, state.to] = [state.to, state.from];
  loadPair();
});
byId("retry").addEventListener("click", loadPair);
dateInput.min = "1948-01-01";
dateInput.max = today;
dateInput.value = state.date;
dateInput.addEventListener("change", () => {
  if (dateInput.validity.valid && dateInput.value) setDate(dateInput.value);
  else dateInput.value = state.date;
});
for (const button of periodButtons) {
  button.addEventListener("click", () => setDate(periodStart(button.dataset.period), button.dataset.period));
}

canvas.addEventListener("pointermove", (event) => {
  if (event.pointerType !== "touch") showPoint(pointAt(event));
});
canvas.addEventListener("pointerleave", clearPoint);
canvas.addEventListener("blur", clearPoint);
canvas.addEventListener("click", (event) => {
  const index = pointAt(event);
  showPoint(index);
  selectPoint(index);
});
canvas.addEventListener("keydown", (event) => {
  const end = state.points.length - 1;
  if (end < 0) return;
  if (event.key === "Escape") clearPoint();
  else if (["ArrowLeft", "ArrowRight", "Home", "End", "Enter", " "].includes(event.key)) {
    event.preventDefault();
    if (event.key === "Enter" || event.key === " ") {
      selectPoint(keyboardPoint >= 0 ? keyboardPoint : 0);
      return;
    }
    if (event.key === "Home") keyboardPoint = 0;
    else if (event.key === "End") keyboardPoint = end;
    else if (event.key === "ArrowLeft") keyboardPoint = keyboardPoint < 0 ? end : Math.max(0, keyboardPoint - 1);
    else keyboardPoint = Math.min(end, keyboardPoint + 1);
    showPoint(keyboardPoint, true);
  }
});
new ResizeObserver(() => drawChart()).observe(frame);

try {
  if (localStorage.getItem("currency-timeline-theme") === "light") applyTheme("light");
} catch {
  // Theme changes remain available when storage is disabled.
}
byId("theme-toggle").addEventListener("click", () => {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  applyTheme(next);
  try {
    localStorage.setItem("currency-timeline-theme", next);
  } catch {
    // The current theme still applies.
  }
});

loadPair();

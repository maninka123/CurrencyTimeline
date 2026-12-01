"use strict";

const routeCanvas = document.getElementById("route-map");
const radians = Math.PI / 180;
const sharedLocations = {
  ANG: [16.1, -66],
  XAF: [4.1, 16.6],
  XCD: [15.9, -61.5],
  XCG: [16.1, -66],
  XOF: [12.7, -5.1]
};

function globeVector(latitude, longitude) {
  const lat = latitude * radians;
  const lon = longitude * radians;
  return [Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat)];
}

const landVectors = mapLand.flatMap(([lat, ...longitudes]) => longitudes.map((lon) => globeVector(lat, lon)));
const meridians = Array.from({ length: 12 }, (_, i) =>
  Array.from({ length: 61 }, (_, j) => globeVector(j * 3 - 90, i * 30)));
const parallels = Array.from({ length: 5 }, (_, i) =>
  Array.from({ length: 121 }, (_, j) => globeVector(i * 30 - 60, j * 3)));
let routePlaces = [];

function updateRouteMap(fromCode, from, toCode, to) {
  const place = (code, currency) => {
    const coordinates = sharedLocations[code] || regionLocations[currency.flags[0]?.toUpperCase()];
    return { code, vector: coordinates ? globeVector(...coordinates) : null };
  };
  routePlaces = [place(fromCode, from), place(toCode, to)];
  document.getElementById("map-from-name").textContent = from.country || fromCode;
  document.getElementById("map-to-name").textContent = to.country || toCode;
  drawRouteMap();
}

function routeProjection(from, to, centerX, centerY, radius) {
  let center = from || to || globeVector(22, 8);
  if (from && to) {
    center = from.map((component, i) => component + to[i]);
    if (Math.hypot(...center) < .001) center = [-from[1], from[0], 0];
  }
  const longitude = Math.atan2(center[1], center[0]);
  const latitude = Math.atan2(center[2], Math.hypot(center[0], center[1]));
  const east = [-Math.sin(longitude), Math.cos(longitude), 0];
  const north = [-Math.sin(latitude) * east[1], Math.sin(latitude) * east[0], Math.cos(latitude)];
  const front = globeVector(latitude / radians, longitude / radians);
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return (vector) => ({
    x: centerX + radius * dot(vector, east),
    y: centerY - radius * dot(vector, north),
    depth: dot(vector, front)
  });
}

function drawRouteArrow(context, from, to, color, height) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  const midY = (from.y + to.y) / 2;
  const side = midY < height * .25 ? -1 : 1;
  const offset = side * Math.min(35, Math.max(12, distance * .27));
  const control = { x: (from.x + to.x) / 2 + dy / distance * offset, y: midY - dx / distance * offset };
  const angle = Math.atan2(to.y - control.y, to.x - control.x);
  const arrival = { x: to.x - Math.cos(angle) * 7, y: to.y - Math.sin(angle) * 7 };
  context.strokeStyle = color;
  context.lineWidth = 1.8;
  context.lineCap = "round";
  context.lineJoin = "round";
  context.beginPath();
  context.moveTo(from.x, from.y);
  context.quadraticCurveTo(control.x, control.y, arrival.x, arrival.y);
  context.stroke();
  context.beginPath();
  context.moveTo(arrival.x - 5.5 * Math.cos(angle - .59), arrival.y - 5.5 * Math.sin(angle - .59));
  context.lineTo(arrival.x, arrival.y);
  context.lineTo(arrival.x - 5.5 * Math.cos(angle + .59), arrival.y - 5.5 * Math.sin(angle + .59));
  context.stroke();
}

function drawRouteMap() {
  if (!routePlaces.length) return;
  const width = routeCanvas.clientWidth;
  const height = routeCanvas.clientHeight;
  const context = routeCanvas.getContext("2d");
  if (!width || !height || !context) return;
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  routeCanvas.width = Math.round(width * ratio);
  routeCanvas.height = Math.round(height * ratio);
  context.scale(ratio, ratio);

  const styles = getComputedStyle(document.documentElement);
  const color = (property) => styles.getPropertyValue(property).trim();
  const x = width / 2;
  const y = height / 2;
  const radius = Math.min(height * .454, width * .34);
  const project = routeProjection(routePlaces[0].vector, routePlaces[1].vector, x, y, radius);
  const accent = color("--chart-line");
  const landColor = color("--map-land");
  const ocean = color("--map-ocean");
  context.save();
  context.translate(x, y);
  context.scale(1.85, 1);
  const halo = context.createRadialGradient(0, 0, 0, 0, 0, height / 2);
  halo.addColorStop(0, color("--map-halo"));
  halo.addColorStop(1, "transparent");
  context.fillStyle = halo;
  context.fillRect(-width / 2, -height / 2, width, height);
  context.restore();

  context.strokeStyle = landColor;
  for (const [scale, opacity] of [[1.65, .28], [1.9, .16]]) {
    context.globalAlpha = opacity;
    context.beginPath();
    context.ellipse(x, y, Math.min(radius * scale, width * .46), radius * (scale - 1.2), -.22, 0, Math.PI * 2);
    context.stroke();
  }
  context.globalAlpha = 1;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fillStyle = ocean;
  context.fill();
  context.strokeStyle = landColor;
  context.globalAlpha = .46;
  context.stroke();

  context.globalAlpha = .18;
  for (const line of [...meridians, ...parallels]) {
    context.beginPath();
    let previousVisible = false;
    for (const vector of line) {
      const point = project(vector);
      if (point.depth >= 0) {
        if (previousVisible) context.lineTo(point.x, point.y);
        else context.moveTo(point.x, point.y);
      }
      previousVisible = point.depth >= 0;
    }
    context.stroke();
  }

  context.fillStyle = landColor;
  for (const vector of landVectors) {
    const point = project(vector);
    if (point.depth <= .045) continue;
    context.globalAlpha = .32 + point.depth * .52;
    context.beginPath();
    context.arc(point.x, point.y, .45 + point.depth * radius * .007, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;

  const [from, to] = routePlaces.map((place) => place.vector && { ...project(place.vector), code: place.code });
  const distance = from && to ? Math.hypot(to.x - from.x, to.y - from.y) : 0;
  if (distance >= 4) drawRouteArrow(context, from, to, accent, height);
  const drawMarker = (point, source, label = point?.code) => {
    if (!point) return;
    context.beginPath();
    context.arc(point.x, point.y, 4.4, 0, Math.PI * 2);
    context.fillStyle = source ? ocean : accent;
    context.strokeStyle = source ? accent : ocean;
    context.lineWidth = 1.7;
    context.fill();
    context.stroke();
    context.font = "650 11px " + styles.fontFamily;
    context.textBaseline = "middle";
    context.textAlign = source ? "right" : "left";
    const labelX = point.x + (source ? -8 : 8);
    const labelY = point.y + (distance < 22 ? (source ? 8 : -8) : 0);
    context.strokeStyle = ocean;
    context.lineWidth = 3.4;
    context.strokeText(label, labelX, labelY);
    context.fillStyle = color("--text");
    context.fillText(label, labelX, labelY);
  };
  if (from && to && distance < 4) {
    drawMarker(from, false, from.code === to.code ? from.code : from.code + " / " + to.code);
  } else {
    drawMarker(from, true);
    drawMarker(to, false);
  }
}

new ResizeObserver(drawRouteMap).observe(routeCanvas);

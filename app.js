const starCatalog = [
  { name: "Sirius", ra: 6.7525, dec: -16.7161, mag: -1.46 },
  { name: "Canopus", ra: 6.3992, dec: -52.6957, mag: -0.74 },
  { name: "Arcturus", ra: 14.261, dec: 19.1824, mag: -0.05 },
  { name: "Vega", ra: 18.6156, dec: 38.7837, mag: 0.03 },
  { name: "Capella", ra: 5.2782, dec: 45.9979, mag: 0.08 },
  { name: "Rigel", ra: 5.2423, dec: -8.2016, mag: 0.12 },
  { name: "Procyon", ra: 7.655, dec: 5.225, mag: 0.34 },
  { name: "Betelgeuse", ra: 5.9195, dec: 7.4071, mag: 0.42 },
  { name: "Achernar", ra: 1.6286, dec: -57.2368, mag: 0.46 },
  { name: "Hadar", ra: 14.0637, dec: -60.3731, mag: 0.61 },
  { name: "Altair", ra: 19.8464, dec: 8.8683, mag: 0.76 },
  { name: "Aldebaran", ra: 4.5987, dec: 16.5093, mag: 0.85 },
  { name: "Antares", ra: 16.4901, dec: -26.432, mag: 1.06 },
  { name: "Spica", ra: 13.4199, dec: -11.1614, mag: 0.98 },
  { name: "Pollux", ra: 7.7553, dec: 28.0262, mag: 1.14 },
  { name: "Fomalhaut", ra: 22.9608, dec: -29.6222, mag: 1.16 },
  { name: "Deneb", ra: 20.6905, dec: 45.2803, mag: 1.25 },
  { name: "Regulus", ra: 10.1395, dec: 11.9672, mag: 1.35 },
  { name: "Castor", ra: 7.5766, dec: 31.8883, mag: 1.58 },
  { name: "Polaris", ra: 2.5303, dec: 89.2641, mag: 1.98 }
];

const canvas = document.getElementById("skyMap");
const ctx = canvas.getContext("2d");
const form = document.getElementById("controls");
const statusNode = document.getElementById("status");
const datetimeInput = document.getElementById("datetime");

datetimeInput.value = new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
  .toISOString()
  .slice(0, 16);

function degreesToRadians(deg) {
  return (deg * Math.PI) / 180;
}

function normalize360(value) {
  const result = value % 360;
  return result < 0 ? result + 360 : result;
}

function julianDate(date) {
  return date.getTime() / 86400000 + 2440587.5;
}

function localSiderealTime(date, longitudeDeg) {
  const jd = julianDate(date);
  const t = (jd - 2451545.0) / 36525;
  const gmst =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * t * t -
    (t * t * t) / 38710000;
  return normalize360(gmst + longitudeDeg);
}

function projectStar(star, latitudeDeg, lstDeg) {
  const raDeg = star.ra * 15;
  const decRad = degreesToRadians(star.dec);
  const latRad = degreesToRadians(latitudeDeg);
  const hourAngleRad = degreesToRadians(normalize360(lstDeg - raDeg));

  const sinAlt =
    Math.sin(decRad) * Math.sin(latRad) +
    Math.cos(decRad) * Math.cos(latRad) * Math.cos(hourAngleRad);
  const altRad = Math.asin(Math.max(-1, Math.min(1, sinAlt)));

  if (altRad <= 0) {
    return null;
  }

  const y = -Math.sin(hourAngleRad) * Math.cos(decRad);
  const x =
    Math.sin(decRad) * Math.cos(latRad) -
    Math.cos(decRad) * Math.sin(latRad) * Math.cos(hourAngleRad);
  const azimuthRad = Math.atan2(y, x);

  return {
    name: star.name,
    altitude: altRad,
    azimuth: azimuthRad,
    magnitude: star.mag
  };
}

function drawSky(stars) {
  const width = canvas.width;
  const height = canvas.height;
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * 0.45;

  ctx.clearRect(0, 0, width, height);

  ctx.strokeStyle = "#4966a5";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = "#2a3b67";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(cx - radius, cy);
  ctx.lineTo(cx + radius, cy);
  ctx.moveTo(cx, cy - radius);
  ctx.lineTo(cx, cy + radius);
  ctx.stroke();

  ctx.fillStyle = "#a8bcff";
  ctx.font = "18px sans-serif";
  ctx.fillText("N", cx - 6, cy - radius - 10);
  ctx.fillText("S", cx - 6, cy + radius + 24);
  ctx.fillText("E", cx + radius + 8, cy + 6);
  ctx.fillText("W", cx - radius - 24, cy + 6);

  stars.forEach((star) => {
    const zenithDistance = (Math.PI / 2 - star.altitude) / (Math.PI / 2);
    const r = zenithDistance * radius;
    const x = cx + r * Math.sin(star.azimuth);
    const y = cy - r * Math.cos(star.azimuth);
    const size = Math.max(1.2, 5 - (star.magnitude + 1.5));

    ctx.beginPath();
    ctx.fillStyle = "#ffffff";
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  });
}

function renderMap(latitude, longitude, date) {
  const lst = localSiderealTime(date, longitude);
  const visibleStars = starCatalog
    .map((star) => projectStar(star, latitude, lst))
    .filter(Boolean);

  drawSky(visibleStars);
  statusNode.textContent = `已繪製 ${visibleStars.length} 顆可見恆星（${date.toLocaleString("zh-TW")}）`;
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const latitude = Number(document.getElementById("latitude").value);
  const longitude = Number(document.getElementById("longitude").value);
  const dateValue = datetimeInput.value;

  if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    statusNode.textContent = "緯度不合法";
    return;
  }

  if (!Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    statusNode.textContent = "經度不合法";
    return;
  }

  const date = new Date(dateValue);
  if (Number.isNaN(date.getTime())) {
    statusNode.textContent = "時間格式不合法";
    return;
  }

  renderMap(latitude, longitude, date);
});

renderMap(25, 121.5, new Date(datetimeInput.value));

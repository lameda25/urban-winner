const express = require("express");
const fs = require("fs");
const path = require("path");
const basicAuth = require("basic-auth");
const axios = require("axios");

const app = express();
const PORT = process.env.PORT || 3000;
const redirectsPath = path.join(__dirname, "redirects.json");
const statsPath = path.join(__dirname, "stats.json");

const IPINFO_TOKEN = "cbd3ceac41b09a";

let memoryRedirects = {};
let logs = {};

function loadJSON(pathStr, fallback) {
  try {
    if (fs.existsSync(pathStr)) {
      return JSON.parse(fs.readFileSync(pathStr));
    }
  } catch {
    console.warn(`⚠️ Failed to read ${pathStr}`);
  }
  return fallback;
}

function saveJSON(pathStr, data) {
  try {
    fs.writeFileSync(pathStr, JSON.stringify(data, null, 2));
  } catch {
    console.warn(`⚠️ Failed to write ${pathStr}`);
  }
}

memoryRedirects = loadJSON(redirectsPath, {});
logs = loadJSON(statsPath, {});

function isBot(ua, referer) {
  return /bot|spider|crawler|microsoft|bing|outlook|office|teams|defender|safelinks/i.test(ua) ||
         (referer && referer.includes("safelinks"));
}

function protectStats(req, res, next) {
  const user = basicAuth(req);
  if (!user || user.name !== 'Alexzed' || user.pass !== 'Londonway@123') {
    res.set('WWW-Authenticate', 'Basic realm="Stats Page"');
    return res.status(401).send('Access denied');
  }
  next();
}

app.use(express.static(path.join(__dirname, "public")));
app.use(express.json());

app.post("/api/add-redirect", (req, res) => {
  const { slug, url } = req.body;
  if (!slug || !url) return res.status(400).json({ message: "Missing fields" });
  memoryRedirects[slug] = url;
  saveJSON(redirectsPath, memoryRedirects);
  return res.json({ message: `✅ Redirect for /${slug} saved!` });
});

app.get("/myadmin-69f3e2a7b0/stats", protectStats, (req, res) => {
  const slugs = Object.keys(memoryRedirects);
  const selected = req.query.slug;

  let html = `
  <h2>🔍 Redirect Stats</h2>
  <table border="1" cellpadding="5" cellspacing="0" style="border-collapse:collapse;margin-bottom:20px;width:100%">
    <tr style="background:#007BFF;color:white;">
      <th>Slug</th><th>Destination URL</th><th>Total Clicks</th>
    </tr>`;
  for (const slug of slugs) {
    const count = logs[slug]?.length || 0;
    html += `
      <tr>
        <td>${slug}</td>
        <td>${memoryRedirects[slug]}</td>
        <td>${count}</td>
      </tr>`;
  }
  html += `</table>`;

  html += `
  <form method="get" style="margin-bottom:10px">
    <label>View logs for slug: 
      <select name="slug" onchange="this.form.submit()">
        <option value="">All</option>
        ${slugs.map(s => `<option value="${s}" ${s===selected?"selected":""}>${s}</option>`).join("")}
      </select>
    </label>
  </form>
  <table border="1" cellpadding="5" cellspacing="0" style="border-collapse:collapse;margin-top:10px;width:100%">
    <tr style="background:#007BFF;color:white;">
      <th>Slug</th><th>Time</th><th>IP</th><th>ISP</th><th>Location</th><th>Browser</th><th>Status</th>
    </tr>`;

  for (const slug of slugs) {
    if (!logs[slug]) continue;
    if (selected && selected !== slug) continue;
    logs[slug].forEach(log => {
      html += `
      <tr>
        <td>${slug}</td>
        <td>${log.time}</td>
        <td>${log.ip}</td>
        <td>${log.isp || "?"}</td>
        <td>${log.city || "?"}, ${log.region || "?"}, ${log.country || "?"}</td>
        <td>${log.browser}</td>
        <td style="color:${log.isBot?"red":"green"}">${log.isBot?"Bot":"Real"}</td>
      </tr>`;
    });
  }
  html += `</table>`;
  res.send(`<html><head><title>Stats</title></head><body style="font-family:Arial;padding:20px;">${html}</body></html>`);
});

app.get("/:slug*", async (req, res, next) => {
  const { slug } = req.params;
  const target = memoryRedirects[slug];

  if (!target) return next(); // allow unknown slugs to fall through to fallback route

  const ua = req.headers["user-agent"] || "";
  const referer = req.headers["referer"] || "";
  const ip = req.headers["x-forwarded-for"] || req.connection.remoteAddress;

  const isBotFlag = isBot(ua, referer);
  if (isBotFlag) {
    return res.sendFile(path.join(__dirname, "public", "index.html"));
  }

  let geo = {};
  try {
    const resp = await axios.get(`https://ipinfo.io/${ip}?token=${IPINFO_TOKEN}`);
    geo = resp.data || {};
  } catch {
    console.warn("Geo lookup failed for IP:", ip);
  }

  const afterSlug = req.params[0] || "";
  const finalURL = target + afterSlug;

  if (!logs[slug]) logs[slug] = [];
  logs[slug].push({
    time: new Date().toISOString(),
    ip,
    isp: geo.org || "",
    city: geo.city || "",
    region: geo.region || "",
    country: geo.country || "",
    browser: ua,
    isBot: false
  });
  saveJSON(statsPath, logs);

  res.redirect(finalURL);
});

// ⬇️ Fallback for all unknown paths — mimic SPA behavior
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});

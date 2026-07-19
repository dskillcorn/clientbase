#!/usr/bin/env node
// Bulk lead discovery — NZ-wide, DISCOVERY ONLY (sends nothing, ever).
//
// Sweeps segment × region through Google Places, then politely crawls each
// business's own website for a publicly published contact email. Writes/appends
// leads.csv next to this script. Re-running resumes: known businesses are skipped.
//
// Run:   set GOOGLE_PLACES_API_KEY=yourkey   (PowerShell: $env:GOOGLE_PLACES_API_KEY="yourkey")
//        node scripts/discover.mjs
//
// Node 18+ (built-in fetch). No dependencies.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// ------------------------------- CONFIG -------------------------------------
const TARGET = Number(process.env.TARGET || 1000); // stop once we have this many
const KEY = process.env.GOOGLE_PLACES_API_KEY;

// The WorkshopMax buyer, sliced into search phrases. Add/remove freely.
const SEGMENTS = [
  "engineering workshop",
  "steel fabrication",
  "sheet metal fabrication",
  "CNC machining",
  "welding services",
  "hydraulic engineering",
  "marine engineering",
  "agricultural machinery repair",
  "diesel mechanic",
  "machine shop",
  "stainless steel fabrication",
  "trailer manufacturer",
];

// NZ, north to south. Big centres + provincial hubs = country-wide coverage.
const REGIONS = [
  "Whangārei", "North Shore Auckland", "West Auckland", "Auckland CBD",
  "South Auckland", "East Auckland", "Pukekohe", "Hamilton", "Tauranga",
  "Rotorua", "Whakatāne", "Gisborne", "New Plymouth", "Whanganui",
  "Palmerston North", "Napier Hastings", "Masterton", "Wellington",
  "Lower Hutt", "Nelson", "Blenheim", "Christchurch", "Ashburton",
  "Timaru", "Dunedin", "Invercargill", "Queenstown",
];
// -----------------------------------------------------------------------------

if (!KEY) {
  console.error("✗ Set GOOGLE_PLACES_API_KEY first.");
  process.exit(1);
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CSV = path.join(__dirname, "leads.csv");
const HEADER = "company,email,phone,address,website,segment,region\n";

// --- resume: load what we already have -------------------------------------
const known = new Set(); // dedupe key: domain, else company|region
let count = 0;
if (fs.existsSync(CSV)) {
  const lines = fs.readFileSync(CSV, "utf8").split("\n").slice(1).filter(Boolean);
  count = lines.length;
  for (const line of lines) {
    const cols = parseCsvLine(line);
    const site = cols[4];
    known.add(site ? domainOf(site) : `${cols[0]}|${cols[6]}`.toLowerCase());
  }
  console.log(`Resuming — ${count} leads already in leads.csv`);
} else {
  fs.writeFileSync(CSV, HEADER);
}

// --- helpers -----------------------------------------------------------------
function domainOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return url.toLowerCase(); }
}
function csv(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function parseCsvLine(line) {
  const out = []; let cur = "", inQ = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (inQ) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else inQ = false; } else cur += c; }
    else if (c === '"') inQ = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- places search -----------------------------------------------------------
async function searchPlaces(query) {
  const results = [];
  let pageToken;
  for (let page = 0; page < 3; page++) { // Places caps at 60 (3 pages)
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": KEY,
        "X-Goog-FieldMask":
          "places.displayName,places.websiteUri,places.nationalPhoneNumber,places.formattedAddress,nextPageToken",
      },
      body: JSON.stringify({ textQuery: query, pageSize: 20, ...(pageToken ? { pageToken } : {}) }),
    });
    if (!res.ok) { console.error(`  places error ${res.status} for "${query}"`); break; }
    const data = await res.json();
    results.push(...(data.places ?? []));
    pageToken = data.nextPageToken;
    if (!pageToken) break;
    await sleep(400);
  }
  return results;
}

// --- website email crawl -------------------------------------------------------
const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const JUNK = ["example.", "sentry", "wixpress", "godaddy", "@2x", ".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", "no-reply", "noreply", "yourdomain", "domain.com", "schema.org", "cloudflare", "@email"];
const PREFERRED = ["info", "sales", "hello", "admin", "office", "enquiries", "contact", "accounts", "workshop"];

async function fetchText(url) {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(url, { signal: ctl.signal, redirect: "follow", headers: { "User-Agent": "Mozilla/5.0 (compatible; ClientbaseBot/1.0)" } });
    if (!res.ok) return "";
    const type = res.headers.get("content-type") ?? "";
    return type.includes("text/html") || type.includes("text/plain") ? await res.text() : "";
  } catch { return ""; } finally { clearTimeout(t); }
}

async function findEmail(website) {
  let origin, host;
  try { const u = new URL(website); origin = u.origin; host = u.hostname.replace(/^www\./, ""); } catch { return null; }
  const emails = new Set();
  for (const p of ["", "/contact", "/contact-us", "/contactus", "/about", "/about-us"]) {
    const html = await fetchText(origin + p);
    for (const m of html.matchAll(EMAIL_RE)) {
      const e = m[0].toLowerCase();
      if (!JUNK.some((j) => e.includes(j)) && e.length <= 60) emails.add(e);
    }
    if (emails.size && p !== "") break;
  }
  if (!emails.size) return null;
  const list = [...emails];
  const own = list.filter((e) => e.split("@")[1]?.endsWith(host));
  const pool = own.length ? own : list;
  for (const pre of PREFERRED) { const hit = pool.find((e) => e.startsWith(pre)); if (hit) return hit; }
  return pool[0];
}

// --- main sweep ---------------------------------------------------------------
console.log(`Target: ${TARGET} leads · ${SEGMENTS.length} segments × ${REGIONS.length} regions (discovery only — nothing is emailed)`);

outer: for (const region of REGIONS) {
  for (const segment of SEGMENTS) {
    if (count >= TARGET) break outer;
    const places = await searchPlaces(`${segment} in ${region}, New Zealand`);
    let added = 0;
    for (const p of places) {
      if (count >= TARGET) break;
      const company = p.displayName?.text?.trim();
      if (!company) continue;
      const website = p.websiteUri ?? "";
      const skipSites = ["facebook.com", "instagram.com", "yellow.co.nz", "linktr.ee", "google.com"];
      const key = website && !skipSites.some((s) => website.includes(s)) ? domainOf(website) : `${company}|${region}`.toLowerCase();
      if (known.has(key)) continue;
      known.add(key);

      let email = "";
      if (website && !skipSites.some((s) => website.includes(s))) {
        email = (await findEmail(website)) ?? "";
      }

      fs.appendFileSync(
        CSV,
        [company, email, p.nationalPhoneNumber ?? "", p.formattedAddress ?? "", website, segment, region].map(csv).join(",") + "\n"
      );
      count++; added++;
      await sleep(250); // be polite to the websites we crawl
    }
    console.log(`${String(count).padStart(4)} total · +${added} from "${segment}" in ${region}`);
  }
}

const withEmail = fs.readFileSync(CSV, "utf8").split("\n").slice(1).filter((l) => l && parseCsvLine(l)[1]).length;
console.log(`\nDone. ${count} leads in ${CSV} — ${withEmail} with a public email address.`);
console.log("Nothing was sent to anyone. Import the CSV wherever you like.");

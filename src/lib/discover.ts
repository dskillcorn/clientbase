// Lead discovery: Google Places finds real businesses in the sales zone, then we
// crawl each business's OWN website for a publicly-published contact email.
// Only public business contact details — no private-data scraping.

export type FoundLead = {
  company: string;
  website: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
};

type Place = {
  displayName?: { text?: string };
  websiteUri?: string;
  nationalPhoneNumber?: string;
  formattedAddress?: string;
};

// Text-search Places for "<segment> in <area>", paging up to `want` results.
export async function searchBusinesses(segment: string, area: string, want: number): Promise<Place[]> {
  const key = process.env.GOOGLE_PLACES_API_KEY;
  if (!key) throw new Error("Set GOOGLE_PLACES_API_KEY in .env.local");

  const out: Place[] = [];
  let pageToken: string | undefined;

  while (out.length < want) {
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": key,
        "X-Goog-FieldMask":
          "places.displayName,places.websiteUri,places.nationalPhoneNumber,places.formattedAddress,nextPageToken",
      },
      body: JSON.stringify({
        textQuery: `${segment} in ${area}`,
        pageSize: Math.min(20, want - out.length),
        ...(pageToken ? { pageToken } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Places search failed (${res.status}): ${(await res.text()).slice(0, 200)}`);
    const data = (await res.json()) as { places?: Place[]; nextPageToken?: string };
    out.push(...(data.places ?? []));
    pageToken = data.nextPageToken;
    if (!pageToken || !data.places?.length) break;
  }
  return out.slice(0, want);
}

const EMAIL_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// Noise that matches the regex but isn't a contact address.
const JUNK = [
  "example.", "sentry", "wixpress", "godaddy", "@2x", ".png", ".jpg", ".jpeg",
  ".gif", ".webp", ".svg", "no-reply", "noreply", "yourdomain", "domain.com",
  "email.com", "@email", "schema.org", "sentry.io", "cloudflare",
];
// Prefixes that suggest a monitored inbox, best first.
const PREFERRED = ["info", "sales", "hello", "admin", "office", "enquiries", "contact", "accounts"];

function extractEmails(html: string): string[] {
  const found = new Set<string>();
  for (const m of html.matchAll(EMAIL_RE)) {
    const e = m[0].toLowerCase().replace(/^\d+/, ""); // strip leading digits glued by minifiers
    if (JUNK.some((j) => e.includes(j))) continue;
    if (e.length > 60) continue;
    found.add(e);
  }
  return [...found];
}

async function fetchText(url: string): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { "User-Agent": "Mozilla/5.0 (compatible; ClientbaseBot/1.0; contact via website)" },
      redirect: "follow",
    });
    if (!res.ok) return "";
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("text/html") && !type.includes("text/plain")) return "";
    return await res.text();
  } catch {
    return "";
  } finally {
    clearTimeout(t);
  }
}

// Crawl a business site's likely contact pages for a published email.
// Prefers monitored inboxes (info@/sales@…) and addresses on the site's own domain.
export async function findEmailOnSite(website: string): Promise<string | null> {
  let origin: string;
  let host: string;
  try {
    const u = new URL(website);
    origin = u.origin;
    host = u.hostname.replace(/^www\./, "");
  } catch {
    return null;
  }

  const paths = ["", "/contact", "/contact-us", "/contactus", "/about", "/about-us"];
  const emails = new Set<string>();

  for (const p of paths) {
    const html = await fetchText(origin + p);
    extractEmails(html).forEach((e) => emails.add(e));
    if (emails.size > 0 && p !== "") break; // homepage + first hit is enough
  }
  if (emails.size === 0) return null;

  const list = [...emails];
  const sameDomain = list.filter((e) => e.endsWith(`@${host}`) || e.split("@")[1]?.endsWith(host));
  const pool = sameDomain.length > 0 ? sameDomain : list;

  for (const prefix of PREFERRED) {
    const hit = pool.find((e) => e.startsWith(`${prefix}@`) || e.startsWith(`${prefix}.`));
    if (hit) return hit;
  }
  return pool[0];
}

// Full pipeline: search the zone, crawl sites for emails, return candidates.
export async function discoverLeads(segment: string, area: string, want: number): Promise<FoundLead[]> {
  const places = await searchBusinesses(segment, area, want);
  const leads: FoundLead[] = [];

  for (const p of places) {
    const company = p.displayName?.text?.trim();
    if (!company) continue;
    const website = p.websiteUri ?? null;
    let email: string | null = null;
    if (website) {
      // Skip aggregator/social "websites" — their emails aren't the business's.
      const skip = ["facebook.com", "instagram.com", "yellow.co.nz", "linktr.ee"];
      if (!skip.some((s) => website.includes(s))) {
        email = await findEmailOnSite(website);
      }
    }
    leads.push({
      company,
      website,
      email,
      phone: p.nationalPhoneNumber ?? null,
      address: p.formattedAddress ?? null,
    });
  }
  return leads;
}

"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { discoverLeads } from "@/lib/discover";

function domainOf(url?: string | null): string {
  if (!url) return "";
  try { return new URL(url).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; }
}

// Every existing lead's identity keys, so we never save a business twice —
// matched on email, website domain, OR company+area (any one is a duplicate).
async function existingKeys() {
  const emails = new Set<string>();
  const domains = new Set<string>();
  const nameArea = new Set<string>();
  const { data } = await supabase.from("leads").select("email, website, company, area");
  for (const l of data ?? []) {
    if (l.email) emails.add(String(l.email).toLowerCase());
    const d = domainOf(l.website);
    if (d) domains.add(d);
    nameArea.add(`${String(l.company ?? "").toLowerCase()}|${String(l.area ?? "").toLowerCase()}`);
  }
  return { emails, domains, nameArea };
}

// Find businesses in the zone. EVERYTHING new is saved; anything already in the
// base (by email, domain, or company+area) or on the suppression list is skipped.
export async function findLeadsAction(formData: FormData): Promise<void> {
  const segment = String(formData.get("segment") ?? "").trim();
  const area = String(formData.get("area") ?? "").trim();
  const want = Math.min(Math.max(Number(formData.get("count")) || 20, 1), 60);
  if (!segment || !area) throw new Error("Segment and area are required");

  const found = await discoverLeads(segment, area, want);

  const { data: sup } = await supabase.from("suppressions").select("email");
  const suppressed = new Set((sup ?? []).map((s) => s.email));
  const { emails, domains, nameArea } = await existingKeys();

  const toInsert: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const f of found) {
    const em = (f.email ?? "").toLowerCase();
    const dom = domainOf(f.website);
    const naKey = `${f.company.toLowerCase()}|${area.toLowerCase()}`;
    const isDup =
      (em && (suppressed.has(em) || emails.has(em))) ||
      (dom && domains.has(dom)) ||
      nameArea.has(naKey);
    if (isDup) { skipped++; continue; }
    // reserve keys so two results in the same batch can't duplicate each other
    if (em) emails.add(em);
    if (dom) domains.add(dom);
    nameArea.add(naKey);
    toInsert.push({
      company: f.company, website: f.website, email: f.email, phone: f.phone,
      address: f.address, segment, area, source: "places",
    });
  }

  for (let i = 0; i < toInsert.length; i += 500) {
    await supabase.from("leads").upsert(toInsert.slice(i, i + 500), { onConflict: "company,area", ignoreDuplicates: true });
  }

  revalidatePath("/leads");
  revalidatePath("/");
  redirect(`/leads?added=${toInsert.length}&dupes=${skipped}`);
}

// Ingest a pasted CSV of contacts. Accepts a header row and maps common column
// names (company/name, email, phone, website, town/area, segment). Anything it
// can't map is ignored. Dedupes on email (and company+area), skips suppressed.
export async function importLeadsAction(formData: FormData): Promise<void> {
  const raw = String(formData.get("csv") ?? "").trim();
  const defaultSegment = String(formData.get("segment") ?? "").trim();
  const defaultArea = String(formData.get("area") ?? "").trim();
  if (!raw) throw new Error("Paste some CSV first");

  const rows = parseCsv(raw);
  if (rows.length < 2) throw new Error("Need a header row plus at least one contact");

  const header = rows[0].map((h) => h.trim().toLowerCase());
  const col = (...names: string[]) => {
    for (const n of names) {
      const i = header.indexOf(n);
      if (i >= 0) return i;
    }
    return -1;
  };
  const iCompany = col("company", "business", "name", "company name");
  const iEmail = col("email", "email address", "e-mail");
  const iPhone = col("phone", "phone number", "mobile", "tel");
  const iSite = col("website", "url", "site");
  const iArea = col("area", "region", "town", "city", "location");
  const iSeg = col("segment", "trade", "industry", "category");
  if (iCompany < 0) throw new Error('CSV needs a "company" (or "name") column');

  const { data: sup } = await supabase.from("suppressions").select("email");
  const suppressed = new Set((sup ?? []).map((s) => s.email));
  const { emails, domains, nameArea } = await existingKeys();

  const toInsert: Record<string, unknown>[] = [];
  let skipped = 0;
  for (let r = 1; r < rows.length; r++) {
    const cells = rows[r];
    const company = (cells[iCompany] ?? "").trim();
    if (!company) continue;
    const email = iEmail >= 0 ? (cells[iEmail] ?? "").trim().toLowerCase() : "";
    const website = iSite >= 0 ? (cells[iSite] ?? "").trim() : "";
    const dom = domainOf(website);
    const area = (iArea >= 0 ? cells[iArea] : "")?.trim() || defaultArea;
    const naKey = `${company.toLowerCase()}|${area.toLowerCase()}`;

    const isDup =
      (email && (suppressed.has(email) || emails.has(email))) ||
      (dom && domains.has(dom)) ||
      nameArea.has(naKey);
    if (isDup) { skipped++; continue; }
    if (email) emails.add(email);
    if (dom) domains.add(dom);
    nameArea.add(naKey);

    toInsert.push({
      company,
      email: email || null,
      phone: iPhone >= 0 ? (cells[iPhone] ?? "").trim() || null : null,
      website: website || null,
      area,
      segment: (iSeg >= 0 ? cells[iSeg] : "")?.trim() || defaultSegment,
      source: "import",
    });
  }

  for (let i = 0; i < toInsert.length; i += 500) {
    await supabase.from("leads").upsert(toInsert.slice(i, i + 500), { onConflict: "company,area", ignoreDuplicates: true });
  }

  revalidatePath("/leads");
  revalidatePath("/");
  redirect(`/leads?added=${toInsert.length}&dupes=${skipped}`);
}

// Minimal RFC-ish CSV parser (handles quotes, commas, newlines in fields).
function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let inQ = false;
  const s = text.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQ) {
      if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else inQ = false; }
      else cur += c;
    } else if (c === '"') inQ = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n") { row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur.length || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim()));
}

export async function setLeadStatusAction(id: string, status: string): Promise<void> {
  await supabase.from("leads").update({ status }).eq("id", id);
  revalidatePath("/leads");
  revalidatePath("/");
}

export async function deleteLeadAction(id: string): Promise<void> {
  await supabase.from("leads").delete().eq("id", id);
  revalidatePath("/leads");
  revalidatePath("/");
}

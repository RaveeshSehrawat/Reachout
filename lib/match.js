export const EDU = ["IIT Delhi","IIT Bombay","IIT Roorkee","IIT Guwahati","IIT Kanpur","IIT Madras","IIT Kharagpur","BITS","NIT","IIIT","DTU","NSIT","Stanford","IIM","ISB","Delhi University"];
export const SKILLS = ["python","javascript","react","backend","machine learning","product","growth","operations","payments","apis","engineering","marketplaces","logistics","investing","sql","design"];
export const SECTORS = { fintech:["fintech","payments","banking","finance"], ecommerce:["ecommerce","marketplace","retail"], "quick commerce":["quick commerce","grocery","delivery","logistics"], saas:["saas","b2b","devtools"], ai:["ai","machine learning","llm"] };
export const CITIES = ["Bengaluru","Mumbai","Delhi","Gurugram","Hyderabad","Pune","Chennai"];

export function extractProfile(text) {
  const t = text.toLowerCase();
  return {
    name: (text.split("\n").find((l) => l.trim()) || "").trim().slice(0, 60),
    edu: EDU.filter((e) => t.includes(e.toLowerCase())),
    skills: SKILLS.filter((k) => t.includes(k)),
    sectors: Object.keys(SECTORS).filter((k) => SECTORS[k].some((w) => t.includes(w))),
    cities: CITIES.filter((c) => t.includes(c.toLowerCase())),
    raw: text,
  };
}

export function scorePerson(p, f) {
  let score = 0; const why = [];
  const e = (f.edu || []).filter((x) => p.edu.includes(x));
  if (e.length) { score += 40; why.push(`You both studied at ${e[0]}`); }
  if (p.sectors.includes(f.sector)) { score += 25; why.push(`You're interested in ${f.sector}, and ${f.company} works in it`); }
  const k = (f.skills || []).filter((x) => p.skills.includes(x)).slice(0, 3);
  if (k.length) { score += k.length * 7; why.push(`Shared skills: ${k.join(", ")}`); }
  if (p.cities.includes(f.city)) { score += 10; why.push(`Both connected to ${f.city}`); }
  return { score, why };
}

export function draftEmail(p, f, why) {
  const bullets = why.length ? why.map((w) => `- ${w}`).join("\n") : "- I admire what you're building";
  return {
    subject: `Student interested in ${f.company}`,
    body: `Hi ${f.name.split(" ")[0]},\n\nI'm ${p.name}. I've been following ${f.company}${f.note ? ` (${f.note.toLowerCase()})` : ""} and wanted to reach out directly.\n\nA few things we have in common:\n${bullets}\n\nI'd love to contribute to ${f.company}, even as an intern. Would you be open to a 15-minute chat, or can I send a short note on what I could build for you?\n\nThanks,\n${p.name}`,
  };
}

export function guessEmails(f) {
  const parts = f.name.toLowerCase().replace(/[^a-z ]/g, "").split(" ");
  const a = parts[0], b = parts[parts.length - 1];
  return [`${a}@${f.domain}`, `${a}.${b}@${f.domain}`, `${a[0]}${b}@${f.domain}`];
}

// Reads the CSV written by enrich_startups.py (or any CSV with similar headers).
export function parseCsv(text) {
  const rows = []; let row = [], cur = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i+1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && text[i+1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  const [head, ...rest] = rows.filter((r) => r.some((x) => x.trim()));
  const h = head.map((x) => x.trim().toLowerCase());
  const list = (v) => (v ? v.split(/[;|]/).map((x) => x.trim()).filter(Boolean) : []);
  return rest.map((r) => {
    const o = Object.fromEntries(h.map((k, i) => [k, (r[i] || "").trim()]));
    return { name: o.founder || o.name, role: o.role || "Founder", company: o.company, domain: o.domain, sector: o.sector || "", city: o.city || "", edu: list(o.edu || o.education), skills: list(o.skills), note: o.note || "", source: o.source_url || o.source || "", email: o.email || "", emailStatus: o.email_status || "" };
  }).filter((f) => f.name && f.company);
}

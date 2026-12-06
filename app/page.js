"use client";
import { useEffect, useMemo, useState } from "react";
import seed from "@/data/startups.json";
import { extractProfile, scorePerson, draftEmail, guessEmails, parseCsv } from "@/lib/match";

const STEPS = [["profile","Your background"],["people","People"],["view","Profile"],["email","Email"],["track","Tracking"]];
const STATUS = ["Drafted","Test-sent","Sent","Replied","No response"];
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };

export default function Home() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState("profile");
  const [profile, setProfile] = useState(null);
  const [db, setDb] = useState(seed);
  const [track, setTrack] = useState({});
  const [drafts, setDrafts] = useState({});
  const [sel, setSel] = useState(0);
  const [query, setQuery] = useState("");
  const [sectorFilter, setSectorFilter] = useState("all");
  const [sortBy, setSortBy] = useState("match");
  const [cv, setCv] = useState("");
  const [me, setMe] = useState("");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    const p = load("rp", null);
    setProfile(p); setCv(p?.raw || ""); setDb(load("rdb", seed)); setTrack(load("rt", {})); setDrafts(load("re", {}));
    if (p) setTab("people");
    setReady(true);
  }, []);

  const ranked = useMemo(() => profile ? db.map((f, i) => ({ f, i, ...scorePerson(profile, f) })).sort((a, b) => b.score - a.score) : [], [profile, db]);
  const sectors = useMemo(() => [...new Set(ranked.map(({ f }) => f.sector).filter(Boolean))].sort(), [ranked]);
  const visiblePeople = useMemo(() => {
    const term = query.trim().toLowerCase();
    return ranked
      .filter(({ f }) => sectorFilter === "all" || f.sector === sectorFilter)
      .filter(({ f }) => !term || [f.name, f.role, f.company, f.sector, f.city, ...(f.skills || [])].some((value) => value?.toLowerCase().includes(term)))
      .sort((a, b) => sortBy === "name" ? a.f.name.localeCompare(b.f.name) : b.score - a.score);
  }, [ranked, query, sectorFilter, sortBy]);
  const go = (t, i) => { if (i !== undefined) setSel(i); if (t !== "profile" && !profile) { setMsg("Add your background first."); t = "profile"; } else setMsg(""); setTab(t); };
  const readFile = (file, cb) => { const r = new FileReader(); r.onload = () => cb(String(r.result)); r.readAsText(file); };

  function saveProfile() {
    if (!cv.trim()) { setMsg("Paste your CV text first."); return; }
    const p = extractProfile(cv); setProfile(p); save("rp", p); setMsg(""); setTab("people");
  }
  function importDb(text) {
    try {
      const rows = text.trim().startsWith("[") ? JSON.parse(text) : parseCsv(text);
      if (!rows.length) throw new Error();
      setDb(rows); save("rdb", rows); setSel(0); setMsg(`Loaded ${rows.length} people.`);
    } catch { setMsg("Could not read that file. Use JSON, or a CSV with company, domain and founder columns."); }
  }
  function testSend(f, subject, body) {
    if (!me.includes("@")) { setMsg("Enter your own email address for the test send."); return; }
    const d = { ...drafts, [f.name]: { subject, body } }; setDrafts(d); save("re", d);
    const t = { ...track, [f.name]: { company: f.company, date: new Date().toLocaleDateString("en-IN"), status: "Test-sent" } }; setTrack(t); save("rt", t);
    window.location.href = `mailto:${encodeURIComponent(me)}?subject=${encodeURIComponent("[TEST] " + subject)}&body=${encodeURIComponent(body)}`;
    setMsg(""); setTab("track");
  }
  const setStatus = (k, s) => { const t = { ...track, [k]: { ...track[k], status: s } }; setTrack(t); save("rt", t); };

  if (!ready) return null;
  const f = db[sel] || db[0];
  const sc = profile && f ? scorePerson(profile, f) : { score: 0, why: [] };
  const draft = f && profile ? (drafts[f.name] || draftEmail(profile, f, sc.why)) : null;

  return (
    <div className="shell">
      <aside className="side">
        <h1>Reachout</h1>
        <div className="mu">Honest first emails to Indian startup founders.</div>
        <nav className="steps" aria-label="Steps">
          {STEPS.map(([k, l]) => <button key={k} className={"step" + (tab === k ? " on" : "")} aria-current={tab === k ? "step" : undefined} onClick={() => go(k)}>{l}</button>)}
        </nav>
      </aside>
      <main>
        {msg && <div className="note" role="status">{msg}</div>}

        {tab === "profile" && (<>
          <div className="card">
            <h2>Your background</h2>
            <p className="mu">Paste your CV as text. The first line should be your name. Nothing leaves your browser.</p>
            <textarea value={cv} onChange={(e) => setCv(e.target.value)} placeholder={"Asha Rao\nB.Tech, IIT Delhi\nSkills: Python, React, machine learning\nInterested in fintech. Based in Bengaluru."} aria-label="CV text" />
            <div className="gap"><button className="btn p" onClick={saveProfile}>Find people</button>
              <label className="btn">Load a .txt file<input type="file" accept=".txt,.md" hidden onChange={(e) => e.target.files[0] && readFile(e.target.files[0], setCv)} /></label></div>
          </div>
          {profile && <div className="card"><h2>What we found</h2>
            {[["Education", profile.edu], ["Skills", profile.skills], ["Interests", profile.sectors], ["Cities", profile.cities]].map(([l, a]) => <div key={l}><b>{l}:</b> {a.length ? a.map((x) => <span className="tag" key={x}>{x}</span>) : <span className="mu">none found</span>}</div>)}</div>}
          <div className="card"><h2>Your startup database</h2>
            <p className="mu">Using {db.length} people. Load the CSV from enrich_startups.py, or a JSON array, to replace the sample set.</p>
            <div className="gap"><label className="btn">Load CSV or JSON<input type="file" accept=".csv,.json" hidden onChange={(e) => e.target.files[0] && readFile(e.target.files[0], importDb)} /></label>
              <button className="btn" onClick={() => { setDb(seed); save("rdb", seed); setSel(0); }}>Use sample set</button></div></div>
        </>)}

        {tab === "people" && (<>
          <div className="note">Sample data uses public facts only and is unverified. Replace it with your own sourced list before relying on it.</div>
          <section className="people-section" aria-label="Founder directory">
            <div className="people-heading">
              <div><p className="eyebrow">YOUR MATCHES</p><h2>People to reach out to</h2>
                <p className="mu">{visiblePeople.length} of {ranked.length} founders</p></div>
              <label className="sort-control">Sort by
                <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} aria-label="Sort founders">
                  <option value="match">Best match</option><option value="name">Name A–Z</option>
                </select>
              </label>
            </div>
            <label className="search-box">
              <span aria-hidden="true">⌕</span>
              <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search people, companies, skills..." aria-label="Search founders" />
              {query && <button type="button" className="clear-search" onClick={() => setQuery("")} aria-label="Clear search">×</button>}
            </label>
            {sectors.length > 0 && <div className="filters" aria-label="Filter by sector">
              <button className={"filter-chip" + (sectorFilter === "all" ? " selected" : "")} aria-pressed={sectorFilter === "all"} onClick={() => setSectorFilter("all")}>All sectors</button>
              {sectors.map((sector) => <button key={sector} className={"filter-chip" + (sectorFilter === sector ? " selected" : "")} aria-pressed={sectorFilter === sector} onClick={() => setSectorFilter(sector)}>{sector}</button>)}
            </div>}
            {visiblePeople.length ? visiblePeople.map((r) => (
              <article className="card person-card" key={r.i}>
                <div className="person-top">
                  <div className="person-avatar" aria-hidden="true">{r.f.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join("")}</div>
                  <div className="person-info"><h3>{r.f.name}</h3><p className="mu">{r.f.role} <span className="person-at">at</span> <b>{r.f.company}</b></p></div>
                  <div className="match-score"><span>{r.score}</span><small>MATCH</small></div>
                </div>
                <p className="match-reason">{r.why.join(" · ") || "No overlap found yet"}</p>
                <div className="person-actions"><button className="btn" onClick={() => go("view", r.i)}>View profile</button><button className="btn p" onClick={() => go("email", r.i)}>Write email <span aria-hidden="true">→</span></button></div>
              </article>))
              : <div className="card empty-state"><h3>No founders match those filters</h3><p className="mu">Try another search or clear the sector filter to see more people.</p>
                <button className="btn" onClick={() => { setQuery(""); setSectorFilter("all"); }}>Clear filters</button></div>}
          </section>
        </>)}

        {tab === "view" && f && (
          <div className="card"><h2>{f.name}</h2><div>{f.role}, {f.company}{f.city ? ` · ${f.city}` : ""}</div>
            {f.note && <p>{f.note}</p>}
            <div><b>Education:</b> {(f.edu || []).map((x) => <span className="tag" key={x}>{x}</span>)}</div>
            <div><b>Skills:</b> {(f.skills || []).map((x) => <span className="tag" key={x}>{x}</span>)}</div>
            <div><b>Why relevant:</b> {sc.why.join("; ") || "No overlap found yet"}</div>
            <p className="mu">Email: {f.email ? <>{f.email} <span className={"badge" + (f.emailStatus === "published" || f.emailStatus === "safe" ? " ok" : "")}>{f.emailStatus || "unverified"}</span></> : <>unverified guesses: {guessEmails(f).join(", ")}</>}</p>
            {f.source && <p className="mu">Source: {f.source}</p>}
            <button className="btn p" onClick={() => go("email", sel)}>Write email</button></div>)}

        {tab === "email" && f && draft && (
          <div className="card"><h2>Email to {f.name}</h2>
            <div className="note">Built only from facts found in both profiles. Test sends open a draft addressed to you. Nothing is sent to {f.name.split(" ")[0]}.</div>
            <input aria-label="Subject" value={draft.subject} onChange={(e) => setDrafts({ ...drafts, [f.name]: { ...draft, subject: e.target.value } })} />
            <p><textarea style={{ minHeight: 280 }} aria-label="Email body" value={draft.body} onChange={(e) => setDrafts({ ...drafts, [f.name]: { ...draft, body: e.target.value } })} /></p>
            <input type="email" aria-label="Your email" placeholder="Your own email for the test send" value={me} onChange={(e) => setMe(e.target.value)} />
            <div className="gap"><button className="btn" onClick={() => { const d = { ...drafts }; delete d[f.name]; setDrafts(d); save("re", d); }}>Reset draft</button>
              <button className="btn p" onClick={() => testSend(f, draft.subject, draft.body)}>Test send to me</button></div></div>)}

        {tab === "track" && (
          <div className="card wrap"><h2>Outreach</h2>
            {Object.keys(track).length ? <table><thead><tr><th>Person</th><th>Company</th><th>Date</th><th>Status</th></tr></thead><tbody>
              {Object.entries(track).map(([k, v]) => <tr key={k}><td>{k}</td><td>{v.company}</td><td>{v.date}</td>
                <td><select aria-label={"Status for " + k} value={v.status} onChange={(e) => setStatus(k, e.target.value)}>{STATUS.map((s) => <option key={s}>{s}</option>)}</select></td></tr>)}</tbody></table>
              : <p className="mu">Nothing tracked yet. Test-send an email and it appears here.</p>}</div>)}
      </main>
    </div>);
}

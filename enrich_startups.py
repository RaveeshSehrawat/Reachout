"""
enrich_startups.py: polite founder + email enrichment from a seed list.

Input : seeds.csv   columns: company,domain,source_url   (you curate this from
        sources whose terms allow it: Startup India lists, portfolio pages you
        may read, funding news, your own research)
Output: startups_enriched.csv

Pipeline per company:
  1. Fetch homepage + /about /team /contact (only if robots.txt allows).
  2. Pull published emails (mailto: links and plain text on the page).
  3. Pull founder names (JSON-LD Person, else "Founder/CEO" heuristics).
  4. Generate candidate addresses from name patterns.
  5. Verify: MX lookup always; SMTP check only via YOUR self-hosted Reacher.

Setup : pip install requests beautifulsoup4 dnspython
Run   : python enrich_startups.py seeds.csv startups_enriched.csv
Never hard-code keys. Optional env var: REACHER_URL (e.g. http://localhost:8080)
"""
import csv, json, os, re, sys, time
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser

import dns.resolver
import requests
from bs4 import BeautifulSoup

UA = "ProofrAssignmentBot/0.1 (student project; contact: you@example.com)"  # put your real contact
DELAY = 2.0          # seconds between requests to the same host
PATHS = ["", "/about", "/about-us", "/team", "/company", "/contact", "/contact-us"]
EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
NAME_RE = re.compile(r"^[A-Z][a-z]+(?: [A-Z][a-z'.-]+){1,2}$")
ROLE_RE = re.compile(r"\b(co-?founder|founder|ceo|cto|chief executive)\b", re.I)
JUNK = ("sentry", "example.", "wixpress", ".png", ".jpg", "domain.com", "yourname")
SESSION = requests.Session()
SESSION.headers["User-Agent"] = UA
_robots, _last = {}, {}


def allowed(url):
    host = urlparse(url).netloc
    if host not in _robots:
        rp = RobotFileParser()
        try:
            r = SESSION.get(f"https://{host}/robots.txt", timeout=8)
            rp.parse(r.text.splitlines() if r.ok else [])
        except requests.RequestException:
            rp.parse([])
        _robots[host] = rp
    return _robots[host].can_fetch(UA, url)


def get(url):
    if not allowed(url):
        return None
    host = urlparse(url).netloc
    wait = DELAY - (time.time() - _last.get(host, 0))
    if wait > 0:
        time.sleep(wait)
    _last[host] = time.time()
    try:
        r = SESSION.get(url, timeout=10)
        return r.text if r.ok and "text/html" in r.headers.get("content-type", "") else None
    except requests.RequestException:
        return None


def emails_from(soup, domain):
    found = set()
    for a in soup.select('a[href^="mailto:"]'):
        found.add(a["href"][7:].split("?")[0].strip().lower())
    found.update(m.lower() for m in EMAIL_RE.findall(soup.get_text(" ")))
    return {e for e in found if not any(j in e for j in JUNK)}


def founders_from(soup):
    people = {}
    for tag in soup.find_all("script", type="application/ld+json"):
        try:
            data = json.loads(tag.string or "")
        except ValueError:
            continue
        for item in data if isinstance(data, list) else [data]:
            if isinstance(item, dict) and item.get("@type") == "Person":
                title = item.get("jobTitle", "")
                if ROLE_RE.search(title) and item.get("name"):
                    people[item["name"]] = title
    for el in soup.find_all(string=ROLE_RE):          # heuristic: name just before the role
        text = el.strip()
        if len(text) > 60:
            continue
        for sib in list(el.parent.find_all_previous(limit=4)):
            t = sib.get_text(" ", strip=True)
            if NAME_RE.match(t):
                people.setdefault(t, text)
                break
    return people


def candidates(name, domain):
    parts = re.sub(r"[^a-z ]", "", name.lower()).split()
    if len(parts) < 2:
        return []
    f, l = parts[0], parts[-1]
    return [f"{p}@{domain}" for p in (f, f"{f}.{l}", f"{f[0]}{l}", f"{f}{l}", f"{f}_{l}", f"{f[0]}.{l}")]


def has_mx(domain):
    try:
        return bool(dns.resolver.resolve(domain, "MX", lifetime=5))
    except Exception:
        return False


def smtp_check(email):
    """Optional: self-hosted Reacher (github.com/reacherhq/check-if-email-exists)."""
    url = os.environ.get("REACHER_URL")
    if not url:
        return "unchecked"
    try:
        r = SESSION.post(f"{url}/v0/check_email", json={"to_email": email}, timeout=40).json()
        return r.get("is_reachable", "unknown")   # safe / risky / invalid / unknown
    except Exception:
        return "unknown"


def enrich(row):
    domain = row["domain"].strip().lower().removeprefix("www.")
    base = f"https://{domain}"
    published, people = set(), {}
    for p in PATHS:
        html = get(urljoin(base, p))
        if not html:
            continue
        soup = BeautifulSoup(html, "html.parser")
        published |= {e for e in emails_from(soup, domain) if e.endswith(domain)}
        people.update(founders_from(soup))
    mx = has_mx(domain)
    out = []
    for name, role in (people or {"": ""}).items():
        cands = candidates(name, domain) if (name and mx) else []
        best, status = "", "no_candidate"
        for c in cands:
            if c in published:                       # published on their own site: best evidence
                best, status = c, "published"
                break
        if not best and cands:
            best = cands[0]
            status = smtp_check(best) if os.environ.get("REACHER_URL") else "guess_mx_ok_unverified"
        out.append({**row, "founder": name, "role": role, "email": best, "email_status": status,
                    "mx_ok": mx, "published_emails": ";".join(sorted(published))})
    return out


def main(src, dst):
    rows = list(csv.DictReader(open(src, encoding="utf-8")))
    results = []
    for i, row in enumerate(rows, 1):
        print(f"[{i}/{len(rows)}] {row['company']}")
        results += enrich(row)
    cols = list(results[0].keys()) if results else []
    with open(dst, "w", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        w.writerows(results)
    print(f"Wrote {len(results)} rows to {dst}. Review founders manually before using.")


if __name__ == "__main__":
    main(*(sys.argv[1:3] if len(sys.argv) > 2 else ("seeds.csv", "startups_enriched.csv")))
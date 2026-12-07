#!/usr/bin/env python3
"""Builds fintlock.com: a minimal studio page that teases projects.
Run: python3 build.py  (writes *.html, sitemap.xml and version.json next to this file)."""

import datetime as dt
import hashlib
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).parent
SITE = "https://fintlock.com"
EMAIL = "contact@fintlock.com"
PLANTS_APP_STORE = "https://apps.apple.com/us/app/plants-in-pocket-plant-id/id6790838495"
FONTS = "https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@1,500&family=Michroma&family=Inter:wght@400;500;600&display=swap"


def _inputs_hash():
    h = hashlib.sha1()
    for name in ["build.py", "site.css", "site.js", "desert.js"]:
        h.update((ROOT / name).read_bytes())
    return h.hexdigest()[:7]


BUILD_DATE = dt.date.today()
HASH = _inputs_hash()
VERSION = f"{BUILD_DATE:%Y.%m.%d}-{HASH}"

ARROW = '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
EXT = '<svg viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6 3h7v7M13 3 5 11" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
SUN = '<svg class="sun" viewBox="0 0 20 20" fill="none" aria-hidden="true"><circle cx="10" cy="10" r="3.5" stroke="currentColor" stroke-width="1.6"/><path d="M10 2v2M10 16v2M2 10h2M16 10h2M4.3 4.3l1.4 1.4M14.3 14.3l1.4 1.4M4.3 15.7l1.4-1.4M14.3 5.7l1.4-1.4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'
MOON = '<svg class="moon" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M16.5 12.2A7 7 0 1 1 7.8 3.5a5.5 5.5 0 0 0 8.7 8.7z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>'


# ------------------------------------------------------------------ shared chrome

def head(title, description, path, extra=""):
    url = SITE + "/" + (path if path != "index.html" else "")
    return f"""<!doctype html>
<html lang="en" class="skin-navy">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>{title}</title>
  <meta name="description" content="{description}">
  <link rel="canonical" href="{url}">
  <meta name="theme-color" content="#0d0907">
  <meta name="fintlock-version" content="{VERSION}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Fintlock">
  <meta property="og:url" content="{url}">
  <meta property="og:title" content="{title}">
  <meta property="og:description" content="{description}">
  <meta property="og:image" content="{SITE}/assets/brand/fintlock-social-card.png">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" type="image/svg+xml" href="assets/brand/fintlock-favicon.svg">
  <script>try{{if(localStorage.getItem("fl-skin")==="light")document.documentElement.classList.remove("skin-navy")}}catch(e){{}}</script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link rel="stylesheet" href="{FONTS}">
  <link rel="stylesheet" href="site.css?v={HASH}">
  <script src="site.js?v={HASH}" defer></script>
  <script type="speculationrules">{{"prerender":[{{"where":{{"and":[{{"href_matches":"/*"}},{{"not":{{"href_matches":"/gridless/*"}}}}]}},"eagerness":"moderate"}}]}}</script>{extra}
</head>
<body>
  <a class="skip" href="#main">Skip to content</a>
  <header class="top wrap">
    <div class="top-bar">
    <a class="brand" href="index.html" aria-label="Fintlock home">
      <span class="wordmark" aria-hidden="true">Fintl<svg class="wm-lock" viewBox="0 0 134 186" aria-hidden="true"><g transform="translate(-399.3,174.5)"><path d="M 440.3 -85 L 440.3 -130 A 26 26 0 0 1 492.3 -130 L 492.3 -85" fill="none" stroke="currentColor" stroke-width="21"/><path d="M 407.3 -55.8 a 59 59 0 1 0 118 0 a 59 59 0 1 0 -118 0 Z M 440.3 -55.8 a 26 26 0 1 0 52 0 a 26 26 0 1 0 -52 0 Z" fill="currentColor" fill-rule="evenodd"/></g></svg>ck</span>
    </a>
    <nav aria-label="Main">
      <a href="index.html#work"{' aria-current="page"' if path == "index.html" else ""}>Work</a>
      <a href="contact.html"{' aria-current="page"' if path == "contact.html" else ""}>Contact</a>
      <button class="skin-btn" type="button" aria-label="Switch color theme">{SUN}{MOON}</button>
    </nav>
    </div>
  </header>
  <main id="main">
"""


def foot():
    return f"""
  </main>
  <footer class="foot wrap">
    <span>&copy; <span data-year>{BUILD_DATE.year}</span> Fintlock LLC &middot; Tampa, Florida</span>
    <nav aria-label="Footer"><a href="mailto:{EMAIL}">{EMAIL}</a><a href="privacy.html">Privacy</a><span class="stamp" title="Published {BUILD_DATE:%B %-d, %Y}">v{VERSION}</span></nav>
  </footer>
</body>
</html>
"""


def ld(*nodes):
    return '\n  <script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@graph": list(nodes)}, ensure_ascii=False) + "</script>"


# ------------------------------------------------------------------ home

def shot(name, alt, lazy=True):
    return (f'<img src="assets/screens/{name}.webp" srcset="assets/screens/{name}-480.webp 480w, assets/screens/{name}.webp 720w" '
            f'sizes="(max-width: 720px) 30vw, 200px" alt="{alt}" width="720" height="1565" decoding="async"{" loading=lazy" if lazy else ""}>')


HOME = f"""
    <section class="bento wrap" id="work" aria-label="Fintlock projects">

      <div class="tile t-hero" data-sky>
        <div class="sky" aria-hidden="true">
          <div class="stars"></div>
          <div class="orb"></div>
          <svg class="dunes" viewBox="0 0 800 200" preserveAspectRatio="none"><path class="d1" d="M0 120 C120 80 220 90 330 118 S560 70 800 105 V200 H0Z"/><path class="d2" d="M0 150 C150 118 260 160 400 140 S650 108 800 150 V200 H0Z"/><path class="d3" d="M0 178 C200 158 380 192 560 170 S720 174 800 182 V200 H0Z"/></svg>
          <div class="motes"></div>
          <canvas class="gpu" width="1" height="1"></canvas>
        </div>
        <p class="lbl engine" data-engine hidden>Rendered live &middot; WebGPU</p>
        <p class="lbl scrub" data-scrub hidden></p>
        <p class="lbl">Software studio <span>&middot;</span> Tampa, Florida</p>
        <blockquote class="epigraph">
          <h1>&ldquo;Beginnings are such delicate times.&rdquo;</h1>
          <cite class="lbl">Frank Herbert, Dune</cite>
        </blockquote>
      </div>

      <div class="tile t-clock" data-spot>
        <p class="lbl muted">Local time &middot; Tampa</p>
        <div>
          <p class="clock" data-clock>--:--:--</p>
          <p class="lbl spice"><span>Eastern time</span><span class="sunline" data-sunline></span></p>
        </div>
        <dl class="readout">
          <div><dt class="lbl">Projects</dt><dd>03</dd></div>
          <div><dt class="lbl">Live</dt><dd>01</dd></div>
          <div><dt class="lbl">Build</dt><dd>{HASH}</dd></div>
          <div><dt class="lbl">Load</dt><dd data-perf="load">&middot;&middot;&middot;</dd></div>
          <div><dt class="lbl">Weight</dt><dd data-perf="weight">&middot;&middot;&middot;</dd></div>
          <div><dt class="lbl">Render</dt><dd data-perf="engine">CSS</dd></div>
        </dl>
      </div>

      <article class="tile t-proj t-plants" data-spot>
        <a class="cover" href="{PLANTS_APP_STORE}" rel="noopener" aria-label="Plants in Pocket on the App Store"></a>
        <div class="art">
          <div class="light" aria-hidden="true"></div>
          <svg class="plant" viewBox="0 0 240 250" role="img" aria-label="A small plant in a stitched pocket, leaning toward the light">
            <path class="pk" d="M62 150q0-8 8-8h100q8 0 8 8v46q0 30-30 30H92q-30 0-30-30z"/>
            <ellipse class="soil" cx="120" cy="149" rx="50" ry="8"/>
            <path class="stitch" d="M74 168h92v28q0 18-18 18H92q-18 0-18-18z"/>
            <g class="s1">
              <path class="st" d="M120 153q-3-16-2-33"/><path class="sf" d="M120 153q-3-16-2-33"/>
              <g class="lr"><path class="lf" d="M121 137c7-20 29-28 57-27-8 20-32 32-57 27z"/><path class="rib" d="M121 137q27-18 57-27"/></g>
              <g class="s2">
                <path class="st" d="M118 121q-1-16 2-33"/><path class="sf" d="M118 121q-1-16 2-33"/>
                <g class="ll"><path class="lf" d="M118 123c-14-30-32-38-54-39 6 22 26 40 54 39z"/><path class="rib" d="M118 123q-26-24-54-39"/></g>
                <g class="s3"><path class="lf" d="M120 90c-24-20-20-56 22-70 8 30 0 58-22 70z"/><path class="rib" d="M120 90q4-40 22-70"/></g>
              </g>
            </g>
          </svg>
        </div>
        <div class="info">
          <p class="lbl muted">I &middot; iPhone app</p>
          <h2>Plants in Pocket</h2>
          <p>Point your phone at a plant. Learn what it is, how it is doing, and what it needs this week.</p>
          <div class="live lbl" data-app-store="6790838495" hidden></div>
          <div class="row"><span class="lbl spice tag-live">Live</span><span class="lbl go">App Store {EXT}</span></div>
        </div>
      </article>

      <article class="tile t-proj t-gridless" data-spot>
        <div class="art">
          <img src="assets/work/gridless-hero.webp" srcset="assets/work/gridless-hero-1080.webp 1080w, assets/work/gridless-hero.webp 2160w" sizes="(max-width: 860px) 100vw, 620px" alt="A dark red sports car on a country road at golden hour, the sun low behind the trees" width="2160" height="1215" decoding="async">
        </div>
        <div class="info">
          <p class="lbl">II &middot; Browser game</p>
          <h2>Gridless</h2>
          <p>An open-world racing game that runs right in your browser. Farm roads, mountain passes, desert, and a neon city.</p>
          <div class="row"><span class="lbl tag-dev">In development</span><span class="lbl">WebGPU &middot; Open world</span></div>
        </div>
      </article>

      <article class="tile t-proj t-fintley" data-spot>
        <a class="cover" href="https://fintley.app" rel="noopener" aria-label="Fintley"></a>
        <div class="info">
          <p class="lbl muted">III &middot; iPhone app</p>
          <h2>Fintley</h2>
          <p>Type an address. Get a value, rent, cash flow, and a read on the deal, all on your iPhone.</p>
          <div class="row"><span class="lbl muted tag-dev">In development</span><span class="lbl go">fintley.app {EXT}</span></div>
        </div>
        <div class="art">
          <div class="phones">
            {shot("fintley-home-dark", "Fintley home screen")}
            {shot("fintley-forecast-dark", "Fintley appraisal with value, rent, and cash flow")}
            {shot("fintley-deal-lab-dark", "Fintley Deal Lab with adjustable assumptions")}
          </div>
        </div>
      </article>

      <div class="tile t-next" data-spot>
        <p class="lbl muted">IV &middot; Beneath the sand</p>
        <p class="next-title">In the workshop.</p>
        <div class="meter" aria-hidden="true"><i></i></div>
      </div>

      <a class="tile t-contact" href="contact.html" data-spot>
        <p class="lbl muted">Open channel</p>
        <p class="hello">Say hello {ARROW}</p>
        <p class="lbl muted mail">{EMAIL}</p>
      </a>

    </section>
"""

# ------------------------------------------------------------------ contact

CONTACT = f"""
    <section class="hero wrap">
      <p class="eyebrow">Contact</p>
      <h1 class="vt-hello">Say hello.</h1>
      <p class="sub">Have an idea or a question about something we have made? We are always glad to hear it. Use the form or write to <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>
    </section>

    <section class="wrap">
      <form class="form" data-contact-form action="https://formsubmit.co/{EMAIL}" method="POST">
        <input type="hidden" name="_subject" value="Note from fintlock.com">
        <input type="hidden" name="_template" value="table">
        <input type="hidden" name="_next" value="{SITE}/contact.html?sent=1">
        <div class="row">
          <label>Name<input name="name" type="text" autocomplete="name" required></label>
          <label>Email<input name="email" type="email" autocomplete="email" required></label>
        </div>
        <label>Message<textarea name="message" rows="6" required></textarea></label>
        <p class="honeypot" aria-hidden="true"><label>Leave this empty<input type="text" name="_honey" tabindex="-1" autocomplete="off"></label></p>
        <div class="form-foot">
          <button class="btn" type="submit">Send {ARROW}</button>
          <p class="form-status" role="status" aria-live="polite"></p>
        </div>
      </form>
    </section>
"""

# ------------------------------------------------------------------ privacy

PRIVACY = f"""
    <section class="hero wrap">
      <p class="eyebrow">Privacy</p>
      <h1>Plain terms, minimal collection.</h1>
      <p class="sub">This notice covers fintlock.com. Each Fintlock product publishes its own privacy information for the data it needs. Last updated December 2026.</p>
    </section>

    <section class="prose wrap">
      <h2>Website data</h2>
      <p>Fintlock collects only what the site needs to work. We do not sell personal data, and no analytics or advertising trackers run here.</p>
      <p>Typefaces load from Google Fonts, so your browser requests those files from Google, which may record your IP address while serving them. The Plants in Pocket details on the homepage come from Apple's public App Store lookup service.</p>
      <h2>Contact form</h2>
      <p>What you enter in the contact form (name, email, and message) is delivered to <a href="mailto:{EMAIL}">{EMAIL}</a> by FormSubmit (formsubmit.co). We use it only to reply and never add you to a mailing list. You can always email us directly instead.</p>
      <h2>Other websites</h2>
      <p>Links to product sites, the App Store, and social profiles lead to websites with their own privacy practices.</p>
      <h2>Questions</h2>
      <p>Write to <a href="mailto:{EMAIL}">{EMAIL}</a>.</p>
    </section>
"""

# ------------------------------------------------------------------ 404

NOT_FOUND = """
    <section class="hero wrap">
      <p class="eyebrow">404</p>
      <h1>This page is locked out.</h1>
      <p class="sub">The address may have changed. Pick the lock for fun, or <a href="index.html">head home</a>.</p>
    </section>
    <section class="wrap">
      <div class="game" data-lock-game>
        <div class="game-board" role="application" aria-label="Lock picking game. Press space or tap to set a pin." tabindex="0">
          <div class="lock" aria-hidden="true"><div class="shackle"></div><div class="body"></div></div>
          <div class="pins" aria-hidden="true">
            <div class="pin"><div class="zone"></div><div class="tick"></div></div>
            <div class="pin"><div class="zone"></div><div class="tick"></div></div>
            <div class="pin"><div class="zone"></div><div class="tick"></div></div>
          </div>
          <p class="game-status" aria-live="polite">Press space or tap to start.</p>
          <div class="game-meta"><span>Time <b data-time>0.0s</b></span><span>Best <b data-best>none</b></span></div>
          <button class="btn" type="button" data-reset hidden>Play again</button>
        </div>
      </div>
    </section>
"""

# ------------------------------------------------------------------ structured data

ORG = {"@type": "Organization", "@id": SITE + "/#org", "name": "Fintlock", "legalName": "Fintlock LLC", "url": SITE + "/",
       "logo": SITE + "/assets/brand/fintlock-mark.svg", "email": EMAIL,
       "description": "Independent software studio in Tampa, Florida.",
       "address": {"@type": "PostalAddress", "addressLocality": "Tampa", "addressRegion": "FL", "addressCountry": "US"}}
PLANTS_LD = {"@type": "MobileApplication", "name": "Plants in Pocket", "url": PLANTS_APP_STORE, "downloadUrl": PLANTS_APP_STORE,
             "applicationCategory": "LifestyleApplication", "operatingSystem": "iOS 17 or later",
             "offers": {"@type": "Offer", "price": "0", "priceCurrency": "USD"},
             "description": "Identify a plant, check its health, and follow a care plan with reminders.", "author": {"@id": SITE + "/#org"},
             "sameAs": ["https://www.tiktok.com/@plantsinpocket"]}
FINTLEY_LD = {"@type": "SoftwareApplication", "name": "Fintley", "url": "https://fintley.app", "applicationCategory": "FinanceApplication",
              "operatingSystem": "iOS", "description": "Real estate appraisal for iPhone.", "author": {"@id": SITE + "/#org"}}

PAGES = {
    "index.html": ("Fintlock | Independent software studio in Tampa",
                   "Fintlock is an independent software studio in Tampa, Florida. Plants in Pocket, Fintley, Gridless, and more in the workshop.",
                   HOME, ld(ORG, {"@type": "WebSite", "url": SITE + "/", "name": "Fintlock", "publisher": {"@id": SITE + "/#org"}}, PLANTS_LD, FINTLEY_LD)),
    "contact.html": ("Contact | Fintlock", "Say hello to Fintlock. Ideas and questions are always welcome.", CONTACT, ""),
    "privacy.html": ("Privacy | Fintlock", "What fintlock.com collects, what it does not, and how the contact form works.", PRIVACY, ""),
    "404.html": ("Page not found | Fintlock", "That page is not on fintlock.com.", NOT_FOUND, ""),
}

# Retired pages forward to the closest place on the new site so old links and search results still land.
REDIRECTS = {
    "work.html": "/#work",
    "services.html": "/",
    "custom-tv-home-screen.html": "/",
    "iphone-app-development.html": "/",
    "custom-business-software.html": "/",
    "web-app-development.html": "/",
    "custom-app-development.html": "/",
}

for path, (title, desc, body, extra) in PAGES.items():
    html = head(title, desc, path, extra) + body + foot()
    if path == "404.html":
        # Served at any missing URL, so every reference must be absolute.
        html = html.replace(f'<link rel="canonical" href="{SITE}/404.html">', '<meta name="robots" content="noindex">')
        html = re.sub(r'(href|src)="(assets/|site\.css|site\.js)', r'\1="/\2', html)
        html = re.sub(r'href="([a-z0-9-]+)\.html([#"?])', lambda m: 'href="/' + ("" if m.group(1) == "index" else m.group(1) + ".html") + m.group(2), html)
    (ROOT / path).write_text(html, encoding="utf-8")
    print("wrote", path, len(html))

for path, target in REDIRECTS.items():
    (ROOT / path).write_text(f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Fintlock</title>
<meta name="robots" content="noindex"><link rel="canonical" href="{SITE}{target}">
<meta http-equiv="refresh" content="0; url={target}"><script>location.replace("{target}")</script></head>
<body><a href="{target}">Continue to fintlock.com</a></body></html>
""", encoding="utf-8")
    print("redirect", path, "->", target)

sitemap = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
for path in ["index.html", "contact.html", "privacy.html"]:
    loc = SITE + "/" + (path if path != "index.html" else "")
    sitemap.append(f"  <url><loc>{loc}</loc><lastmod>{BUILD_DATE:%Y-%m-%d}</lastmod></url>")
sitemap.append("</urlset>\n")
(ROOT / "sitemap.xml").write_text("\n".join(sitemap), encoding="utf-8")
(ROOT / "version.json").write_text(json.dumps({"version": VERSION, "published": f"{BUILD_DATE:%Y-%m-%d}"}) + "\n", encoding="utf-8")
print("wrote sitemap.xml, version.json", VERSION)

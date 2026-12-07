# Fintlock production handoff

## Latest work (4 Dec 2026): PR #20 `feature/desert-life`, merged and live

**Live on `main` (do not redo):** Deep Desert redesign; real Tampa sun sky; WebGPU hero (`desert.js`); Speculation Rules + view transitions; perf readout; scroll-driven animation; dark-mode amber midday; lock restored in the wordmark (PR #14 to #19); desert life (PR #20, below).

**Merged in PR #20 on 4 Dec 2026, approved by the owner:**

| Feature | Where | State |
| --- | --- | --- |
| Freighter (original design: one long, ring-banded monolithic hull with a blunt nose, stern collar, keel plate, lit hangar slit with a slow travelling pulse, nose beacon; heavy atmospheric haze for scale) | `desert.js` WGSL block "a vast hauler"; timeline in `fill()` (130 s cycle, first arrival about 10 s after load) | Third pass (4 Dec): the owner said the deck-and-towers version looked like the Titanic and asked for the scale and feel of a Heighliner without imitating it. Rendered at day, dusk and night. Fourth pass: about 10% larger on screen than the original freighter, with more haze so it reads as farther away; approved by the owner ("I love it") and merged. |
| Night patrol (two craft, searchlight shaft that ends in a pool of light on the middle dune layer) | `desert.js` WGSL block "night patrol" | Reworked for believable lighting; the striping in the pool is gone (noise instead of a sine). |
| Real moon (phase and position, moonlight on dunes) | `lunar()` in `site.js`; WGSL block "the moon" | Done |
| Time scrubber (drag across hero, eases back on release, `[data-scrub]` label) | `site.js` inside the `Sky` module; `.scrub` and `.scrubbing` in `site.css` | Done; tested with a simulated mouse drag only, not on a touchscreen. On phones the "Rendered live" label now sits in the flow under the location line, so it no longer overlaps when that line wraps. |

**Live since PR #21 (4 Dec 2026), tuned the same day at the owner's request (pushed straight to `main` with his OK):**

| Feature | Where | State |
| --- | --- | --- |
| Burrower: a long creature moving under the middle dunes, pushing up a swell and a rolling trail, with blade-like back plates; mid-pass its back arches clear of the sand | `desert.js` WGSL `wake()` and block "the burrower"; timeline in `fill()` (`wm` uniform) | One pass every 40 s, visible 20 s (half the time), first at about 30 s, along the crest, alternating direction. A diagonal (down/up the dune face) variant was tried and removed at the owner's request on 4 Dec; don't bring it back. |
| Rider on a dune bike racing ahead of the burrower | Same block, "the rider"; `rd` uniform | Every pass; the bike leans with the slope of the sand. Coin toss per pass (seeded by the pass number): escapes because of a big head start (a little slower than the burrower, but runs out of screen first), or is caught at 62% of the pass and vanishes in a burst of sand as the burrower surges (no gore). |
| 6 Dec 2026 rework at the owner's request (first version approved and live on `main`) | `desert.js`: `wake()`, "the burrower", "the catch"; `rd.w` (lunge 0 to 1) and `ex.z` (hump position) uniforms | Back plates removed (he no longer wants them), body about a third smaller, smooth ringed back. Movement: slower, heavier bulges along the ridge, sand trembling ahead of the head, sand sliding down the dune face, and the breach hump now stays put on the dune while the body pours through it. The catch: the head rears out of the sand behind the rider with an open mouth (dark throat, pale lip, ring of thin teeth), arcs over and comes down on them. Second pass the same day (approved and live): the arc is fixed on the dune (`ex.w`) and the whole body pours through it head to tail at the head's speed, no separate hump on a caught pass; the pass slows to about half speed around the catch so the lunge takes about 1.5 s on desktop. Third pass after an independent review (approved and live): the catch is timed along the head's real path by `catchTable()` in `desert.js` (slow over the top, fall onto the rider; the arc takes 2.4 s, his choice), the rider bogs down gradually, the sand burst fires at the instant of landing, and the arch settles and tapers as the body runs through.  Caught passes: `t` = 162.4 s is one (`_dev/render_hero.py "14:00@162.1"`). |

Uniform buffer is now 64 floats (256 bytes).

**6 Dec 2026, later the same day (approved and live on `main` 7 Dec):**

- Freighter: he asked for it to look like a Heighliner and lifted the no-copy rule for it. After an independent comparison it was redrawn: a dark, plain, slightly flattened cylinder with real cylinder shading, a few faint seams, the far end fading into haze, and the near end finishing in an elliptical rim around a hollow (he flagged the earlier square end). No ports, slit, beacon or keel. Lighting: it stays sunlit from below for a while after sunset; at night a cool rim along the top, a dim glow deep in the hollow, a warm slot along the belly, and three small craft dropping from it. 7 Dec: he sent two film stills and said it still was not close. Redrawn again to match them (approved, live): seen from below and to one side, a flattened tube swelling from a narrow far end to a huge tilted elliptical mouth with a thick tiled rim, a dark hollow and a hole clean through to the sky behind; plated skin; a thin hard line of light on the mouth's edge; a dim ring of lamps inside at night. The three craft now leave through the mouth as small dark hulls on short trails of fire, because he read the old ones as stars. Later the same day he said it still lacked the feel, so it was rebuilt as a real solid: `hauler()` in the WGSL intersects a ray with a hollow, flattened, tapering elliptical cone (3:1 cross-section, turned 48 degrees toward the viewer, seen side-on (1 degree below; 5 was too tilted and -2 over-rotated for him) so the mouth is a wide level ellipse, as he sketched; basis vectors are precomputed constants), four samples a pixel, backlit by the sun's real position, black hollow, thin lit rim, no lamps. About a third larger on screen (`U[47]`). His rule: no ship may pass in front of it. Escorts are masked by its coverage and start below its near end; patrol craft are held below it while it is overhead. A second independent comparison against his stills then led to: a rounded rim that flashes only on the arc facing the light, a near-black hollow, a hard bright line where the hull turns from the sun, stronger weathering, a few ridges at the far end, softer escorts. Its advice to make the cross-section less flat (about 2:1) was not taken, because he asked several times for it to be more squashed. He approved position and angle as perfect; all of this went live on 7 Dec. Later on 7 Dec (approved, live): the arrival and departure are now dead level at constant size, coming out of and going back into the haze (he found the old diagonal, scaling glide unlevel and awkward); and the three escort craft are replaced by a wave of 13 small lights every 30 s that leave the mouth one after another over about 4 s, sink slowly for 20 to 25 s and fade out as they near the dunes (the first version, a 17 s burst, read as cannon fire to him) (he reads them as ships unloading to the surface, and wants them to start inside the ship, so they are allowed to show against the hollow). Third try at the entrance (approved, live): he still found the level slide awkward, so it no longer moves at all. It resolves out of the haze in place over 26 s (a pale shape of nearly the sky's colour that blots out the stars, then darkens) and leaves the same way; `fa` in `fill()` is how far out of the haze it is. Final tweak at his request: it fades in just short of its station (0.045 of the width) and creeps the rest of the way over 50 s, about 2 px a second at first and slowing; it creeps on the same way as it leaves. He wants to showcase it; options were offered (open on it, eclipse the sun, bigger and slower), none built.
- Plants in Pocket tile (7 Dec, his pick from four mockups): the floating logo image is replaced by an inline SVG redraw of the mark whose stem bends toward a light (`.plant` rig in `site.css`, `--lean` and `--droop`; logic in `site.js`, block "Plants in Pocket tile"). The light is the real Tampa sun by default (left in the morning, right in the evening, leaves hang at night) and the pointer or a finger while one is on the tile. Touch listeners are passive so the page still scrolls. Checked in headless Chrome screenshots with a simulated mouse only; touch not tested on a real phone.
- Night patrol: the two craft no longer cross the whole scene. Each works back and forth over its own half (left and right), so they never overlap.
- Burrower: the sand burst is drawn behind the arc so the body stays clean.
- Tiles: the 3px lift on hover is gone (`site.css`); the pointer-following highlight stays.

**Open items**

1. Done: PR #20 merged on 4 Dec 2026 after the owner approved. Keep asking him to approve anything before it goes live.
2. Daytime scene is undecided. He declined a sand-sailer and long-legged creatures. Offered and unanswered: a wandering dust devil, or a sandstorm front on the horizon.
3. Offered, not built: shooting stars; live Tampa wind driving the blowing sand.
4. Nobody has yet watched `desert.js` on a real GPU; all checks were software-rendered stills. Ask the owner how it looks and performs in Chrome or Safari.

**Hard constraints from the owner**

- Inspired by Dune, never a copy: no Heighliner, Sardaukar ships, sandworm, or other designs, names or lettering from the books or films. All ships and creatures must be original designs. (4 Dec 2026: the owner asked for a burrowing creature inspired by the sandworm; the burrower below is its original take: no round toothed maw. 6 Dec 2026: he asked to drop the back plates and for a wide open mouth at the catch; and then lifted this rule for the burrower: it may look like the sandworm, round toothed mouth included. Still hand-drawn in the shader, no film stills or assets.)
- Keep it barebones and in the existing tile layout; dark mode is the default.
- Never touch `gridless/` (unlisted test build, must stay unlinked and out of prerender rules).
- README content rules still apply (no em dashes in site copy, no made-up stats).
- Everything in the hero stays inside the one shader: no image downloads, fast first paint, CSS scene as fallback, ships omitted under reduced motion.

**How to work on it**

- Edit `build.py` / `site.css` / `site.js` / `desert.js`, then `python3 build.py` (regenerates the HTML and the version hash). Commit the generated files too; GitHub Pages deploys `main` as is.
- `?sky=HH:MM` pins Tampa time; `?sky=cycle` plays a day per minute.
- Headless Chrome composites WebGPU canvases as black, so screenshots of the page show nothing. `_dev/render_hero.py` works around it: it renders the real WGSL offscreen with `window.FLDesert.fill()` and pastes the frame into the hero. Usage: `python3 -m http.server 8765 &` then `python3 _dev/render_hero.py "14:00@60,04:30@95" [--mob]` (Tampa time @ seconds since load; the freighter holds station from about 40 to 90 s; patrols need night; the moon is currently a waning crescent, up before dawn). Needs Playwright and Chrome with `--enable-unsafe-webgpu --use-webgpu-adapter=swiftshader`. Output goes to `/tmp/hero-*.png`.
- When patching the shader by string search, anchor on full unique lines: the uniform struct comments repeat phrases such as "night patrol".
- Uniform buffer is 64 floats (256 bytes); layout is the `U` struct at the top of the WGSL and `fill()` in `desert.js`. Keep them in step.

---

## Earlier notes


**Showcase redesign:** December 2026. Minimal studio page that teases projects; services pages retired to redirects; Contact kept. See README.md.

**Redesign:** November 8, 2026. Soft studio design (light default, navy option), TV SmartHub service page, contact form, live App Store details, version stamps, 404 game. See README.md for how to build.


**Owner approval date:** July 28, 2026

**Production homepage:** `index.html`

**Live domain:** `https://fintlock.com`

**Deployment branch:** `main`

## Current source of truth

The repository-root `index.html` is the production version of the owner-approved homepage.
It was promoted from the private local design source `GPT Design/index-test.html`.

The production file has already been prepared for public release:

- Temporary `noindex,nofollow` metadata was removed.
- Test-only homepage and contact links were replaced with production links.
- The homepage canonical and Open Graph URLs point to `https://fintlock.com/`.
- The test stylesheet was promoted as `homepage.css`.
- No public filename or internal link contains `test`.

Future production edits should be made against the root website files on a branch. Do not
upload the private design workspace or reintroduce `index-test.html` as a public page.

## Site files

| File | Purpose |
| --- | --- |
| `index.html` | Owner-approved production homepage. |
| `site.css` | Design system for every page. |
| `site.js` | Theme switch, menu, contact form, live App Store details, 404 game. |
| `build.py` | Generates every page. Run `python3 build.py` after editing. |
| `work.html` | Plants in Pocket and Fintley. |
| `services.html` | Software and technology-integration services. |
| `contact.html` | Direct email contact page without form fields. |
| `privacy.html` | Privacy notice. |
| `assets/` | Approved brand and product artwork. |
| `CNAME` | GitHub Pages custom-domain configuration. |
| `robots.txt` | Search crawler rules. |
| `sitemap.xml` | Production page index. |

## Release checks

- Public portfolio: Plants in Pocket (flagship), the TV SmartHub client install, and Fintley (in development).
- After the first deploy, send one test message through the contact form and confirm FormSubmit's activation email sent to contact@fintlock.com.
- Verify the homepage at desktop and mobile sizes.
- Verify Work, Services, Contact, and Privacy navigation.
- Verify product images, wordmarks, favicon, and social-card assets.
- Confirm the production homepage does not contain `noindex,nofollow`.
- Preserve `CNAME`, `robots.txt`, and `sitemap.xml`.
- Confirm the GitHub Pages deployment succeeds and spot-check `https://fintlock.com`.

# Kabilan GR - Developer Portfolio: developer guide

Single-page developer portfolio for **Kabilan GR**, Lead Full-Stack Developer at Xpulsar (Chennai, India), served at
**https://www.kabilan.me** from GitHub Pages.

The current design is **Printed Portrait**: a Swiss-poster page in signal orange, ink and white, with a WebGL cloth
poster printed with his portrait. It replaced the Golden Hour Café design on 2026-12-05. See the
[changelog](../CHANGELOG.md) for the history.

## What the site contains

One scrolling page at `/`. The nav links scroll to these sections, in this order:

| Section | Anchor | Component | What it shows |
|---|---|---|---|
| Hero | `#top` | `Hero.js` | The kinetic name (the page's only `<h1>`), role, a stat row and the LinkedIn and Valam buttons |
| Stage | - | `Stage.js` | The sticky poster stage: the WebGL canvas, or the static `<picture>` fallback, plus the marquee band and the print tools |
| About | `#about` | `About.js` | Summary, stats, education and languages |
| Skills | `#skills` | `Skills.js` | Eight skill groups. Each one raises its own flag on the poster |
| Work | `#work` | `Work.js` | Five roles, newest first. The poster shows a career ribbon |
| Projects | `#projects` | `Projects.js` | Featured Valam, then six projects with category filters. Each project has its own poster |
| Contact | `#contact` | `Contact.js` | LinkedIn and GitHub, a copy-link button and a footer marquee |

## How it works

- **`src/site/Site.js`** renders the static markup (`SiteMarkup`, memoised so React never re-renders it) and, in a
  single `useEffect`, starts the two scripts below. The cleanup stops both, so the page survives StrictMode and
  unmounts cleanly.
- **`src/site/posterUI.js`** (`startPosterUI()`) owns the DOM side: nav state and scroll tracking (an
  IntersectionObserver plus a short lock while the page scrolls to a section), the section state on
  `data-board-state`, project filters, the Pause button, the grid and rulers overlay, magnetic buttons and the kinetic
  name. It talks to the poster through DOM `CustomEvent`s (`posterstate`, `posterripple`, ...). Every listener, timer
  and observer is tracked and removed on cleanup.
- **`src/site/poster.js`** (`startPoster()`) is the WebGL cloth. It loads `three` as a lazy chunk
  (`import(/* webpackChunkName: "poster" */ 'three')`) only when WebGL 2 is available. It creates its own
  `canvas#gl`, loads the portrait photos from `photos` in `src/data/portfolio.js`, checks an abort flag after every
  `await`, and disposes everything on cleanup. Shaders live in `posterShaders.js`.
- **Face lock.** The cloth shader masks every effect (displacement, shading, the print lens, the print plate and the
  grid) inside a box over the face, so the face stays pixel-identical to the photo. Do not move or resize that box
  without re-checking the face against the source image.
- **Fallback.** Without WebGL 2, or if the chunk fails to load, the stage keeps the static `<picture>` (tall crop
  above 1024px, square crop below) and every section still works.
- **Motion.** The Pause button and `prefers-reduced-motion` both stop the cloth and the marquees.
- **Test hooks.** While running, `window.__posterUI` and `window.__poster` expose state for tests and debugging. Both
  are removed on cleanup.

## Routes

| Route | Behaviour |
|---|---|
| `/` | The full page |
| `/home`, `/about`, `/languages`, `/workExperience`, `/projects`, `/contact` | Legacy URLs. Each redirects to `/#<section>` (`top`, `about`, `skills`, `work`, `projects`, `contact`) |
| `/#hero`, `/#experience` | Old hashes, rewritten to `#top` and `#work` (`HASH_ALIASES`) |
| any other path | Redirects to `/` |

The `postbuild` script copies `build/index.html` to `build/404.html`, so GitHub Pages serves the app for deep links
(with a 404 status), and the router then redirects.

## Design tokens

All styles are in `src/index.css`. Colours are custom properties (`--c-*`) in `:root`:

- signal orange `#FF4F00`, ink `#141414` and white `#FFFFFF`;
- fonts: **Big Shoulders Display** (display), **Schibsted Grotesk** (text) and **Catamaran** (Tamil), from Google Fonts.

There is one theme (no dark mode). After a colour change run `node scripts/check-contrast.js`; it reads the tokens
straight from `src/index.css`.

## Icons, SEO and sharing

- **Icons.** The mark is a black **K** on an orange tile. `public/favicon.svg` and `public/logo.svg` hold the vector;
  `favicon.ico` (16/32/48), `favicon-16.png`, `favicon-32.png`, `apple-touch-icon.png` (180, opaque) and
  `icons/icon-192.png` / `icons/icon-512.png` are rendered from the same shapes. `public/site.webmanifest` lists them.
  After changing an icon, bump the `?v=N` query on every icon link in `public/index.html` (currently `v=4`).
- **`public/index.html`** sets the title, description, canonical, Open Graph and Twitter tags, a JSON-LD
  `ProfilePage`/`Person` block (no email, phone or address), `theme-color` `#FFFFFF`, the fonts and two media-matched
  preloads of the portrait WebP files.
- **Share image:** `public/og-kabilan-gr.jpg`, 1200×630, no EXIF.
- **`public/sitemap.xml`** lists `https://www.kabilan.me/`; update `lastmod` when the content changes.
  `public/robots.txt` allows all crawlers.

## Running, testing and deploying

Requires Node.js and npm.

| Command | What it does |
|---|---|
| `npm install` | Installs dependencies |
| `npm start` | Dev server at http://localhost:3000 |
| `npm run build` | Production build into `build/`, then `postbuild` writes `build/404.html` |
| `CI=true npm test -- --watchAll=false` | Runs the Jest suite once: 25 tests in 2 suites |
| `npm run test:responsive` | Layout check against `build/` (see below). Build first |
| `node scripts/check-contrast.js` | Contrast check of the colour pairs. Exit 0 means pass |
| `npm run deploy` | Builds, then publishes `build/` to the `gh-pages` branch |
| `npm run clear` | Deletes `build/` |

**Build warnings.** The build prints two `postcss-calc` warnings from the approved stylesheet. They are harmless, but
they make `CI=true npm run build` fail, so build with `CI` unset.

**Tests.** `src/App.test.js` covers the structure, the controller, privacy (no email, phone or download link),
`public/index.html` and the routes. `src/site/Site.test.js` covers markup parity with the design source and the
lifecycle: StrictMode mount and unmount, and an abort during the lazy poster boot. `src/setupTests.js` mocks
IntersectionObserver, `matchMedia`, the clipboard and scrolling.

**Responsive check.** `scripts/check-responsive.js` needs no npm packages. It serves `build/`, starts the installed
Chrome headless with 3D disabled (so it checks the static fallback layout), and runs at 320, 360, 375, 390, 414, 640,
768, 900, 1023, 1024 and 1280px wide plus landscape sizes. It checks overflow, tap targets and console errors, saves a
screenshot per viewport, and exits 1 on any failure.

- `CHROME_PATH` sets the Chrome binary (default: the macOS Google Chrome path).
- `RESPONSIVE_BUILD` sets the folder to serve; `RESPONSIVE_OUT` the screenshot folder (default `<tmpdir>/responsive`).
- `--vp=360,844x390` runs only those viewports; `--no-shots` skips screenshots.

**The WebGL poster** is not covered by headless Chrome, which often refuses a WebGL context. Check it in a real
browser (see the checklist below).

**Résumé PDF (optional).** `node scripts/resume/build-resume.js [outfile]` writes
`scripts/resume/out/Kabilan_GR_Resume.pdf` (git-ignored). It is kept out of `public/` so a deploy never publishes it.

### ExFAT note (macOS, external drives)

On an ExFAT volume macOS writes `._*` AppleDouble files next to every file. Jest, ESLint and `gh-pages` pick them up
and fail. Delete them before every build, test or deploy:

```bash
find . -name '._*' -not -path './node_modules/*' -delete; find node_modules -name '._*' -delete
```

## Custom domain (www.kabilan.me)

- `package.json` sets `"homepage": "https://www.kabilan.me"`, and `public/CNAME` contains `www.kabilan.me`.
- DNS: a `CNAME` record for `www` pointing to `kabilangr.github.io`.
- GitHub Settings → Pages: source is the `gh-pages` branch, custom domain `www.kabilan.me`, **Enforce HTTPS** on.

## Before you deploy

- [ ] Delete the `._*` files, then `npm run build`, `CI=true npm test -- --watchAll=false`,
      `npm run test:responsive` and `node scripts/check-contrast.js`.
- [ ] In a real browser, on desktop and a phone:
  - the poster goes live, the face looks exactly like the photo, and drag, ripple and gust work;
  - scrolling through Skills, Work and Projects changes the poster (flags, ribbon, project posters);
  - Pause stops all motion, and so does turning on reduced motion in the OS;
  - no horizontal scroll at 360px, 768px and 1024px;
  - the Tamil text renders in Catamaran with no missing glyphs.
- [ ] `npm run deploy`, then load https://www.kabilan.me in a private window.

## Project structure

```
resume-app/
├── public/
│   ├── CNAME                     # www.kabilan.me
│   ├── index.html                # Meta, Open Graph, JSON-LD, fonts, icon links (?v=4), portrait preloads
│   ├── favicon.svg / .ico, favicon-16.png, favicon-32.png, apple-touch-icon.png
│   ├── icons/                    # icon-192.png, icon-512.png (web manifest)
│   ├── site.webmanifest
│   ├── logo.svg                  # The K mark
│   ├── img/portrait/             # Portrait crops: tall-1200, square-1000, wide-1200 (WebP + JPG)
│   ├── og-kabilan-gr.jpg         # 1200×630 share image
│   ├── sitemap.xml, robots.txt
├── scripts/
│   ├── check-contrast.js         # Reads the --c-* tokens from src/index.css
│   ├── check-responsive.js       # Headless Chrome layout check (npm run test:responsive)
│   └── resume/                   # Optional PDF generator; output in out/ (git-ignored)
├── src/
│   ├── index.js, App.js          # Entry point; router with legacy redirects
│   ├── index.css                 # All styles and design tokens
│   ├── App.test.js, setupTests.js
│   ├── data/portfolio.js         # All content
│   ├── utils/Constants.js        # NAV_ITEMS, SECTION_IDS, LEGACY_ROUTES, HASH_ALIASES
│   └── site/
│       ├── Site.js, Site.test.js # Page markup and the effect that starts the scripts
│       ├── Nav, Hero, Stage, About, Skills, Work, Projects, Contact, Footer, GridUI (.js)
│       ├── format.js             # Date range, bare URL and category helpers
│       ├── posterUI.js           # DOM controller
│       ├── poster.js             # WebGL cloth poster (lazy three.js)
│       └── posterShaders.js
├── docs/                         # This guide; docs/site-build/ is git-ignored build notes
├── CHANGELOG.md
└── README.md
```

## Editing content

Almost all text lives in **`src/data/portfolio.js`**:

| Export | Used for |
|---|---|
| `photos` | The portrait crops (`tall`, `square`, `wide`: WebP, JPG and size) and their alt text |
| `profile` | Name, role, company, location, summary and the contact intro |
| `stats` | The hero and About stats (years, companies, platforms) |
| `socials` | GitHub and LinkedIn, the only links |
| `skillCategories` | The eight skill groups (each becomes a flag) |
| `experience` | The five roles, newest first |
| `featuredProject` | Valam: tagline, features and tags |
| `projectFilters`, `projects` | Filter tabs and the six project cards |
| `education`, `languages` | The About cards |

- **Section list:** `NAV_ITEMS` in `src/utils/Constants.js`. A new section also needs a component in `src/site/`,
  a place in `SiteMarkup` in `Site.js`, and, if it should move the poster, a state in `posterUI.js` and `poster.js`.
- **Photo:** replace the crops in `public/img/portrait/` at the same sizes, update `photos`, and re-check the face-lock
  box in `poster.js`, since it is placed for the current photo.
- **Markup changes** break the parity tests in `src/site/Site.test.js`. They compare the rendered markup with the
  design source at `docs/site-build/redesign-b2/index.html`. That folder is git-ignored, so on a fresh clone these
  tests fail until the file is present; update or retire them when the markup moves on.

## Notes

- There is no phone number, email address, `mailto:` or `tel:` link anywhere, and no contact form. The tests check
  this. Keep it that way.
- Skill levels and descriptions are self-assessed; review them in `portfolio.js` before publishing changes.
- Known: hero CLS is about 0.01, from the web-font swap; well under the 0.1 limit.

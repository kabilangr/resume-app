<div align="center">

# Kabilan GR — Developer Portfolio

**Lead Full-Stack Developer · Software Architect · AI Agent Orchestrator**

A Swiss-poster, fully responsive single-page portfolio with a cloth poster printed with his portrait, built with React.

[**🌐 Live site: www.kabilan.me**](https://www.kabilan.me)

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-r170-000?logo=threedotjs&logoColor=white)
![React Router](https://img.shields.io/badge/React_Router-6-CA4245?logo=reactrouter&logoColor=white)
![GitHub Pages](https://img.shields.io/badge/Hosted_on-GitHub_Pages-222?logo=github&logoColor=white)

</div>

---

## ✨ Highlights

- **Swiss poster look**: signal orange, ink and white, set in Big Shoulders Display and Schibsted Grotesk. A kinetic name, a marquee band and a footer marquee carry the print feel.
- **A cloth poster printed with his portrait**: a WebGL cloth (Three.js r170, loaded lazily) that you can drag, ripple or hit with a gust. It reacts as you scroll: flags for skills, a career ribbon for experience and a poster per project.
- **Print tools**: a halftone print lens under the cursor and a print-plate toggle show the same photo as a two-ink print.
- **The face stays untouched**: a face-lock shader keeps the face pixel-identical through every effect, and tests guard it.
- **Small toys**: a grid and rulers overlay, and magnetic buttons.
- **Motion with care**: a Pause control and `prefers-reduced-motion` both stop the motion.
- **Works without WebGL**: a static `<picture>` fallback shows the same portrait on a hanging poster, and every section stays reachable.
- **Responsive from 360px up**: phones, tablets and desktop, checked by a script. A scripted colour-contrast check covers the colour pairs.
- **Tested**: Jest tests cover the markup (parity with the design source), a StrictMode mount and unmount, and an abort during the lazy boot.
- **Privacy-friendly**: no analytics, no contact form, and no email or phone number published.

## 📄 Sections

| Section | What's in it |
|---|---|
| **Hero** | Kinetic name, current role, CTAs and the sticky cloth poster stage |
| **About** | Summary, stats, education and languages |
| **Skills** | Eight skill groups, each raising its own flag on the poster |
| **Experience** | Career ribbon with five roles, newest first |
| **Projects** | Featured **Valam** (a Flutter finance app with the *Mathi* AI coach), plus six more projects with category filters |
| **Contact** | LinkedIn and GitHub, with a copy-link button and a footer marquee |

## 🛠 Tech stack

- **React 18** (Create React App / `react-scripts` 5) and **React Router 6**
- **Three.js r170** for the cloth poster, loaded as its own lazy chunk only when WebGL 2 is available
- Plain CSS with design tokens as custom properties (`src/index.css`)
- **gh-pages** for deployment, with a `404.html` copy for SPA routing

## 🚀 Getting started

```bash
git clone https://github.com/kabilangr/resume-app.git
cd resume-app
npm install
npm start          # dev server at http://localhost:3000
```

### Scripts

| Command | Description |
|---|---|
| `npm start` | Run the dev server |
| `npm run build` | Production build (also writes `build/404.html`) |
| `npm test` | Run the Jest test suite |
| `npm run test:responsive` | Check the layout at the supported viewport sizes (fallback layout, headless Chrome) |
| `node scripts/check-contrast.js` | Check the colour-contrast pairs |
| `npm run deploy` | Build and publish `build/` to GitHub Pages |

## 🗂 Project structure

```
src/
├── site/           The page: Site.js plus one file per section
│   ├── posterUI.js     Controls: nav state, filters, pause, grid, kinetic name
│   ├── poster.js       The WebGL cloth poster (lazy, with full cleanup)
│   └── posterShaders.js
├── utils/          Constants: nav items and legacy routes
└── data/portfolio.js   All site content in one place
public/img/portrait/    Portrait crops for the poster and the fallback
scripts/                Contrast and responsive checks
```

Content (roles, experience, skills, projects) lives in [`src/data/portfolio.js`](src/data/portfolio.js), so most text edits don't touch components. Old section URLs such as `/workExperience` redirect to the matching anchor on `/`.

## 📚 More documentation

- [Developer guide](docs/DEVELOPMENT.md): deployment, custom domain and content editing. Its theme and layout sections describe the earlier design.
- [Changelog](CHANGELOG.md)

## 📬 Connect

- 🌐 [www.kabilan.me](https://www.kabilan.me)
- 💼 [LinkedIn](https://www.linkedin.com/in/kabilan-gr-9749631b5/)
- 🐙 [GitHub @kabilangr](https://github.com/kabilangr)

---

<div align="center">
<sub>Designed and built by Kabilan GR · Chennai, India</sub>
</div>

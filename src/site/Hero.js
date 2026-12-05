import React from 'react';
import { profile, stats, socials, featuredProject, languages } from '../data/portfolio';

export default function Hero() {
  const linkedin = socials.find((s) => s.id === 'linkedin');
  return (
    <section id="top" className="hero" data-section="hero" aria-labelledby="hero-name">
      <div className="hero-in">
        <div className="hero-top">
          <h1 id="hero-name">{profile.name}</h1>
          <p className="role">{`${profile.role} at ${profile.company}`}</p>
        </div>
        <div className="hero-bottom">
          <dl className="hero-stats">
            <div className="hs hs-1"><dt>{stats.yearsLabel}</dt><dd>{stats.years}</dd></div>
            <div className="hs hs-2"><dt>{stats.companiesLabel}</dt><dd>{stats.companies}</dd></div>
            <div className="hs hs-3"><dt>{stats.platformsLabel}</dt><dd>{stats.platforms.join(' · ')}</dd></div>
          </dl>
          <div className="ctas">
            <a className="btn btn-ink mag" id="hero-cta" href={linkedin.href} target="_blank" rel="noopener noreferrer">Message me on LinkedIn</a>
            <a className="btn btn-line mag" href={featuredProject.url} target="_blank" rel="noopener noreferrer">See Valam</a>
          </div>
          <p className="meta">{`${profile.shortLocation} · `}<span lang="ta">{languages[1].greeting}</span></p>
        </div>
      </div>
    </section>
  );
}

import React from 'react';
import { profile, stats, photos, education, languages } from '../data/portfolio';

export default function About() {
  return (
    <section id="about" data-section="about" aria-labelledby="about-h">
      <h2 id="about-h">Web, Android, iOS and Desktop since 2020</h2>
      <figure className="about-photo">
        <img src={photos.wide.jpg} srcSet={`${photos.wide.webp} ${photos.wide.w}w`} sizes="(min-width: 1024px) 50vw, 100vw" width={photos.wide.w} height={photos.wide.h} loading="lazy" decoding="async" alt={photos.aboutAlt} />
        <span className="sticker" aria-hidden="true"><span>{profile.shortLocation}</span><span lang="ta">{languages[1].greeting}</span></span>
      </figure>
      <div className="body-copy">
        <p>{profile.summary}</p>
        <p>{profile.summaryMore}</p>
      </div>
      <dl className="facts">
        <div><dt>{stats.yearsLabel}</dt><dd className="tnum">{stats.years}</dd></div>
        <div><dt>{stats.companiesLabel}</dt><dd className="tnum">{stats.companies}</dd></div>
        <div><dt>{stats.platformsLabel}</dt><dd>{stats.platforms.join(', ')}</dd></div>
      </dl>
      <div className="block">
        <h3>Roles I take on</h3>
        <ul className="roles">
          {profile.roles.map((r) => <li key={r}>{r}</li>)}
        </ul>
      </div>
      <div className="block">
        <h3>Education</h3>
        <p>{`${education.degree}, ${education.institution}, ${education.years}`}</p>
      </div>
      <div className="block">
        <h3>Languages</h3>
        <div className="langs">
          {languages.map((l) => (
            <div className="lang" key={l.code}>
              <p className="greet" lang={l.lang}>{l.greeting}</p>
              {l.romanized ? <p className="small muted">{l.romanized}</p> : null}
              <p className="lvl">{`${l.name} · ${l.level}`}</p>
              <p className="note">{l.note}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

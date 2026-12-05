import React from 'react';
import { profile, socials, featuredProject } from '../data/portfolio';
import { bareUrl } from './format';

const MARQUEE = 'Message me on LinkedIn —';

export default function Footer() {
  const linkedin = socials.find((s) => s.id === 'linkedin');
  const github = socials.find((s) => s.id === 'github');
  return (
    <footer className="foot">
      <a className="foot-marquee" href={linkedin.href} target="_blank" rel="noopener noreferrer"><span className="sr-only">Message me on LinkedIn</span><span className="mq-clip" aria-hidden="true"><span className="mq-track"><span>{MARQUEE}</span><span>{MARQUEE}</span><span>{MARQUEE}</span><span>{MARQUEE}</span></span></span></a>
      <div className="foot-in">
        <div>
          <p className="foot-name">{profile.name}</p>
          <p className="small">{profile.role + ' · ' + profile.shortLocation}</p>
        </div>
        <nav className="foot-links" aria-label="Footer">
          <a href={linkedin.href} target="_blank" rel="noopener noreferrer">LinkedIn</a>
          <a href={github.href} target="_blank" rel="noopener noreferrer">GitHub</a>
          <a href={featuredProject.url} target="_blank" rel="noopener noreferrer">{bareUrl(featuredProject.url)}</a>
          <a href="#top" data-target="top">Back to top</a>
        </nav>
      </div>
    </footer>
  );
}

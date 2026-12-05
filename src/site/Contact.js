import React from 'react';
import { profile, socials } from '../data/portfolio';
import { bareUrl } from './format';

export default function Contact() {
  const linkedin = socials.find((s) => s.id === 'linkedin');
  const github = socials.find((s) => s.id === 'github');
  return (
    <section id="contact" className="contact" data-section="contact" aria-labelledby="contact-h">
      <h2 id="contact-h">Reach me on LinkedIn</h2>
      <p className="contact-lead">{profile.contactLead}</p>
      <div className="ctas">
        <a className="btn btn-ink mag" id="contact-cta" href={linkedin.href} target="_blank" rel="noopener noreferrer">Message me on LinkedIn</a>
        <a className="btn btn-line mag" href={github.href} target="_blank" rel="noopener noreferrer">View GitHub</a>
      </div>
      <dl className="addresses">
        <dt>LinkedIn</dt><dd><span className="addr">{bareUrl(linkedin.href)}</span>{' '}<button type="button" className="btn btn-line btn-sm copy" data-copy={linkedin.href} data-what="LinkedIn" aria-label="Copy LinkedIn address">Copy</button></dd>
        <dt>GitHub</dt><dd><span className="addr">{bareUrl(github.href)}</span>{' '}<button type="button" className="btn btn-line btn-sm copy" data-copy={github.href} data-what="GitHub" aria-label="Copy GitHub address">Copy</button></dd>
      </dl>
      <p id="copy-status" className="sr-only" aria-live="polite"></p>
    </section>
  );
}

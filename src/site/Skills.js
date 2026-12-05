import React from 'react';
import { skillCategories } from '../data/portfolio';

export default function Skills() {
  return (
    <section id="skills" data-section="skills" aria-labelledby="skills-h">
      <h2 id="skills-h">What I build with</h2>
      <p className="hint small">Choose a group to raise its flag.</p>
      <ol className="skill-index">
        {skillCategories.map((c) => (
          <li className="skill-row" data-flag={c.id} key={c.id}>
            <h3><button type="button" className="group-btn" aria-pressed="false" data-flag={c.id}><span className="group-title">{c.title}</span><svg className="flag-glyph" viewBox="0 0 20 20" aria-hidden="true"><path d="M4 2.5h12l-3.5 4.5 3.5 4.5H5.5V18H4z" /></svg></button></h3>
            <ul className="tags">{c.items.map((t) => <li key={t}>{t}</li>)}</ul>
          </li>
        ))}
      </ol>
      <div className="after-list">
        <button type="button" className="btn btn-line" id="skills-all" disabled>Show all skills</button>
      </div>
    </section>
  );
}

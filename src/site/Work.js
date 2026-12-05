import React from 'react';
import { experience } from '../data/portfolio';
import { dateRange } from './format';

export default function Work() {
  return (
    <section id="work" data-section="work" aria-labelledby="work-h">
      <h2 id="work-h">Five companies since 2020</h2>
      <p className="hint small">Choose a company, or drag the ribbon sideways.</p>
      <ol className="path">
        {experience.map((e, i) => (
          <li className="entry" data-stop={e.id} data-company={e.company} key={e.id}>
            <p className="dates">{i === 0 ? <span className="now-mark" aria-hidden="true"></span> : null}<span className="dates-text">{dateRange(e.start, e.end)}</span></p>
            <h3><button type="button" className="entry-btn" aria-pressed="false" data-stop={e.id}>{e.role}</button></h3>
            <p className="org">{e.company + (e.location ? ' · ' + e.location : '')}</p>
            <p className="desc">{e.description}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}

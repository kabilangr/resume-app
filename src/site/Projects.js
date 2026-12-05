import React from 'react';
import { featuredProject, projectFilters, projects } from '../data/portfolio';
import { bareUrl, joinCats } from './format';

export default function Projects() {
  const v = featuredProject;
  return (
    <section id="projects" data-section="projects" aria-labelledby="projects-h">
      <h2 id="projects-h">Selected work</h2>
      <article className="featured" data-poster="valam" aria-labelledby="valam-h">
        <h3 id="valam-h">{v.title}</h3>
        <p className="sub small muted">{v.tamil}</p>
        <p className="tagline">{v.tagline}</p>
        <ul className="feat-list">
          {v.features.filter((f) => f.inList !== false).map((f) => (
            <li key={f.text}>{f.text}</li>
          ))}
        </ul>
        <ul className="tags" aria-label="Privacy">{v.privacy.map((t) => <li key={t}>{t}</li>)}</ul>
        <h4>{v.mathi.title}</h4>
        <p>{v.mathi.text}</p>
        <ul className="tags" aria-label="Mathi components">{v.mathi.components.map((t) => <li key={t}>{t}</li>)}</ul>
        <ul className="tags" aria-label="Valam stack">{v.tags.map((t) => <li key={t}>{t}</li>)}</ul>
        <div className="featured-link">
          <a className="btn btn-ink" id="valam-link" href={v.url} target="_blank" rel="noopener noreferrer">See Valam</a>
          <span className="small muted">{bareUrl(v.url)}</span>
        </div>
      </article>
      <div className="filter-row">
        <div className="filters" role="group" aria-label="Filter projects">
          {projectFilters.map((f, i) => (
            <button type="button" className="filter" aria-pressed={i === 0 ? 'true' : 'false'} data-filter={f} key={f}>{f}</button>
          ))}
        </div>
        <p className="count" id="count" aria-live="polite">{'Showing ' + projects.length + ' of ' + projects.length + ' projects'}</p>
      </div>
      <p className="hint small">Filters take down the posters that do not match.</p>
      <ul className="project-index">
        {projects.map((p) => (
          <li className="project" data-poster={p.id} data-cats={p.categories.join(' ')} key={p.id}>
            <h3>{p.title}</h3>
            <p>{p.description}</p>
            <ul className="tags">{p.tags.map((t) => <li key={t}>{t}</li>)}</ul>
            <p className="cats small muted">{joinCats(p.categories)}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

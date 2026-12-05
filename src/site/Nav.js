import React from 'react';
import { profile } from '../data/portfolio';
import { NAV_ITEMS } from '../utils/Constants';

export default function Nav() {
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="nav">
        <div className="nav-in">
          <div className="nav-top">
            <a className="brand" href="#top" data-target="top">{profile.name}</a>
          </div>
          <div className="nav-row2">
            <nav className="nav-links" aria-label="Sections">
              {NAV_ITEMS.map((item) => (
                <a key={item.id} href={`#${item.id}`} data-target={item.id}>{item.label}</a>
              ))}
              <span className="nav-ink" aria-hidden="true"></span>
            </nav>
            <button type="button" className="btn btn-line btn-sm grid-btn" id="grid-btn"><span className="btn-label">Show grid</span></button>
          </div>
          <div className="nav-end">
            <button type="button" className="btn btn-line btn-sm pause" id="pause">
              <svg className="ico-pause" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="2.5" width="3" height="11" fill="currentColor" /><rect x="9.5" y="2.5" width="3" height="11" fill="currentColor" /></svg>
              <svg className="ico-play" width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 2.5v11l9-5.5z" fill="currentColor" /></svg>
              <span className="btn-label">Pause motion</span>
            </button>
          </div>
        </div>
      </header>
    </>
  );
}

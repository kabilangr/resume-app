import React from 'react';
import { photos } from '../data/portfolio';

export default function Stage() {
  return (
    <div className="stage-col">
      <div className="stage" id="stage" tabIndex={0} role="group" data-board-state="hero" aria-label="Cloth poster. Arrow keys step through flags, companies or posters. Enter sends a ripple." aria-describedby="stage-caption">
        <figure className="fb">
          <div className="fb-mat">
            <svg className="fb-rig" aria-hidden="true" viewBox="0 0 290 50" preserveAspectRatio="none"><polyline points="0,47 145,2 290,47" fill="none" stroke="#141414" strokeWidth="2" vectorEffect="non-scaling-stroke" /><rect x="0" y="44" width="290" height="6" rx="3" fill="#141414" /></svg>
            <div className="fb-win">
              <picture>
                <source media="(min-width: 1024px)" type="image/webp" srcSet={photos.tall.webp} width={photos.tall.w} height={photos.tall.h} />
                <source media="(min-width: 1024px)" srcSet={photos.tall.jpg} width={photos.tall.w} height={photos.tall.h} />
                <source type="image/webp" srcSet={photos.square.webp} width={photos.square.w} height={photos.square.h} />
                <img className="fb-photo" src={photos.square.jpg} width={photos.square.w} height={photos.square.h} alt={photos.heroAlt} fetchpriority="high" />
              </picture>
            </div>
          </div>
        </figure>
      </div>
      <div className="stage-bar">
        <p id="stage-caption" className="caption" title="Portrait of Kabilan GR on a hanging poster.">Portrait of Kabilan GR on a hanging poster.</p>
        <div className="stage-tools" hidden>
          <button type="button" className="btn btn-line tool tool-step" data-tool="prev" aria-label="Previous" title="Previous"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg><span className="tool-label">Previous</span></button>
          <button type="button" className="btn btn-line tool tool-step" data-tool="next" aria-label="Next" title="Next"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg><span className="tool-label">Next</span></button>
          <button type="button" className="btn btn-line tool" data-tool="ripple" aria-label="Send a ripple" title="Send a ripple"><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true"><path d="M1.5 8c1.1-1.6 2.2-1.6 3.3 0s2.2 1.6 3.2 0 2.2-1.6 3.3 0 2.2 1.6 3.2 0" /><path d="M1.5 12c1.1-1.6 2.2-1.6 3.3 0s2.2 1.6 3.2 0 2.2-1.6 3.3 0 2.2 1.6 3.2 0" /><path d="M1.5 4c1.1-1.6 2.2-1.6 3.3 0s2.2 1.6 3.2 0 2.2-1.6 3.3 0 2.2 1.6 3.2 0" /></svg><span className="tool-label">Send a ripple</span></button>
        </div>
        <button type="button" className="btn btn-line fold-btn" id="fold-btn">Fold poster</button>
      </div>
    </div>
  );
}

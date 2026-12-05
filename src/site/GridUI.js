import React from 'react';

const COLS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];

export default function GridUI() {
  return (
    <>
      <div className="grid-overlay" hidden aria-hidden="true"><div className="grid-cols">{COLS.map((c) => <div key={c}></div>)}</div></div>
      <div className="ruler-layer" aria-hidden="true"></div>
      <div className="grid-bar" hidden>
        <p>Grid on. Click the page to drop a ruler.</p>
        <button type="button" className="btn btn-line btn-sm" id="rulers-clear">Clear rulers</button>
        <button type="button" className="btn btn-line btn-sm" id="plate-btn" hidden>Show print plate</button>
        <button type="button" className="btn btn-line btn-sm" id="grid-hide">Hide grid</button>
      </div>
    </>
  );
}

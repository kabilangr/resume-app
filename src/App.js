import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { LEGACY_ROUTES } from './utils/Constants';
import Site from './site/Site';

function App() {
  return (
    <Router basename={process.env.PUBLIC_URL} future={{ v7_startTransition: true }}>
      <Routes>
        <Route path="/" element={<Site />} />
        {Object.entries(LEGACY_ROUTES).map(([path, id]) => (
          <Route key={path} path={path} element={<Navigate to={'/#' + id} replace />} />
        ))}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
}

export default App;

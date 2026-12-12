import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import TourSearchApp from './TourSearchApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="p-4 max-w-5xl mx-auto">
      <TourSearchApp bffUrl={import.meta.env.VITE_BFF_URL ?? 'http://localhost:3000/api/v1'} />
    </div>
  </React.StrictMode>,
);

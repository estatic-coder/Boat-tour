import React from 'react';
import ReactDOM from 'react-dom/client';
import { DEMO_IDS } from '@excursions/shared-types';
import './index.css';
import LivePickupApp from './LivePickupApp';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <div className="p-4 max-w-5xl mx-auto">
      <LivePickupApp
        bffUrl={import.meta.env.VITE_BFF_URL ?? 'http://localhost:3000/api/v1'}
        departureId={DEMO_IDS.departures.alleppeyMorning}
      />
    </div>
  </React.StrictMode>,
);

import React, { Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-500">Loading Kerala Excursions...</div>}>
      <App />
    </Suspense>
  </React.StrictMode>,
);

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { startApp } from './app/start';
import './styles/index.css';

const root = document.getElementById('app');
if (!root) throw new Error('No #app element');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
startApp();

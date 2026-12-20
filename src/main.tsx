import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './shared';
import { App } from './ui/App';
import { AppProvider } from './ui/state';
import './ui/styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppProvider><App /></AppProvider>
  </StrictMode>,
);

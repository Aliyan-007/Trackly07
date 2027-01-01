import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/index.css';
import './styles/tokens.css';
import './styles/mobile.css';
import './styles/app-mobile.css';
import './styles/refinement.css';
import './styles/journal-selects.css';
import './styles/google-calendar.css';
import './styles/design-system.css';
import App from './App';
import { AppErrorBoundary } from './components/shared/AppErrorBoundary';
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </StrictMode>,
);

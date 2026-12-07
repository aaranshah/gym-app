import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import 'chessground/assets/chessground.base.css';
import 'chessground/assets/chessground.cburnett.css';
import './styles.css';
import { App } from './App';
import * as actions from './lib/actions';
import * as store from './lib/store';

// Dev-only hooks for browser tests.
if (import.meta.env.DEV) Object.assign(window, { __store: store, __actions: actions });

// Self-hosted fonts, except in the artifact build, which links Google Fonts instead.
if (import.meta.env.MODE !== 'artifact') void import('./fonts');

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

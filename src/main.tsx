import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ensureStorageHeadroom } from './pwa/storage';
import { App } from './ui/views/App';
import './ui/styles/tokens.css';
import './ui/styles/directions.css';
import './ui/styles/structure/console.css';
import './ui/styles/structure/gazette.css';
import './ui/styles/structure/ciel.css';
import './ui/styles/structure/lisible.css';
import './ui/styles/base.css';

const container = document.getElementById('root');
if (container === null) {
  throw new Error('Element racine #root introuvable.');
}

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

void ensureStorageHeadroom(Date.now());

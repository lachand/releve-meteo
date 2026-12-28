import { render, screen } from '@testing-library/react';
import { lazy } from 'react';
import type { ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LAZY_FAILURE, failureText } from '../lazyFailure';
import { LazyBoundary } from './LazyBoundary';

afterEach(() => {
  vi.restoreAllMocks();
});

const Loaded = lazy(() => Promise.resolve({ default: () => <p>Le panneau est là.</p> }));
const Pending = lazy(
  () =>
    new Promise<{ default: () => ReactElement }>(() => {
      // Ne se resout jamais : le telechargement est en cours.
    }),
);
const Broken = lazy(() => Promise.reject(new Error('Unable to preload CSS for /assets/Panel.css')));

describe('LazyBoundary', () => {
  it('montre le panneau une fois son code arrive', async () => {
    render(
      <LazyBoundary fallback={<p>Chargement…</p>}>
        <Loaded />
      </LazyBoundary>,
    );
    expect(await screen.findByText('Le panneau est là.')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('montre l’attente pendant le téléchargement, sans phrase d’échec', () => {
    render(
      <LazyBoundary fallback={<p>Chargement…</p>}>
        <Pending />
      </LazyBoundary>,
    );
    expect(screen.getByText('Chargement…')).toBeInTheDocument();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('remplace le panneau par une phrase quand son code n’arrive pas, et laisse le reste de la page', async () => {
    // React journalise l'erreur attrapee et jsdom la rapporte a la fenetre ; ce bruit-la n'est pas ce que l'essai regarde.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hush = (event: ErrorEvent): void => event.preventDefault();
    window.addEventListener('error', hush);
    render(
      <main>
        <h1>Relevé</h1>
        <LazyBoundary fallback={<p>Chargement…</p>}>
          <Broken />
        </LazyBoundary>
        <p>Le reste de la page.</p>
      </main>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(LAZY_FAILURE);
    expect(screen.getByRole('heading', { name: 'Relevé' })).toBeInTheDocument();
    expect(screen.getByText('Le reste de la page.')).toBeInTheDocument();
    expect(screen.queryByText('Chargement…')).toBeNull();
    window.removeEventListener('error', hush);
  });

  it('dit sa propre phrase quand on la lui donne (un onglet, un réglage)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const hush = (event: ErrorEvent): void => event.preventDefault();
    window.addEventListener('error', hush);
    render(
      <LazyBoundary fallback={<p>Chargement…</p>} failure={failureText('Cet onglet')}>
        <Broken />
      </LazyBoundary>,
    );
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Cet onglet n’a pas pu se charger, le réseau a peut-être coupé. Rechargez la page pour le revoir.',
    );
    window.removeEventListener('error', hush);
  });
});

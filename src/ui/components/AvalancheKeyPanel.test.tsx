import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { HttpResult } from '../../data/clients/http';
import { AvalancheKeyPanel } from './AvalancheKeyPanel';

const KEY = 'cle-meteofrance-abcdef-123456';
const OTHER = 'autre-cle-meteofrance-654321';

function setup(
  options: { savedKey?: string | null; test?: (key: string) => Promise<HttpResult<unknown>> } = {},
) {
  const onSave = vi.fn();
  const onTest = vi.fn(
    options.test ?? (() => Promise.resolve({ ok: true, value: {} } as HttpResult<unknown>)),
  );
  const user = userEvent.setup();
  render(<AvalancheKeyPanel savedKey={options.savedKey ?? null} onSave={onSave} onTest={onTest} />);
  const field = screen.getByLabelText('Clé API Météo-France pour le bulletin d’avalanche');
  return { onSave, onTest, user, field };
}

describe('AvalancheKeyPanel : ce que l’on dit avant de demander une clé', () => {
  it('nomme l’API a souscrire, le type de cle et la duree de validite, avec le lien du portail', () => {
    setup();
    expect(screen.getByRole('region', { name: /Montagne/ })).toBeInTheDocument();
    expect(screen.getByText(/DonneesPubliquesBRA/)).toBeInTheDocument();
    expect(screen.getByText(/API Key/)).toBeInTheDocument();
    expect(screen.getByText(/une heure/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /portail des API de Météo-France/ })).toHaveAttribute(
      'href',
      'https://portail-api.meteofrance.fr',
    );
  });

  it('dit ou va la cle et ce qu’elle ne devient jamais', () => {
    setup();
    expect(screen.getByText(/reste sur cet appareil/)).toBeInTheDocument();
    expect(screen.getByText(/jamais dans une adresse/)).toBeInTheDocument();
    expect(screen.getByText(/Sans clé, aucune demande/)).toBeInTheDocument();
  });

  it('dit que la mesure d’une station se regle a part, sans promettre qu’une seule cle suffit', () => {
    setup();
    expect(screen.getByText(/se règle à part, dans la section suivante/)).toBeInTheDocument();
    expect(screen.queryByText(/La même clé/)).not.toBeInTheDocument();
    expect(screen.queryByText(/avec la même application/)).not.toBeInTheDocument();
    // Ce panneau ne parle que du bulletin : l'API des stations a son propre panneau.
    expect(screen.queryByText(/Données d’observation/)).not.toBeInTheDocument();
    expect(screen.getByText(/l’essai lit le bulletin du Mont-Blanc/)).toBeInTheDocument();
  });

  it('masque la cle saisie, et l’affiche a la demande', async () => {
    const { user, field } = setup();
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'off');
    await user.click(screen.getByRole('checkbox', { name: 'Afficher la clé' }));
    expect(field).toHaveAttribute('type', 'text');
  });
});

describe('AvalancheKeyPanel : enregistrer, effacer', () => {
  it('enregistre la cle saisie, sans les espaces du copier-coller, et le dit sans la citer', async () => {
    const { user, field, onSave } = setup();
    await user.type(field, `  ${KEY}  `);
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledWith(KEY);
    expect(screen.getByRole('status')).toHaveTextContent('Clé enregistrée sur cet appareil.');
    expect(screen.getByRole('status')).not.toHaveTextContent(KEY);
  });

  it('refuse une valeur inutilisable et dit pourquoi, sans rien enregistrer', async () => {
    const { user, field, onSave } = setup();
    await user.type(field, 'trop court');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent(
      'Cette clé n’est pas utilisable : au moins 8 caractères, sans espace ni accent. Copiez-la telle que le portail la donne.',
    );
  });

  it('n’enregistre rien tant que le champ est vide ou identique a la cle enregistree', async () => {
    const { user, field } = setup({ savedKey: KEY });
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.clear(field);
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.type(field, KEY);
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await user.type(field, 'x');
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeEnabled();
  });

  it('dit qu’une cle est enregistree sans la montrer, et propose de l’effacer', async () => {
    const { user, field, onSave } = setup({ savedKey: KEY });
    expect(screen.getByRole('status')).toHaveTextContent(
      `Une clé de ${KEY.length} caractères est enregistrée sur cet appareil.`,
    );
    expect(screen.getByRole('status')).not.toHaveTextContent(KEY);
    expect(field).toHaveValue(KEY);
    await user.click(screen.getByRole('button', { name: 'Effacer la clé' }));
    expect(onSave).toHaveBeenCalledWith(null);
    expect(field).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent('Clé effacée de cet appareil.');
  });

  it('ne propose pas d’effacer quand aucune cle n’est enregistree', () => {
    setup();
    expect(screen.queryByRole('button', { name: 'Effacer la clé' })).not.toBeInTheDocument();
  });
});

describe('AvalancheKeyPanel : tester la clé', () => {
  it('n’appelle jamais le service avant que l’on touche « Tester la clé »', () => {
    const { onTest } = setup({ savedKey: KEY });
    expect(onTest).not.toHaveBeenCalled();
  });

  it('essaie la cle saisie, sans l’enregistrer, et dit qu’elle est acceptee et pas encore enregistree', async () => {
    const { user, field, onTest, onSave } = setup();
    await user.type(field, KEY);
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu. Elle n’est pas encore enregistrée : touchez « Enregistrer ».',
      ),
    );
    expect(onTest).toHaveBeenCalledWith(KEY);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('ne dit pas « pas encore enregistree » pour la cle deja enregistree', async () => {
    const { user } = setup({ savedKey: KEY });
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Clé acceptée par Météo-France : le bulletin du Mont-Blanc a été lu.',
      ),
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('pas encore enregistrée');
  });

  it('dit un refus de Météo-France, sans jamais citer la cle', async () => {
    const { user, field } = setup({
      test: () =>
        Promise.resolve({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 401' } }),
    });
    await user.type(field, OTHER);
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Météo-France refuse la clé (réponse 401)',
      ),
    );
    expect(screen.getByRole('status')).not.toHaveTextContent(OTHER);
  });

  it('bloque le bouton pendant l’essai et le dit', async () => {
    let finish: (result: HttpResult<unknown>) => void = () => undefined;
    const { user } = setup({
      savedKey: KEY,
      test: () =>
        new Promise<HttpResult<unknown>>((resolve) => {
          finish = resolve;
        }),
    });
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    expect(screen.getByRole('button', { name: 'Essai en cours' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Essai en cours');
    finish({ ok: true, value: {} });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tester la clé' })).toBeEnabled(),
    );
  });

  it('refuse d’essayer une valeur inutilisable sans appeler le service', async () => {
    const { user, field, onTest } = setup();
    await user.type(field, 'court');
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    expect(onTest).not.toHaveBeenCalled();
    expect(screen.getByRole('status')).toHaveTextContent('Cette clé n’est pas utilisable');
  });

  it('n’essaie rien quand le champ est vide', () => {
    setup();
    expect(screen.getByRole('button', { name: 'Tester la clé' })).toBeDisabled();
  });

  it('ignore le resultat d’un essai devenu inutile quand la cle a ete changee entre-temps', async () => {
    let finish: (result: HttpResult<unknown>) => void = () => undefined;
    const { user, field } = setup({
      savedKey: KEY,
      test: () =>
        new Promise<HttpResult<unknown>>((resolve) => {
          finish = resolve;
        }),
    });
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    await user.clear(field);
    await user.type(field, OTHER);
    finish({ ok: true, value: {} });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tester la clé' })).toBeEnabled(),
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Clé acceptée');
  });
});

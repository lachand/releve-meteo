import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { HttpResult } from '../../data/clients/http';
import { StationObsKeyPanel } from './StationObsKeyPanel';

const KEY = 'cle-observations-abcdef-123456';
const OTHER = 'autre-cle-observations-654321';
const LABEL = 'Clé API Météo-France pour les mesures des stations';

type Listed = HttpResult<readonly unknown[]>;

function setup(
  options: {
    savedKey?: string | null;
    bulletinKeySaved?: boolean;
    test?: (key: string) => Promise<Listed>;
  } = {},
) {
  const onSave = vi.fn();
  const onTest = vi.fn(
    options.test ?? (() => Promise.resolve({ ok: true, value: [1, 2, 3] } as Listed)),
  );
  const user = userEvent.setup();
  render(
    <StationObsKeyPanel
      savedKey={options.savedKey ?? null}
      bulletinKeySaved={options.bulletinKeySaved ?? false}
      onSave={onSave}
      onTest={onTest}
    />,
  );
  const field = screen.getByLabelText(LABEL);
  return { onSave, onTest, user, field };
}

describe('StationObsKeyPanel : ce que l’on dit avant de demander une clé', () => {
  it('est une section nommee, distincte de celle du bulletin d’avalanche', () => {
    setup();
    expect(screen.getByRole('region', { name: /Mesures des stations/ })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Montagne/ })).not.toBeInTheDocument();
  });

  it('nomme l’API a souscrire, le type de cle et la duree de validite, avec le lien du portail', () => {
    setup();
    expect(screen.getByText(/Données d’observation/, { selector: 'li' })).toBeInTheDocument();
    expect(screen.getByText(/API Key/)).toBeInTheDocument();
    expect(screen.getByText(/une heure/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /portail des API de Météo-France/ })).toHaveAttribute(
      'href',
      'https://portail-api.meteofrance.fr',
    );
  });

  it('dit que l’essai lit la liste des stations et pas un bulletin', () => {
    setup();
    expect(screen.getByText(/l’essai lit la liste des stations/)).toBeInTheDocument();
    expect(screen.queryByText(/Mont-Blanc/)).not.toBeInTheDocument();
  });

  it('dit ou va la cle, ce qu’elle ne devient jamais, et que sans cle rien n’est demande', () => {
    setup();
    expect(screen.getByText(/reste sur cet appareil/)).toBeInTheDocument();
    expect(screen.getByText(/jamais dans une adresse/)).toBeInTheDocument();
    expect(screen.getByText(/Sans clé, aucune demande/)).toBeInTheDocument();
  });

  it('dit que la cle du bulletin est essayee a defaut, sans affirmer que le portail en donne une seule', () => {
    setup();
    expect(screen.getByText(/la clé du bulletin d’avalanche est essayée/)).toBeInTheDocument();
    expect(screen.queryByText(/La même clé/)).not.toBeInTheDocument();
  });

  it('masque la cle saisie, et l’affiche a la demande', async () => {
    const { user, field } = setup();
    expect(field).toHaveAttribute('type', 'password');
    expect(field).toHaveAttribute('autocomplete', 'off');
    await user.click(screen.getByRole('checkbox', { name: 'Afficher la clé' }));
    expect(field).toHaveAttribute('type', 'text');
  });
});

describe('StationObsKeyPanel : a defaut de cle propre', () => {
  it('dit que la cle du bulletin est essayee quand elle existe et que celle-ci est vide', () => {
    setup({ bulletinKeySaved: true });
    expect(screen.getByRole('status')).toHaveTextContent(
      'Pas de clé propre à cette API : la clé du bulletin d’avalanche est essayée.',
    );
  });

  it('ne dit rien quand ni l’une ni l’autre n’existe', () => {
    setup({ bulletinKeySaved: false });
    expect(screen.getByRole('status')).toHaveTextContent('');
  });

  it('dit la cle propre enregistree, sans la citer, et plus la cle du bulletin', () => {
    setup({ savedKey: KEY, bulletinKeySaved: true });
    expect(screen.getByRole('status')).toHaveTextContent(
      `Une clé de ${KEY.length} caractères est enregistrée sur cet appareil.`,
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('bulletin');
    expect(screen.getByRole('status')).not.toHaveTextContent(KEY);
  });
});

describe('StationObsKeyPanel : enregistrer, effacer', () => {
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
    expect(screen.getByRole('status')).toHaveTextContent('Cette clé n’est pas utilisable');
  });

  it('efface la cle propre, et dit alors que celle du bulletin sert a nouveau', async () => {
    const { user, field, onSave } = setup({ savedKey: KEY, bulletinKeySaved: true });
    await user.click(screen.getByRole('button', { name: 'Effacer la clé' }));
    expect(onSave).toHaveBeenCalledWith(null);
    expect(field).toHaveValue('');
    expect(screen.getByRole('status')).toHaveTextContent(
      'Clé effacée de cet appareil. Pas de clé propre à cette API : la clé du bulletin d’avalanche est essayée.',
    );
  });

  it('efface la cle propre sans rien ajouter quand il n’y a pas de cle du bulletin non plus', async () => {
    const { user } = setup({ savedKey: KEY, bulletinKeySaved: false });
    await user.click(screen.getByRole('button', { name: 'Effacer la clé' }));
    expect(screen.getByRole('status').textContent).toBe('Clé effacée de cet appareil.');
  });
});

describe('StationObsKeyPanel : tester la clé', () => {
  it('n’appelle jamais le service avant que l’on touche « Tester la clé »', () => {
    const { onTest } = setup({ savedKey: KEY });
    expect(onTest).not.toHaveBeenCalled();
  });

  it('essaie la cle saisie, dit la liste lue avec son nombre, sans enregistrer', async () => {
    const { user, field, onTest, onSave } = setup();
    await user.type(field, KEY);
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    await waitFor(() =>
      expect(screen.getByRole('status')).toHaveTextContent(
        'Clé acceptée par Météo-France : la liste de ses stations d’observation a été lue (3 stations). Elle n’est pas encore enregistrée : touchez « Enregistrer ».',
      ),
    );
    expect(onTest).toHaveBeenCalledWith(KEY);
    expect(onSave).not.toHaveBeenCalled();
  });

  it('dit un refus de Météo-France sans jamais citer la cle ni parler du bulletin', async () => {
    const { user, field } = setup({
      test: () =>
        Promise.resolve({ ok: false, failure: { kind: 'malformed', detail: 'HTTP 403' } }),
    });
    await user.type(field, OTHER);
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    const status = screen.getByRole('status');
    await waitFor(() => expect(status).toHaveTextContent('réponse 403'));
    expect(status).toHaveTextContent('« Données d’observation »');
    expect(status).not.toHaveTextContent(OTHER);
    expect(status).not.toHaveTextContent('Mont-Blanc');
  });

  it('bloque le bouton pendant l’essai et ignore un resultat devenu inutile', async () => {
    let finish: (result: Listed) => void = () => undefined;
    const { user, field } = setup({
      savedKey: KEY,
      test: () =>
        new Promise<Listed>((resolve) => {
          finish = resolve;
        }),
    });
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    expect(screen.getByRole('button', { name: 'Essai en cours' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, OTHER);
    finish({ ok: true, value: [1] });
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Tester la clé' })).toBeEnabled(),
    );
    expect(screen.getByRole('status')).not.toHaveTextContent('Clé acceptée');
  });

  it('refuse d’essayer une valeur inutilisable sans appeler le service', async () => {
    const { user, field, onTest } = setup();
    await user.type(field, 'court');
    await user.click(screen.getByRole('button', { name: 'Tester la clé' }));
    expect(onTest).not.toHaveBeenCalled();
    expect(within(screen.getByRole('region')).getByRole('status')).toHaveTextContent(
      'Cette clé n’est pas utilisable',
    );
  });
});

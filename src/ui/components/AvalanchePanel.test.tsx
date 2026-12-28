import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import apiMontBlancRaw from '../../../tests/fixtures/live/avalanche-bra-api-mont-blanc.xml?raw';
import { mapAvalanche } from '../../data/clients/avalanche';
import type { HttpFailure } from '../../data/clients/http';
import type { AvalancheBulletin } from '../../domain/avalanche';
import type { Massif } from '../../domain/massif';
import type { AvalancheView } from '../avalancheView';
import type { DatasetState } from '../hooks/useDataset';
import { AvalanchePanel } from './AvalanchePanel';

const MASSIF: Massif = { id: 3, name: 'Mont-Blanc', zone: 'Alpes du Nord', rings: [] };
// Lundi 28 decembre 2026, 15 h 40 a Paris : le bulletin du 27 (16 h) est en vigueur jusqu'a 18 h.
const NOW = new Date('2026-12-28T14:40:58Z');
const AFTER = new Date('2026-12-28T17:30:00Z');
const NBSP = '\u00a0';

function bulletin(): AvalancheBulletin {
  const result = mapAvalanche(apiMontBlancRaw, 3);
  if (!result.ok) {
    throw new Error('capture illisible');
  }
  return result.value;
}

function ready(value: AvalancheBulletin, stale = false): DatasetState<AvalancheBulletin> {
  return { status: 'ready', value, fetchedAt: NOW.getTime(), stale };
}

function bulletinView(state: DatasetState<AvalancheBulletin>): AvalancheView {
  return { kind: 'bulletin', massif: MASSIF, state };
}

function setup(view: AvalancheView, options: { now?: Date; elevation?: number } = {}) {
  const onOpenSettings = vi.fn();
  render(
    <AvalanchePanel
      view={view}
      elevation={options.elevation ?? 1035}
      now={options.now ?? NOW}
      onOpenSettings={onOpenSettings}
    />,
  );
  return { onOpenSettings, user: userEvent.setup() };
}

describe('AvalanchePanel : contours indisponibles', () => {
  it('dit que l’on ne sait pas si le lieu est en massif, et renvoie aux bulletins officiels', () => {
    setup({ kind: 'outlines-unavailable' });
    expect(screen.getByText(/contours des massifs n’ont pas pu être lus/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /bulletins de Météo-France/ })).toHaveAttribute(
      'href',
      'https://meteofrance.com/meteo-montagne',
    );
  });
});

describe('AvalanchePanel : sans clé', () => {
  it('nomme le massif, dit qu’aucune demande n’est faite sans clé, et propose de la régler', async () => {
    const { user, onOpenSettings } = setup({ kind: 'no-key', massif: MASSIF });
    expect(screen.getByText('Mont-Blanc · Alpes du Nord')).toBeInTheDocument();
    expect(screen.getByText(/aucune demande n’est faite sans elle/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it('donne le lien du bulletin officiel de la zone du massif', () => {
    setup({ kind: 'no-key', massif: MASSIF });
    expect(screen.getByRole('link', { name: /Bulletin officiel de Météo-France/ })).toHaveAttribute(
      'href',
      'https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche',
    );
  });

  it('ne montre aucun indice : il n’y a rien à citer sans bulletin', () => {
    setup({ kind: 'no-key', massif: MASSIF });
    expect(screen.queryByText(/\(faible\)|\(limité\)|\(marqué\)/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-provenance]')).toBeNull();
  });
});

describe('AvalanchePanel : lecture du bulletin', () => {
  it('dit la lecture en cours', () => {
    setup(bulletinView({ status: 'loading' }));
    expect(screen.getByText('Lecture du bulletin…')).toBeInTheDocument();
  });

  it('dit un refus de la clé et propose de la corriger', async () => {
    const failure: HttpFailure = { kind: 'malformed', detail: 'HTTP 401' };
    const { user, onOpenSettings } = setup(bulletinView({ status: 'error', failure }));
    expect(screen.getByText(/Météo-France refuse la clé \(réponse 401\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Régler la clé' }));
    expect(onOpenSettings).toHaveBeenCalledOnce();
  });

  it('dit l’absence de bulletin (hors saison) sans proposer de changer la clé', () => {
    const failure: HttpFailure = { kind: 'malformed', detail: 'HTTP 404' };
    setup(bulletinView({ status: 'error', failure }));
    expect(
      screen.getByText(/ne publie pas de bulletin pour ce massif en ce moment/),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Régler la clé' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Bulletin officiel de Météo-France/ }),
    ).toBeInTheDocument();
  });

  it('dit une panne du réseau, avec le lien officiel', () => {
    setup(bulletinView({ status: 'error', failure: { kind: 'network' } }));
    expect(
      screen.getByText('Le réseau ne répond pas : le bulletin n’a pas pu être lu.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: /Bulletin officiel de Météo-France/ }),
    ).toBeInTheDocument();
  });
});

describe('AvalanchePanel : un bulletin perimé n’est jamais présenté comme celui du jour', () => {
  it('dit la fin du bulletin avec sa date entière, sans montrer ses indices ni ses textes', () => {
    setup(bulletinView(ready(bulletin())), { now: AFTER });
    expect(
      screen.getByText(
        /pris fin le 28 décembre à 18h \(heure de Paris\) : il n’est plus en vigueur/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByText(/\(faible\)|\(limité\)/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Plaques à vent réactives/)).not.toBeInTheDocument();
    expect(document.querySelector('[data-provenance]')).toBeNull();
    expect(
      screen.getByRole('link', { name: /Bulletin officiel de Météo-France/ }),
    ).toBeInTheDocument();
  });

  it('un bulletin à l’échéance exacte est déjà périmé', () => {
    setup(bulletinView(ready(bulletin())), { now: new Date('2026-12-28T17:00:00Z') });
    expect(screen.getByText(/n’est plus en vigueur/)).toBeInTheDocument();
  });
});

describe('AvalanchePanel : le bulletin en vigueur, cité tel que publié', () => {
  it('dit le massif, l’heure d’émission et l’échéance, en heure de Paris', () => {
    setup(bulletinView(ready(bulletin())));
    expect(screen.getByText('Mont-Blanc · Alpes du Nord')).toBeInTheDocument();
    expect(
      screen.getByText('Bulletin de hier 16h, valable jusqu’à aujourd’hui 18h (heure de Paris).'),
    ).toBeInTheDocument();
  });

  it('donne l’indice de chaque tranche avec son nom officiel, comme prévision, sans couleur de danger', () => {
    setup(bulletinView(ready(bulletin())));
    const list = screen.getByRole('list', { name: 'Indice de risque par tranche d’altitude' });
    const items = within(list).getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      `Sous 2000${NBSP}m : 1 (faible)`,
      `Au-dessus de 2000${NBSP}m : 2 (limité)`,
    ]);
    expect(list).toHaveAttribute('data-provenance', 'forecast');
    expect(document.querySelector('[style]')).toBeNull();
    expect(document.querySelector('[data-level]')).toBeNull();
  });

  it('cite la phrase du bulletin sur le risque', () => {
    setup(bulletinView(ready(bulletin())));
    expect(
      screen.getByText('« Au-dessus de 2000m indice de risque limité, plus bas indice faible. »'),
    ).toBeInTheDocument();
  });

  it('met l’altitude du lieu à côté des tranches, sans dire laquelle s’applique', () => {
    setup(bulletinView(ready(bulletin())), { elevation: 1035 });
    expect(
      screen.getByText('Altitude du lieu : 1035 m (lue dans la prévision).'),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Relevé ne dit pas laquelle s’applique à votre lieu/),
    ).toBeInTheDocument();
  });

  it('dit que l’altitude n’est pas lue plutôt que d’en inventer une', () => {
    setup(bulletinView(ready(bulletin())), { elevation: 0 });
    expect(screen.getByText('Altitude du lieu : non lue.')).toBeInTheDocument();
  });

  it('dit la rose des pentes, les départs spontanés et les déclenchements, tels que publiés', () => {
    setup(bulletinView(ready(bulletin())));
    expect(screen.getByText('Pentes signalées : toutes les orientations.')).toBeInTheDocument();
    expect(screen.getByText('Départs spontanés')).toBeInTheDocument();
    expect(
      screen.getByText('Départs au sol dans les pentes raides et lisses.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Déclenchements par un skieur')).toBeInTheDocument();
    expect(screen.getByText('Plaques à vent réactives en altitude.')).toBeInTheDocument();
  });

  it('donne la tendance du lendemain avec son jour et le commentaire du bulletin', () => {
    setup(bulletinView(ready(bulletin())));
    expect(
      screen.getByRole('heading', { name: 'Tendance pour le 29 décembre' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Indice de risque limité')).toBeInTheDocument();
    expect(screen.getByText(/le risque est stationnaire/i)).toBeInTheDocument();
  });

  it('range la situation avalancheuse et la neige dans des détails, avec le texte entier', () => {
    setup(bulletinView(ready(bulletin())));
    const situation = screen.getByText('Situation avalancheuse').closest('details');
    expect(situation).not.toBeNull();
    expect(
      within(situation as HTMLElement).getByText(
        'Le vent crée des nouvelles instabilités dans la neige restée meuble.',
      ),
    ).toBeInTheDocument();
    expect(
      within(situation as HTMLElement).getByText(/Plaques à vent : elles se sont formées/),
    ).toBeInTheDocument();
    const snow = screen.getByText('Neige et conditions').closest('details');
    expect(snow).not.toBeNull();
    expect(
      within(snow as HTMLElement).getByText(/l’enneigement est normal à toutes altitudes/),
    ).toBeInTheDocument();
  });

  it('dit qui parle, sans résumé ni verdict, et donne le lien officiel', () => {
    setup(bulletinView(ready(bulletin())));
    expect(screen.getByText(/Ce n’est pas un calcul de Relevé/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Bulletin officiel de Météo-France/ })).toHaveAttribute(
      'href',
      'https://meteofrance.com/meteo-montagne/alpes-du-nord/risques-avalanche',
    );
  });

  it('chaque valeur publiée porte sa provenance : une prévision de Météo-France', () => {
    setup(bulletinView(ready(bulletin())));
    const marked = Array.from(document.querySelectorAll('[data-provenance]'));
    expect(marked.length).toBeGreaterThanOrEqual(5);
    for (const element of marked) {
      expect(element.getAttribute('data-provenance')).toBe('forecast');
    }
  });

  it('dit une copie enregistrée quand le réseau ne répond plus', () => {
    setup(bulletinView(ready(bulletin(), true)));
    expect(screen.getByText(/Copie enregistrée : le réseau ne répond pas/)).toBeInTheDocument();
  });

  it('dit un bulletin amendé, et cite l’avis de Météo-France quand il y en a un', () => {
    setup(bulletinView(ready({ ...bulletin(), amended: true, notice: 'fort risque d’avalanche' })));
    expect(screen.getByText(/Bulletin amendé/)).toBeInTheDocument();
    expect(screen.getByText('Avis de Météo-France : fort risque d’avalanche')).toBeInTheDocument();
  });

  it('montre une tranche à évolution comme le bulletin la donne', () => {
    const value = bulletin();
    setup(
      bulletinView(
        ready({
          ...value,
          bands: [
            { scope: { kind: 'below', altitudeM: 2200 }, index: 2, evolution: 1 },
            { scope: { kind: 'above', altitudeM: 2200 }, index: 3, evolution: null },
          ],
        }),
      ),
    );
    const items = within(screen.getByRole('list', { name: /Indice de risque/ })).getAllByRole(
      'listitem',
    );
    expect(items[0]?.textContent).toBe(`Sous 2200${NBSP}m : 2 (limité), évoluant en 1 (faible)`);
  });

  it('ne montre pas de bloc vide : un texte absent du bulletin n’est pas remplacé par un texte inventé', () => {
    const value = bulletin();
    setup(
      bulletinView(
        ready({
          ...value,
          riskComment: null,
          spontaneous: null,
          triggered: null,
          summary: null,
          stability: { title: null, text: null },
          snowQuality: null,
          notice: null,
          slopes: { orientations: [], comment: 'accumulations / vent' },
          nextDay: { dateWall: null, maxIndex: null, label: null, comment: null },
        }),
      ),
    );
    expect(screen.queryByText('Départs spontanés')).not.toBeInTheDocument();
    expect(screen.queryByText('Situation avalancheuse')).not.toBeInTheDocument();
    expect(screen.queryByText('Neige et conditions')).not.toBeInTheDocument();
    expect(screen.queryByText(/Avis de Météo-France/)).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Tendance/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(/Le bulletin ne désigne aucune orientation de pente\./),
    ).toBeInTheDocument();
    expect(screen.getByText('« accumulations / vent »')).toBeInTheDocument();
  });

  it('reprend le résumé du bulletin quand les deux textes détaillés manquent', () => {
    setup(
      bulletinView(
        ready({
          ...bulletin(),
          spontaneous: null,
          triggered: null,
          summary: 'Départs spontanés : néant. Déclenchements skieurs : rares.',
        }),
      ),
    );
    expect(
      screen.getByText('Départs spontanés : néant. Déclenchements skieurs : rares.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Déclenchements par un skieur')).not.toBeInTheDocument();
  });
});

import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { SoilHourly } from '../../domain/soil';
import { mapSoil } from '../../data/clients/soil';
import { soilResponse } from '../../../tests/fixtures/soil';
import type { SoilFixtureOptions } from '../../../tests/fixtures/soil';
import type { DatasetState } from '../hooks/useDataset';
import { SoilPanel } from './SoilPanel';

// 10 h 12 locales le 28 septembre 2026, premier jour de la reponse de l'essai.
const NOW = new Date('2026-09-28T08:12:00Z');

function series(options: SoilFixtureOptions = {}): SoilHourly {
  const result = mapSoil(soilResponse(options));
  if (!result.ok) {
    throw new Error('fixture illisible');
  }
  return result.value;
}

function ready(value: SoilHourly, stale = false): DatasetState<SoilHourly> {
  return { status: 'ready', value, fetchedAt: 0, stale };
}

function panel(state: DatasetState<SoilHourly>) {
  return render(<SoilPanel state={state} now={NOW} />);
}

describe('SoilPanel', () => {
  it('dit la lecture en cours, puis l indisponibilite, sans valeur inventee', () => {
    const { rerender } = panel({ status: 'loading' });
    expect(screen.getByText('Lecture du sol…')).toBeInTheDocument();
    rerender(<SoilPanel state={{ status: 'idle' }} now={NOW} />);
    expect(screen.getByText('Lecture du sol…')).toBeInTheDocument();
    rerender(
      <SoilPanel
        state={{ status: 'error', failure: { kind: 'rate_limited', retryAfterMs: 1000 } }}
        now={NOW}
      />,
    );
    expect(screen.getByText('Sol et neige indisponibles pour l’instant.')).toBeInTheDocument();
    // Un quota atteint n'est pas dit ici : la panne et le quota se lisent dans le journal de diagnostic.
    expect(screen.queryByText(/quota/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('ouvre par le sol a 6 cm et l humidite de 3 a 9 cm, puis la neige et le bilan des sept jours', () => {
    const { container } = panel(ready(series()));
    expect(
      screen.getByText(`Sol à 6 cm : 15,8 °C. Humidité de 3 à 9 cm : 33 % du volume.`),
    ).toBeInTheDocument();
    expect(
      screen.getByText('Pas de neige au sol maintenant, ni annoncée sur les sept jours.'),
    ).toBeInTheDocument();
    // Pluie : 6 mm le 30 (14 h a 19 h) et 2,4 mm le 2 octobre ; ET0 : le total de sept jours de jour.
    expect(screen.getByText(/^Précipitations moins ET0 sur 7 jours : /)).toBeInTheDocument();
    expect(container.querySelectorAll('[data-provenance="forecast"]').length).toBeGreaterThan(10);
    expect(
      container.querySelectorAll('[data-provenance]:not([data-provenance="forecast"])'),
    ).toHaveLength(0);
  });

  it('montre la neige et le jour ou elle monte', () => {
    panel(ready(series({ snow: true })));
    expect(
      screen.getByText(/^Neige au sol : 2 cm maintenant, jusqu’à 18 cm jeudi 16h\.$/),
    ).toBeInTheDocument();
  });

  it('donne trois tableaux nommes, au clavier, dont chaque valeur porte sa provenance', () => {
    panel(ready(series()));
    for (const name of [
      'Précipitations et évapotranspiration, jour par jour',
      'Température du sol, maintenant et sur 48 heures',
      'Humidité du sol, maintenant et sur 48 heures',
    ]) {
      const region = screen.getByRole('region', { name });
      expect(region).toHaveAttribute('tabindex', '0');
      expect(within(region).getByRole('table')).toBeInTheDocument();
      const cells = region.querySelectorAll('td[data-donnee]');
      expect(cells.length).toBeGreaterThan(0);
      expect(
        region.querySelectorAll('td[data-donnee]:not([data-provenance="forecast"])'),
      ).toHaveLength(0);
    }
  });

  it('range l eau jour par jour : sept lignes, la pluie du troisieme jour, le bilan signe', () => {
    panel(ready(series()));
    const region = screen.getByRole('region', {
      name: 'Précipitations et évapotranspiration, jour par jour',
    });
    const rows = within(region).getAllByRole('row');
    // L'en-tete, puis sept jours.
    expect(rows).toHaveLength(8);
    expect(within(rows[1] as HTMLElement).getByRole('rowheader')).toHaveTextContent('lun. 28');
    // Le 30 : six heures a 1 mm.
    expect(within(rows[3] as HTMLElement).getAllByRole('cell')[0]).toHaveTextContent(`6,0 mm`);
    // Un jour sans pluie : le bilan est l'ET0 en negatif, avec le signe moins typographique.
    expect(within(rows[1] as HTMLElement).getAllByRole('cell')[2]?.textContent).toMatch(/^\u2212/);
  });

  it('range le sol par profondeur et par couche, avec la plage des 48 heures', () => {
    panel(ready(series()));
    const temperature = screen.getByRole('region', {
      name: 'Température du sol, maintenant et sur 48 heures',
    });
    const rows = within(temperature).getAllByRole('row');
    expect(rows).toHaveLength(5); // en-tete + 0, 6, 18 et 54 cm
    expect(within(rows[2] as HTMLElement).getByRole('rowheader')).toHaveTextContent(`6 cm`);
    expect(within(rows[4] as HTMLElement).getAllByRole('cell')[0]).toHaveTextContent(`16,0 °C`);
    const moisture = screen.getByRole('region', {
      name: 'Humidité du sol, maintenant et sur 48 heures',
    });
    expect(within(moisture).getAllByRole('row')).toHaveLength(6); // en-tete + cinq couches
    expect(within(moisture).getByRole('rowheader', { name: /^27 à 81\scm$/ })).toBeInTheDocument();
  });

  it('ecrit la formule du bilan, nomme le modele et dit qu il n est pas le modele retenu', () => {
    panel(ready(series()));
    expect(
      screen.getByText(/Bilan du jour = précipitations du jour moins ET0 du jour/),
    ).toBeInTheDocument();
    expect(screen.getByText(/FAO-56 Penman-Monteith/)).toBeInTheDocument();
    expect(
      screen.getByText(/Source : ICON, le modèle du service météorologique allemand/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Ce n’est pas le modèle retenu plus haut/)).toBeInTheDocument();
    expect(screen.getByText(/Rien ici n’est un conseil d’arrosage/)).toBeInTheDocument();
  });

  it('dit une quantite que le modele ne donne pas, sans la montrer comme nulle', () => {
    panel(
      ready(
        series({
          omit: [
            'snow_depth',
            'soil_temperature_0cm',
            'soil_temperature_6cm',
            'soil_temperature_18cm',
            'soil_temperature_54cm',
          ],
        }),
      ),
    );
    expect(
      screen.getByText(
        'Non fourni par ICON (DWD) pour ce point : la température du sol et la hauteur de neige.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: /Température du sol/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Neige au sol/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Pas de neige au sol/)).not.toBeInTheDocument();
    // Ce que le modele donne reste montre.
    expect(
      screen.getByRole('region', { name: 'Humidité du sol, maintenant et sur 48 heures' }),
    ).toBeInTheDocument();
  });

  it('dit tout ce qui manque quand le modele ne donne rien du tout', () => {
    panel(
      ready(
        series({
          nulled: [
            'soil_temperature_0cm',
            'soil_temperature_6cm',
            'soil_temperature_18cm',
            'soil_temperature_54cm',
            'soil_moisture_0_to_1cm',
            'soil_moisture_1_to_3cm',
            'soil_moisture_3_to_9cm',
            'soil_moisture_9_to_27cm',
            'soil_moisture_27_to_81cm',
            'snow_depth',
            'et0_fao_evapotranspiration',
            'precipitation',
          ],
        }),
      ),
    );
    expect(
      screen.getByText(
        'Non fourni par ICON (DWD) pour ce point : la température du sol, l’humidité du sol, la hauteur de neige et les précipitations et l’évapotranspiration.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('dit un bilan incomplet plutot qu un total faux, et garde les jours complets', () => {
    panel(ready(series({ days: 5 })));
    expect(
      screen.getByText(
        /^Bilan précipitations moins ET0 sur 7 jours incomplet : 5 jours sur 7 ont leurs 24 heures\.$/,
      ),
    ).toBeInTheDocument();
    const region = screen.getByRole('region', {
      name: 'Précipitations et évapotranspiration, jour par jour',
    });
    expect(within(region).getAllByRole('row')).toHaveLength(6); // en-tete + cinq jours
  });

  it('dit que la copie est gardee quand le service n a pas pu la renouveler', () => {
    panel(ready(series(), true));
    expect(
      screen.getByText(
        'Ces valeurs viennent d’une copie gardée sur l’appareil, que le service n’a pas pu renouveler.',
      ),
    ).toBeInTheDocument();
  });

  it('ne dit pas la copie gardee quand les valeurs sont fraiches', () => {
    panel(ready(series()));
    expect(screen.queryByText(/copie gardée/)).not.toBeInTheDocument();
  });
});

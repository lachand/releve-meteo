import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { aerodromeObservation } from '../../domain/aerodromes';
import type { AerodromeObservation, AerodromeReport } from '../../domain/aerodromes';
import { MISSING } from '../format';
import { AerodromeLine } from './AerodromeLine';

/*
 * La mesure d'un aerodrome voisin sous « Maintenant » : ce que le bulletin dit, d'ou il vient, de quand
 * il date et a quelle distance du lieu il a ete pris. Elle porte la provenance « mesure », ne parle
 * jamais au nom de Meteo-France, et se tait quand il n'y a rien de proche ou de recent a dire.
 */

/** 2026-12-13T12:00:00Z : 13 h a Paris. */
const NOW = new Date(Date.UTC(2026, 11, 13, 12, 0, 0));
const MINUTE_MS = 60_000;
const KMH_PER_KNOT = 1.852;

function report(overrides: Partial<AerodromeReport> = {}): AerodromeReport {
  return {
    id: 'LFLY',
    name: 'Lyon/Bron',
    latitude: 45.727,
    longitude: 4.944,
    elevation: 200,
    observedAtMs: NOW.getTime() - 20 * MINUTE_MS,
    temperature: 9,
    dewPoint: 6,
    windDirection: 250,
    windVariable: false,
    windSpeed: 15 * KMH_PER_KNOT,
    windGust: null,
    pressure: 1015,
    visibility: 10000,
    weather: null,
    sky: 'OVC',
    bulletin: 'METAR LFLY 131140Z 25015KT 9999 OVC012 09/06 Q1015',
    ...overrides,
  };
}

function observe(overrides: Partial<AerodromeReport> = {}): AerodromeObservation {
  return aerodromeObservation({
    latitude: 45.7578,
    longitude: 4.832,
    elevation: 170,
    reports: [report(overrides)],
    now: NOW,
  });
}

function renderLine(observation: AerodromeObservation | null, windUnit: 'kmh' | 'kt' = 'kmh') {
  return render(<AerodromeLine observation={observation} windUnit={windUnit} />);
}

describe('AerodromeLine, rien a dire', () => {
  it('ne rend rien tant que le relais n est pas lu, ou quand aucun aerodrome n est proche', () => {
    const { container, rerender } = renderLine(null);
    expect(container).toBeEmptyDOMElement();
    rerender(<AerodromeLine observation={{ status: 'none' }} windUnit="kmh" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('AerodromeLine, un bulletin recent', () => {
  it('dit qui a mesure, quand, et combien, avec la provenance mesuree', () => {
    renderLine(observe());
    const line = screen.getByText(/Mesuré à l’aérodrome de/).closest('p');
    expect(line).toHaveAttribute('data-provenance', 'observed');
    expect(line).toHaveTextContent(/Lyon\/Bron/);
    expect(line).toHaveTextContent(/LFLY/);
    // 11 h 40 UTC = 12 h 40 a Paris : l'heure du bulletin, pas celle de l'appareil.
    expect(line).toHaveTextContent(/à 12h40/);
    expect(line).toHaveTextContent(/9\s*°C/);
    expect(line).toHaveTextContent(/il y a 20 min/);
  });

  it('dit a quelle distance et a quelle altitude la mesure a ete prise', () => {
    renderLine(observe());
    expect(screen.getByText(/km du lieu, 30 m plus haut/)).toBeInTheDocument();
  });

  it('dit d ou vient le bulletin, sans jamais parler au nom de Meteo-France', () => {
    const { container } = renderLine(observe());
    expect(screen.getByText(/Bulletin METAR/)).toBeInTheDocument();
    expect(screen.getByText(/NOAA/)).toBeInTheDocument();
    expect(container).not.toHaveTextContent(/Météo-France/i);
  });

  it('dit le vent dans l unite choisie, avec sa direction', () => {
    const { unmount } = renderLine(observe());
    expect(screen.getByText(/Vent 28 km\/h du O/)).toBeInTheDocument();
    unmount();
    renderLine(observe(), 'kt');
    expect(screen.getByText(/Vent 15 kt du O/)).toBeInTheDocument();
  });

  it('dit les rafales, le vent variable et le vent calme', () => {
    const gusts = renderLine(observe({ windGust: 29 * KMH_PER_KNOT }));
    expect(screen.getByText(/rafales 54 km\/h/)).toBeInTheDocument();
    gusts.unmount();

    const variable = renderLine(
      observe({ windDirection: null, windVariable: true, windSpeed: KMH_PER_KNOT }),
    );
    expect(screen.getByText(/Vent 2 km\/h, direction variable/)).toBeInTheDocument();
    variable.unmount();

    renderLine(observe({ windDirection: 0, windSpeed: 0 }));
    expect(screen.getByText(/Vent calme/)).toBeInTheDocument();
  });

  it('ne dit rien du vent quand le bulletin n en donne pas', () => {
    renderLine(observe({ windDirection: null, windSpeed: null }));
    const line = screen.getByText(/Mesuré à l’aérodrome de/).closest('p');
    expect(line).not.toHaveTextContent(/Vent/);
  });

  it('dit que la temperature manque au lieu de la remplacer par zero', () => {
    const { container } = renderLine(observe({ temperature: null }));
    expect(container).toHaveTextContent(/température absente du bulletin/);
    const line = screen.getByText(/Mesuré à l’aérodrome de/).closest('p');
    expect(line).not.toHaveTextContent(/0\s*°C/);
  });

  it('garde un zero pour ce qu il est : une temperature de 0 degre se lit', () => {
    renderLine(observe({ temperature: 0 }));
    expect(screen.getByText(/Mesuré à l’aérodrome de/).closest('p')).toHaveTextContent(/0\s*°C/);
  });

  it('signe la temperature negative avec le signe moins typographique', () => {
    renderLine(observe({ temperature: -2.4 }));
    expect(screen.getByText(/Mesuré à l’aérodrome de/).closest('p')).toHaveTextContent(
      /\u22122,4\s*°C/,
    );
  });
});

describe('AerodromeLine, un bulletin qui vieillit', () => {
  it('previent qu un bulletin ancien ne dit pas le temps de la derniere heure', () => {
    renderLine(observe({ observedAtMs: NOW.getTime() - 120 * MINUTE_MS }));
    expect(screen.getByText(/il y a 2 h/)).toBeInTheDocument();
    expect(screen.getByText(/Bulletin ancien/)).toBeInTheDocument();
  });

  it('ne previent pas pour un bulletin recent', () => {
    renderLine(observe());
    expect(screen.queryByText(/Bulletin ancien/)).not.toBeInTheDocument();
  });

  it('ne montre aucune valeur quand le dernier bulletin est trop ancien, et le dit', () => {
    const { container } = renderLine(
      observe({ observedAtMs: NOW.getTime() - (3 * 60 + 5) * MINUTE_MS }),
    );
    expect(container).toHaveTextContent(
      /Le dernier bulletin de Lyon\/Bron \(LFLY\) date de 3 h 05 : trop ancien pour dire le temps de maintenant\./,
    );
    expect(container).not.toHaveTextContent(/°C/);
    expect(container.querySelector('[data-provenance]')).toBeNull();
  });
});

describe('AerodromeLine, le bulletin en detail', () => {
  it('replie le detail, puis donne chaque valeur avec son unite et sa provenance', async () => {
    const user = userEvent.setup();
    renderLine(
      observe({
        windGust: 29 * KMH_PER_KNOT,
        weather: '-RA BR',
        visibility: 4300,
        sky: 'BKN',
      }),
    );
    const summary = screen.getByText('Voir le bulletin');
    expect(summary.closest('details')).not.toHaveAttribute('open');
    await user.click(summary);
    const details = summary.closest('details') as HTMLElement;
    expect(details).toHaveAttribute('open');

    const list = within(details).getByText('Température', { selector: 'dt' }).closest('dl');
    expect(list).toHaveAttribute('data-provenance', 'observed');
    const read = (label: string) =>
      within(details).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(read('Température')).toMatch(/9\s*°C/);
    expect(read('Point de rosée')).toMatch(/6\s*°C/);
    expect(read('Vent')).toMatch(/28\s*km\/h/);
    expect(read('Rafales')).toMatch(/54\s*km\/h/);
    expect(read('Pression (QNH)')).toMatch(/1\s*015\s*hPa/);
    expect(read('Visibilité')).toBe('4,3 km');
    expect(read('Temps présent')).toBe('pluie faible, brume');
    expect(read('Ciel')).toBe('ciel très nuageux');
    expect(within(details).getByText(/^METAR LFLY 131140Z/)).toBeInTheDocument();
  });

  it('met un tiret pour une valeur absente, jamais un zero, et dit qu aucun phenomene n est rapporte', async () => {
    const user = userEvent.setup();
    renderLine(
      observe({
        dewPoint: null,
        pressure: null,
        visibility: null,
        sky: null,
        weather: null,
        windGust: null,
      }),
    );
    await user.click(screen.getByText('Voir le bulletin'));
    const details = screen.getByText('Voir le bulletin').closest('details') as HTMLElement;
    const read = (label: string) =>
      within(details).getByText(label, { selector: 'dt' }).nextElementSibling?.textContent;
    expect(read('Point de rosée')).toBe(MISSING);
    expect(read('Pression (QNH)')).toBe(MISSING);
    expect(read('Visibilité')).toBe(MISSING);
    expect(read('Ciel')).toBe(MISSING);
    expect(read('Rafales')).toBe(MISSING);
    expect(read('Temps présent')).toBe('aucun phénomène rapporté');
  });

  it('se passe du bulletin brut quand il manque', async () => {
    const user = userEvent.setup();
    renderLine(observe({ bulletin: null }));
    await user.click(screen.getByText('Voir le bulletin'));
    expect(screen.queryByText(/^METAR LFLY/)).not.toBeInTheDocument();
  });

  it('n ecrit ni tiret long ni espace insecable fine dans ses phrases', () => {
    const { container } = renderLine(observe({ windGust: 40 * KMH_PER_KNOT, weather: '-RA' }));
    for (const code of [0x2013, 0x2014]) {
      expect(container.textContent).not.toContain(String.fromCharCode(code));
    }
  });
});

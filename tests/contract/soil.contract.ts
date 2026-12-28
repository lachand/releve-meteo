import { describe, it } from 'vitest';
import { buildSoilUrl, mapSoil } from '../../src/data/clients/soil';
import { request } from '../../src/data/clients/http';
import { snowOutlook, soilProfile, waterBalance } from '../../src/domain/soil';
import { LYON, check, expectOk, hasValue } from './support';

/** Le type de l'argument d'un mapper dont l'interface brute n'est pas exportee. */
type RawOf<F extends (raw: never) => unknown> = Parameters<F>[0];

/** Les unites que le code suppose : une autre unite fausserait chaque valeur sans la moindre erreur. */
const EXPECTED_UNITS: Readonly<Record<string, string>> = {
  soil_temperature_6cm: '°C',
  soil_moisture_3_to_9cm: 'm³/m³',
  snow_depth: 'm',
  et0_fao_evapotranspiration: 'mm',
  precipitation: 'mm',
};

/*
 * Sol, neige et evapotranspiration d'ICON (DWD) par Open-Meteo (K3). La forme de la reponse n'a pas pu
 * etre lue avant d'ecrire le code (quota quotidien du service epuise le 28 decembre 2026, depuis la
 * machine de developpement comme depuis GitHub) : ce controle verifie donc, sur la vraie reponse, ce que
 * l'ecran suppose (series presentes et remplies, sept jours, unites, ordres de grandeur). Quand une
 * capture sera enregistree dans tests/fixtures/live/soil-lyon.json (BACKLOG.md, « Ecarts constates »),
 * y ajouter `expectSameShape('sol', raw, 'soil-lyon.json')`, comme pour la mer.
 */
describe('Open-Meteo : sol, neige et évapotranspiration (ICON, api.open-meteo.com)', () => {
  it('donne le sol, la neige, l’ET0 et la pluie sur sept jours, avec les unités attendues', async () => {
    const raw = expectOk(
      'sol',
      await request<unknown>(buildSoilUrl(LYON.latitude, LYON.longitude), { timeoutMs: 25000 }),
    );
    const soil = expectOk('sol (lecture)', mapSoil(raw as RawOf<typeof mapSoil>));
    // Sept jours d'heures : en dessous de six, le bilan sur 7 jours ne pourrait jamais etre donne.
    check('sol', soil.timeline.length >= 6 * 24, `${soil.timeline.length} heures seulement`);
    for (const depth of soil.temperature) {
      check('sol', hasValue(depth.values), `température à ${depth.depthCm} cm vide`);
    }
    for (const layer of soil.moisture) {
      check('sol', hasValue(layer.values), `humidité de ${layer.fromCm} à ${layer.toCm} cm vide`);
    }
    check('sol', hasValue(soil.snowDepth), 'hauteur de neige vide');
    check('sol', hasValue(soil.et0), 'ET0 vide');
    check('sol', hasValue(soil.precipitation), 'pluie vide');
    // Les series ont une valeur par heure de l'axe du temps : un decalage decalerait chaque ligne du bilan.
    check(
      'sol',
      soil.et0.length === soil.timeline.length &&
        soil.precipitation.length === soil.timeline.length &&
        soil.snowDepth.length === soil.timeline.length,
      'séries et axe du temps de longueurs différentes',
    );
    const units = (raw as { readonly hourly_units?: Readonly<Record<string, string>> })
      .hourly_units;
    for (const [name, expected] of Object.entries(EXPECTED_UNITS)) {
      const read = units?.[name] ?? units?.[`${name}_icon_seamless`];
      check('sol', read === expected, `unité de ${name} : ${String(read)} (attendu ${expected})`);
    }
    // Un sol entre -40 et 60 degres, une humidite entre 0 et 1 (m3/m3), une neige de moins de 10 m :
    // un autre ordre de grandeur serait une autre variable ou une autre unite.
    const numbers = (values: readonly (number | null)[]): number[] =>
      values.filter((value): value is number => value !== null);
    check(
      'sol',
      soil.temperature.every((depth) =>
        numbers(depth.values).every((value) => value > -40 && value < 60),
      ),
      'température du sol hors de l’échelle',
    );
    check(
      'sol',
      soil.moisture.every((layer) =>
        numbers(layer.values).every((value) => value >= 0 && value <= 1),
      ),
      'humidité du sol hors de [0 ; 1]',
    );
    check(
      'sol',
      numbers(soil.snowDepth).every((value) => value >= 0 && value < 10),
      'hauteur de neige hors de l’échelle (le code lit des mètres)',
    );
  });

  it('se lit en un sol, une neige et un bilan à Lyon, aujourd’hui', async () => {
    const raw = expectOk(
      'sol (Lyon)',
      await request<unknown>(buildSoilUrl(LYON.latitude, LYON.longitude), { timeoutMs: 25000 }),
    );
    const series = expectOk('sol (Lyon, lecture)', mapSoil(raw as RawOf<typeof mapSoil>));
    const now = new Date();
    const profile = soilProfile({ series, now });
    check('sol', profile.hasTemperature && profile.hasMoisture, 'sol absent à Lyon');
    const snow = snowOutlook({ series, now });
    check('sol', snow.peak !== null, 'aucune hauteur de neige lue à Lyon');
    const balance = waterBalance({ series, now });
    // Sept jours civils a partir d'aujourd'hui : le jour courant est complet (il commence a minuit).
    check('sol', balance.days.length === 7, `${balance.days.length} jours dans le bilan`);
    check(
      'sol',
      balance.days.some((day) => day.balance !== null),
      'aucun jour complet dans le bilan à Lyon',
    );
  });
});

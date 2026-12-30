import { describe, it } from 'vitest';
import { buildAirQualityUrl, mapAirQuality } from '../../src/data/clients/airQuality';
import { buildClimateUrl, mapClimate } from '../../src/data/clients/climate';
import { buildEnsembleUrl, mapEnsembleResponse } from '../../src/data/clients/ensemble';
import { buildForecastGridUrl, mapForecastGrid } from '../../src/data/clients/forecastGrid';
import { buildGeocodingUrl, fetchPlaces } from '../../src/data/clients/geocoding';
import { request } from '../../src/data/clients/http';
import { buildMarineUrl, mapMarine } from '../../src/data/clients/marine';
import { buildRainReanalysisUrl, mapRainReanalysis } from '../../src/data/clients/rainReanalysis';
import { gridPoints } from '../../src/domain/grid';
import { SNOW_DONORS, hasSnowfall } from '../../src/domain/gridLayers';
import { seaLevelOutlook } from '../../src/domain/marine';
import { RAIN_CALIBRATION } from '../../src/domain/rainCalibration';
import { addLocalDays } from '../../src/domain/time';
import {
  DUNKERQUE,
  LYON,
  MARSEILLE,
  check,
  expectOk,
  expectSameShape,
  hasValue,
  note,
} from './support';
import { serviceToday } from './serviceDay';

/** Le type de l'argument d'un mapper dont l'interface brute n'est pas exportee. */
type RawOf<F extends (raw: never) => unknown> = Parameters<F>[0];

describe('Open-Meteo : ensemble ECMWF (ensemble-api.open-meteo.com)', () => {
  it('donne les membres de l’ensemble, avec la forme attendue', async () => {
    const raw = expectOk(
      'ensemble',
      await request<unknown>(buildEnsembleUrl(LYON.latitude, LYON.longitude), { timeoutMs: 25000 }),
    );
    expectSameShape('ensemble', raw, 'ensemble-lyon.json');
    const ensemble = expectOk(
      'ensemble (lecture)',
      mapEnsembleResponse(raw as RawOf<typeof mapEnsembleResponse>),
    );
    // 51 membres (le contrôle et 50 perturbés) : en dessous de 40, les probabilités ne tiennent plus.
    check('ensemble', ensemble.temperature.length >= 40, `${ensemble.temperature.length} membres`);
    check('ensemble', ensemble.precipitation.length >= 40, 'précipitations : trop peu de membres');
    check('ensemble', ensemble.windGust.length >= 40, 'rafales : trop peu de membres');
    check('ensemble', hasValue(ensemble.temperature[0]), 'membre sans valeur');
  });
});

describe('Open-Meteo : normales climatiques (archive-api.open-meteo.com)', () => {
  it('donne les maxima et minima quotidiens de 1991 à 2020', async () => {
    const raw = expectOk(
      'climat',
      await request<unknown>(
        buildClimateUrl({
          latitude: LYON.latitude,
          longitude: LYON.longitude,
          elevation: LYON.elevation,
        }),
        { timeoutMs: 40000 },
      ),
    );
    const climate = expectOk('climat (lecture)', mapClimate(raw as RawOf<typeof mapClimate>));
    // Trente ans de jours : un fichier qui en compte beaucoup moins ne dit plus une normale.
    check('climat', climate.dates.length >= 10_000, `${climate.dates.length} jours seulement`);
    check('climat', hasValue(climate.tempMax) && hasValue(climate.tempMin), 'températures vides');
  });
});

describe('Open-Meteo : pluie de la réanalyse ERA5 (bilan des probabilités annoncées)', () => {
  it('donne la pluie horaire d’ERA5, publiée avec environ cinq jours de retard', async () => {
    // Le jour du service (UTC), pas celui de Paris : apres minuit a Paris, `end_date` serait demain pour lui
    // et la requete serait refusee (HTTP 400, vu sur la CI a 23 h 01 UTC le 28 decembre).
    const today = serviceToday(Date.now());
    const raw = expectOk(
      'pluie ERA5',
      await request<unknown>(
        buildRainReanalysisUrl({
          latitude: LYON.latitude,
          longitude: LYON.longitude,
          // Quinze jours jusqu'à aujourd'hui : ce que l'application demande pour des jours en attente.
          window: { startDate: addLocalDays(`${today}T12:00`, -14).slice(0, 10), endDate: today },
        }),
        { timeoutMs: 40000 },
      ),
    );
    expectSameShape('pluie ERA5', raw, 'archive-rain-lyon.json');
    const hourly = expectOk(
      'pluie ERA5 (lecture)',
      mapRainReanalysis(raw as RawOf<typeof mapRainReanalysis>),
    );
    const hoursOf = (date: string): number =>
      [...hourly.keys()].filter((time) => time.startsWith(date)).length;
    // Le premier jour sûr : un jour assez ancien est publié en entier, sans heure manquante. On le prend
    // UN JOUR plus loin que la règle de l'application (six jours) : le service publie ses jours d'un bloc,
    // une fois par jour, a une heure que l'on ne maitrise pas (le 29 decembre a 0 h 45 UTC, la derniere
    // heure lue etait encore le 23 a minuit, comme la veille a 16 h). Juste apres minuit UTC, le jour d'il y
    // a six jours n'est donc pas encore la ; l'application l'attend de toute facon (un jour incomplet reste
    // « en attente », voir `reanalysisMinHours`). Au-dela de sept jours, le retard a vraiment change.
    const safeDays = RAIN_CALIBRATION.reanalysisDelayDays + 1;
    const settledDay = addLocalDays(`${today}T12:00`, -safeDays);
    check(
      'pluie ERA5',
      hoursOf(settledDay.slice(0, 10)) >= RAIN_CALIBRATION.reanalysisMinHours,
      `le ${settledDay.slice(0, 10)} n'a que ${hoursOf(settledDay.slice(0, 10))} heures : le retard d'ERA5 dépasse ${safeDays} jours`,
    );
    // Sans `models=era5` le service remplit tout jusqu'à aujourd'hui avec un autre produit : si des
    // heures d'aujourd'hui reviennent, ce n'est plus la réanalyse que le bilan étiquette « ERA5 ».
    check(
      'pluie ERA5',
      hoursOf(today) === 0,
      `${hoursOf(today)} heure(s) d'aujourd'hui : ce n'est plus la réanalyse ERA5`,
    );
  });
});

describe('Open-Meteo : qualité de l’air et pollens (air-quality-api.open-meteo.com)', () => {
  it('donne les indices et les pollens, avec la forme attendue', async () => {
    const raw = expectOk(
      'qualité de l’air',
      await request<unknown>(buildAirQualityUrl(LYON.latitude, LYON.longitude)),
    );
    expectSameShape('qualité de l’air', raw, 'air-quality-lyon.json');
    const air = expectOk(
      'qualité de l’air (lecture)',
      mapAirQuality(raw as RawOf<typeof mapAirQuality>),
    );
    // Le mapper laisse une série vide, sans erreur, quand une clé est renommée : on le verifie ici.
    check('qualité de l’air', hasValue(air.europeanAqi), 'indice européen vide');
    check('qualité de l’air', hasValue(air.pm2_5) && hasValue(air.pm10), 'particules vides');
    check('qualité de l’air', hasValue(air.uvIndex), 'indice UV vide');
  });
});

describe('Open-Meteo : mer et houle (marine-api.open-meteo.com)', () => {
  it('donne les vagues, la houle, le clapot, l’eau et le niveau de la mer d’un point côtier', async () => {
    const raw = expectOk(
      'mer',
      await request<unknown>(buildMarineUrl(MARSEILLE.latitude, MARSEILLE.longitude)),
    );
    // Les onze variables demandees, avec leurs unites : cles et types de la capture du 13 decembre.
    expectSameShape('mer', raw, 'marine-marseille.json');
    const marine = expectOk('mer (lecture)', mapMarine(raw as RawOf<typeof mapMarine>));
    check('mer', marine.timeline.length >= 48, `${marine.timeline.length} heures seulement`);
    check('mer', hasValue(marine.waveHeight), 'hauteur des vagues vide');
    check(
      'mer',
      hasValue(marine.wavePeriod) && hasValue(marine.waveDirection),
      'période ou direction vide',
    );
    check(
      'mer',
      hasValue(marine.swellHeight) &&
        hasValue(marine.swellPeriod) &&
        hasValue(marine.swellDirection),
      'houle vide',
    );
    check(
      'mer',
      hasValue(marine.windWaveHeight) &&
        hasValue(marine.windWavePeriod) &&
        hasValue(marine.windWaveDirection),
      'clapot vide',
    );
    check('mer', hasValue(marine.seaTemperature), 'température de l’eau vide');
    check('mer', hasValue(marine.seaLevel), 'niveau de la mer vide');
    // Le code lit des metres, des secondes et des degres Celsius : une autre unite fausserait tout sans erreur.
    const units = (raw as { readonly hourly_units?: Readonly<Record<string, string>> })
      .hourly_units;
    check(
      'mer',
      units?.wave_height === 'm' &&
        units.wave_period === 's' &&
        units.sea_surface_temperature === '°C' &&
        units.sea_level_height_msl === 'm',
      `unités lues : ${JSON.stringify(units)}`,
    );
    // Une eau de mer entre -2 et 35 degres : un autre ordre de grandeur serait une autre variable.
    const water = marine.seaTemperature.filter((value): value is number => value !== null);
    check(
      'mer',
      water.every((value) => value > -2 && value < 35),
      `température de l’eau hors de l’échelle : ${water.slice(0, 3).join(', ')}`,
    );
  });

  it('donne à Dunkerque un niveau de la mer qui varie assez pour dire une marée', async () => {
    const raw = expectOk(
      'mer (Dunkerque)',
      await request<unknown>(buildMarineUrl(DUNKERQUE.latitude, DUNKERQUE.longitude)),
    );
    const marine = expectOk('mer (Dunkerque, lecture)', mapMarine(raw as RawOf<typeof mapMarine>));
    // Maintenant, le premier instant de la serie : la fenetre de 48 h tombe sur les valeurs du jour.
    const outlook = seaLevelOutlook({ series: marine, now: new Date() });
    check('mer', outlook !== null, 'aucun niveau de la mer à Dunkerque');
    check(
      'mer',
      outlook !== null && outlook.significant,
      `écart du niveau de la mer à Dunkerque : ${String(outlook?.range)} m seulement`,
    );
    check(
      'mer',
      outlook !== null && outlook.extremes.length >= 2,
      'moins de deux pleines ou basses mers sur 48 h à Dunkerque',
    );
  });
});

describe('Open-Meteo : géocodage (geocoding-api.open-meteo.com)', () => {
  it('trouve Lyon, avec la forme attendue', async () => {
    const raw = expectOk('géocodage', await request<unknown>(buildGeocodingUrl({ query: 'Lyon' })));
    expectSameShape('géocodage', raw, 'geocoding-lyon.json');
    const places = expectOk('géocodage (lecture)', await fetchPlaces({ query: 'Lyon' }));
    const lyon = places.find((place) => Math.abs(place.latitude - LYON.latitude) < 0.2);
    check('géocodage', lyon !== undefined, 'aucun résultat près de Lyon');
    check('géocodage', lyon?.admin === 'Rhône', `département lu : ${String(lyon?.admin)}`);
  });
});

/** Les unites annoncees par la reponse pour le premier point d'une grille (liste d'objets, un par point). */
function firstPointUnits(raw: unknown): Readonly<Record<string, unknown>> {
  const first: unknown = Array.isArray(raw) ? (raw as unknown[])[0] : raw;
  if (typeof first !== 'object' || first === null) {
    return {};
  }
  const units = (first as { hourly_units?: unknown }).hourly_units;
  return typeof units === 'object' && units !== null ? (units as Record<string, unknown>) : {};
}

describe('Open-Meteo : grille de la carte (plusieurs points en une requête)', () => {
  it('donne un objet par point, alignés sur la même chronologie', async () => {
    // Trois points sur trois : la carte en demande 81, qui comptent chacun dans le quota gratuit.
    const points = gridPoints(LYON, 3, 12.5);
    const raw = expectOk(
      'grille',
      await request<unknown>(buildForecastGridUrl({ points, model: 'arome', hours: 6 }), {
        timeoutMs: 25000,
      }),
    );
    // La capture a les huit variables de la requete (AROME HD y donne `snowfall` et `weather_code` a null).
    expectSameShape('grille', raw, 'grid-lyon-arome-8-variables.json');
    const grid = expectOk(
      'grille (lecture)',
      mapForecastGrid({ raw, points, model: 'arome', stepKm: 12.5 }),
    );
    check('grille', grid.points.length === 9, `${grid.points.length} points`);
    check('grille', grid.times.length >= 6, `${grid.times.length} heures`);
    check(
      'grille',
      grid.temperature.some((hour) => hasValue(hour)),
      'aucune température lue',
    );
  });

  it('annonce les rafales en km/h et la neige tombée en cm, quand le modèle les fournit', async () => {
    // Les deux variables ajoutees par la carte du vent, des rafales et de la neige (K5). La carte lit
    // des km/h et des cm : une autre unite annoncee (m/s, mm) fausserait chaque case sans qu'aucun
    // test ne le voie. Un modele qui n'en fournit pas une (cle absente) n'est pas un contrat rompu : la
    // carte dit alors la case vide, jamais zero.
    const points = gridPoints(LYON, 3, 12.5);
    const raw = expectOk(
      'grille',
      await request<unknown>(buildForecastGridUrl({ points, model: 'arome', hours: 6 }), {
        timeoutMs: 25000,
      }),
    );
    const units = firstPointUnits(raw);
    check(
      'grille',
      units.wind_gusts_10m === undefined || units.wind_gusts_10m === 'km/h',
      `unité des rafales annoncée : ${String(units.wind_gusts_10m)}`,
    );
    check(
      'grille',
      units.snowfall === undefined || units.snowfall === 'cm',
      `unité de la neige tombée annoncée : ${String(units.snowfall)}`,
    );
  });

  it('donne la neige à AROME France, le voisin dont la carte la lit quand AROME ne la fournit pas (K5b)', async () => {
    // AROME HD renvoie `snowfall` entierement a null (reponse du 29 decembre 2026). La carte lit alors la neige
    // chez le voisin de `SNOW_DONORS` (AROME France). S'il cessait de la donner, la couche Neige serait vide par
    // defaut en France sans qu'aucun essai ne le voie : c'est ce que ce controle garde.
    const points = gridPoints(LYON, 3, 12.5);
    for (const [model, donorModel] of Object.entries(SNOW_DONORS) as ['arome', 'arome_france'][]) {
      const read = async (id: 'arome' | 'arome_france') =>
        expectOk(
          `grille ${id}`,
          mapForecastGrid({
            raw: expectOk(
              `grille ${id}`,
              await request<unknown>(buildForecastGridUrl({ points, model: id, hours: 12 }), {
                timeoutMs: 25000,
              }),
            ),
            points,
            model: id,
            stepKm: 12.5,
          }),
        );
      const lender = await read(donorModel);
      check(
        `grille ${donorModel}`,
        hasSnowfall(lender),
        `${donorModel} ne donne plus la neige : la couche Neige de la carte resterait vide avec ${model}`,
      );
      // Si le modele de la carte se met a la donner lui-meme, l'emprunt devient inutile : la carte le voit
      // d'elle-meme (`hasSnowfall`), rien ne casse ; on le dit pour retirer `SNOW_DONORS`.
      if (hasSnowfall(await read(model))) {
        note(
          `${model} donne maintenant la neige : l'emprunt a ${donorModel} (SNOW_DONORS) peut etre retire.`,
        );
      }
    }
  });
});

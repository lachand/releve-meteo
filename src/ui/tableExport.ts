import type { BlendedDay } from '../domain/dailyBlend';
import { ENSEMBLE_GUST_KMH } from '../domain/ensemble';
import type { EnsembleDay } from '../domain/ensemble';
import { MODEL_ORDER, MODEL_SPECS } from '../domain/models';
import type { ModelProducer } from '../domain/models';
import { localIsoFromUtc } from '../domain/time';
import type { Measure, ModelId, Place, Preferences } from '../domain/types';
import { placeSlug } from './fileName';
import type { HourlyColumn } from './hourlyColumns';
import { MODEL_LABELS } from './modelLabels';
import { weatherCodeLabel } from './weatherCodePresentation';
import { convertWindSpeed, windUnitLabel } from './windUnit';

/*
 * Export en tableau (CSV) de ce que l'ecran montre : le releve horaire et la liste des jours.
 *
 * Le fichier dit, avant les donnees, d'ou elles viennent (Open-Meteo et les producteurs des modeles,
 * avec leurs licences) ; chaque colonne de valeur a SA colonne de provenance (`provenance_*`), et le
 * modele retenu a chaque ligne est nomme (AGENTS.md, regles 6 et 7). Une valeur absente est une
 * cellule vide, jamais 0 (regle 3).
 *
 * Format : RFC 4180 (virgule, CRLF, guillemets doubles), decimale au point, UTF-8 AVEC BOM (sans lui,
 * Excel lit les accents de travers). Les lignes d'en-tete commencent par « # » et ne contiennent ni
 * virgule ni guillemet : un tableur les met chacune dans une seule cellule, pandas les saute avec
 * `comment='#'`. Module pur : le temps est un parametre.
 */

export interface ExportContext {
  readonly place: Place;
  /** Instant ou la prevision a ete lue chez la source (ms epoch). */
  readonly forecastAt: number;
  /** Instant ou le fichier est fabrique (ms epoch). */
  readonly exportedAt: number;
  readonly windUnit: Preferences['units']['wind'];
}

export interface TableFile {
  readonly name: string;
  /** Le texte du fichier, BOM compris. */
  readonly content: string;
}

const BOM = '\uFEFF';
const EOL = '\r\n';

const OPEN_METEO = 'Open-Meteo.com (https://open-meteo.com/)';
const CC_BY = 'CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)';

/** Licence de chaque producteur de modele, telle que la page « Sources et licences » la dit. */
const LICENCES: Readonly<Record<ModelProducer, string>> = {
  'Météo-France': 'Licence Ouverte Etalab 2.0',
  DWD: 'CC BY 4.0',
  ECMWF: "CC BY 4.0 (contient des données de l'ECMWF)",
  NOAA: 'domaine public',
};
const PRODUCER_ORDER: readonly ModelProducer[] = ['Météo-France', 'DWD', 'ECMWF', 'NOAA'];

/** Une cellule CSV : entouree de guillemets (doubles dedans) quand elle contient `,` `"` ou un saut de ligne. */
export function csvCell(text: string): string {
  return /[",\r\n]/u.test(text) ? `"${text.replace(/"/gu, '""')}"` : text;
}

function csvLine(cells: readonly string[]): string {
  return cells.map(csvCell).join(',');
}

/**
 * Une ligne de commentaire : une seule cellule pour un tableur, donc ni virgule ni guillemet ni
 * saut de ligne, meme quand le nom du lieu (saisi par l'utilisateur) en contient.
 */
function commentLine(text: string): string {
  const safe = text
    .replace(/\p{Cc}+/gu, ' ')
    .replace(/,/gu, ';')
    .replace(/"/gu, "'")
    .trim();
  return `# ${safe}`;
}

/** Un nombre arrondi a `decimals` decimales, au point ; une valeur absente donne une cellule vide. */
function rounded(value: number | null, decimals: 0 | 1): string {
  if (value === null) {
    return '';
  }
  const factor = decimals === 0 ? 1 : 10;
  // « + 0 » : un resultat -0 s'ecrit 0.
  return String(Math.round(value * factor) / factor + 0);
}

/** Une direction en degres, ramenee dans [0, 360[ : 359,6 est le nord, pas « 360 ». */
function degrees(value: number | null): string {
  return value === null ? '' : String((((Math.round(value) % 360) + 360) % 360) + 0);
}

/** Une proportion [0, 1] en pour cent entier. */
function percentOf(proportion: number | null | undefined): string {
  return proportion === null || proportion === undefined ? '' : rounded(proportion * 100, 0);
}

/** La provenance d'une valeur, et rien pour une valeur absente : pas de provenance sans valeur. */
function provenanceOf(measure: Measure): string {
  return measure.value === null ? '' : measure.provenance;
}

interface Field<Row> {
  readonly name: string;
  readonly cell: (row: Row) => string;
}

/** Une colonne dont le modele retenu peut ne pas fournir la valeur : qui l'a fournie, alors ? */
interface Donor<Row> {
  readonly column: string;
  readonly model: (row: Row) => ModelId | undefined;
}

/** `temps=ICON-EU;rafales_kmh=ECMWF IFS` : les valeurs de la ligne qu'un autre modele a fournies. */
function donorsCell<Row>(row: Row, donors: readonly Donor<Row>[]): string {
  return donors
    .flatMap((donor) => {
      const model = donor.model(row);
      return model === undefined ? [] : [`${donor.column}=${MODEL_LABELS[model]}`];
    })
    .join(';');
}

function tableLines<Row>(rows: readonly Row[], fields: readonly Field<Row>[]): string[] {
  return [
    csvLine(fields.map((field) => field.name)),
    ...rows.map((row) => csvLine(fields.map((field) => field.cell(row)))),
  ];
}

function assemble(comments: readonly string[], table: readonly string[]): string {
  return `${BOM}${[...comments.map(commentLine), ...table].join(EOL)}${EOL}`;
}

function parisStamp(ms: number): { readonly date: string; readonly time: string } {
  const iso = localIsoFromUtc(ms);
  return { date: iso.slice(0, 10), time: iso.slice(11, 16) };
}

function placeName(place: Place): string {
  return place.alias ?? place.name;
}

function placeLines(context: ExportContext): string[] {
  const { place } = context;
  const forecast = parisStamp(context.forecastAt);
  const exported = parisStamp(context.exportedAt);
  return [
    `Lieu : ${placeName(place)} (${Math.round(place.elevation)} m ; latitude ${place.latitude.toFixed(3)} ; longitude ${place.longitude.toFixed(3)})`,
    `Prévision lue le ${forecast.date} à ${forecast.time} ; fichier créé le ${exported.date} à ${exported.time} (heure de Paris)`,
    `Données météo : ${OPEN_METEO} sous licence ${CC_BY}`,
  ];
}

/** Les modeles dont une valeur du fichier vient, avec leur producteur, puis les licences de ces producteurs. */
function modelLines(models: ReadonlySet<ModelId>, withEnsemble: boolean): string[] {
  const present = MODEL_ORDER.filter((model) => models.has(model));
  if (present.length === 0 && !withEnsemble) {
    return [];
  }
  const names = present.map((model) => `${MODEL_LABELS[model]} (${MODEL_SPECS[model].producer})`);
  const producers = new Set<ModelProducer>(present.map((model) => MODEL_SPECS[model].producer));
  if (withEnsemble) {
    names.push('ensemble ECMWF (ECMWF)');
    producers.add('ECMWF');
  }
  const licences = PRODUCER_ORDER.filter((producer) => producers.has(producer)).map(
    (producer) => `${producer} ${LICENCES[producer]}`,
  );
  return [
    `Modèles présents : ${names.join(' ; ')}`,
    `Licences des modèles : ${licences.join(' ; ')}`,
  ];
}

const PROVENANCE_LINE =
  "Provenance : chaque valeur a sa colonne provenance_* (forecast = prévision ; estimated = estimation ; observed = observation) ; aucune valeur n'est lissée entre deux modèles : modele est le modèle retenu pour la ligne et complete_par nomme le modèle qui a fourni une valeur que celui-ci n'a pas";

const FORMAT_LINE =
  'Format : séparateur virgule ; décimale point ; UTF-8 ; les lignes qui commencent par # sont des commentaires';

function unitsLine(unit: Preferences['units']['wind'], wind: string): string {
  return `Unités : température en °C ; pluie en mm d'eau (la neige y est comptée en équivalent eau) ; ${wind} en ${windUnitLabel(unit)} ; direction du vent en degrés (d'où il vient ; 0 nord ; 90 est). Cellule vide : valeur absente (jamais 0)`;
}

function windSuffix(unit: Preferences['units']['wind']): string {
  return unit === 'kt' ? 'kt' : 'kmh';
}

/** Le jour de Paris du fichier : celui que l'utilisateur lit sur son telephone. */
function fileDay(context: ExportContext): string {
  return parisStamp(context.exportedAt).date;
}

// ---------------------------------------------------------------------------------------------
// Releve horaire

function hourlyFields(unit: Preferences['units']['wind']): readonly Field<HourlyColumn>[] {
  const wind = (measure: Measure): string => rounded(convertWindSpeed(measure.value, unit), 1);
  const suffix = windSuffix(unit);
  const donors = hourlyDonors(unit);
  return [
    { name: 'heure', cell: (c) => c.time },
    { name: 'temps', cell: (c) => weatherCodeLabel(c.point.weatherCode) ?? '' },
    { name: 'code_wmo', cell: (c) => rounded(c.point.weatherCode, 0) },
    { name: 'temperature_c', cell: (c) => rounded(c.point.temperature.value, 1) },
    { name: 'pluie_mm', cell: (c) => rounded(c.point.precipitation.value, 1) },
    {
      name: 'probabilite_pluie_pct',
      cell: (c) => rounded(c.point.precipitationProbability.value, 0),
    },
    { name: `vent_${suffix}`, cell: (c) => wind(c.point.windSpeed) },
    { name: `rafales_${suffix}`, cell: (c) => wind(c.point.windGust) },
    { name: 'vent_direction_deg', cell: (c) => degrees(c.point.windDirection.value) },
    { name: 'modele', cell: (c) => MODEL_LABELS[c.point.model] },
    { name: 'complete_par', cell: (c) => donorsCell(c, donors) },
    { name: 'provenance_temperature', cell: (c) => provenanceOf(c.point.temperature) },
    { name: 'provenance_pluie', cell: (c) => provenanceOf(c.point.precipitation) },
    {
      name: 'provenance_probabilite_pluie',
      cell: (c) => provenanceOf(c.point.precipitationProbability),
    },
    { name: 'provenance_vent', cell: (c) => provenanceOf(c.point.windSpeed) },
    { name: 'provenance_rafales', cell: (c) => provenanceOf(c.point.windGust) },
    { name: 'provenance_vent_direction', cell: (c) => provenanceOf(c.point.windDirection) },
  ];
}

function hourlyDonors(unit: Preferences['units']['wind']): readonly Donor<HourlyColumn>[] {
  const suffix = windSuffix(unit);
  return [
    { column: 'temps', model: (c) => c.point.filledFrom.weatherCode },
    { column: 'pluie_mm', model: (c) => c.point.filledFrom.precipitation },
    { column: 'probabilite_pluie_pct', model: (c) => c.point.filledFrom.precipitationProbability },
    { column: `vent_${suffix}`, model: (c) => c.point.filledFrom.windSpeed },
    { column: `rafales_${suffix}`, model: (c) => c.point.filledFrom.windGust },
    { column: 'vent_direction_deg', model: (c) => c.point.filledFrom.windDirection },
  ];
}

/**
 * Le releve horaire que montre l'ecran, un fichier : les memes colonnes (`hourlyColumns`), avec pour
 * chaque valeur sa provenance, et le modele retenu a chaque heure.
 */
export function hourlyTable(
  columns: readonly HourlyColumn[],
  context: ExportContext,
  step: number,
): TableFile {
  const donors = hourlyDonors(context.windUnit);
  const models = new Set<ModelId>();
  for (const column of columns) {
    models.add(column.point.model);
    for (const donor of donors) {
      const model = donor.model(column);
      if (model !== undefined) {
        models.add(model);
      }
    }
  }
  const comments = [
    step === 1
      ? 'Relevé : prévision heure par heure'
      : `Relevé : prévision toutes les ${step} heures`,
    ...placeLines(context),
    ...modelLines(models, false),
    PROVENANCE_LINE,
    ...(step === 1 ? [] : [`Pluie : celle de l'heure indiquée (pas un cumul sur ${step} heures)`]),
    unitsLine(context.windUnit, 'vent et rafales'),
    FORMAT_LINE,
  ];
  const kind = step === 1 ? 'horaire' : `${step}-heures`;
  return {
    name: `releve-${kind}-${placeSlug(placeName(context.place))}-${fileDay(context)}.csv`,
    content: assemble(comments, tableLines(columns, hourlyFields(context.windUnit))),
  };
}

// ---------------------------------------------------------------------------------------------
// Liste des jours

interface DayRow {
  readonly day: BlendedDay;
  readonly ensemble: EnsembleDay | undefined;
}

/** Vrai quand l'ensemble donne au moins une probabilite ce jour-la. */
function hasEnsembleValue(ensemble: EnsembleDay | undefined): boolean {
  return (
    ensemble !== undefined &&
    (ensemble.rainProbability !== null ||
      ensemble.frostProbability !== null ||
      ensemble.gustProbability !== null)
  );
}

function dailyDonors(unit: Preferences['units']['wind']): readonly Donor<DayRow>[] {
  return [
    { column: 'temps', model: (r) => r.day.filledFrom.weatherCode },
    { column: 'heures_de_pluie', model: (r) => r.day.filledFrom.precipitationHours },
    { column: `rafale_max_${windSuffix(unit)}`, model: (r) => r.day.filledFrom.windGustMax },
    {
      column: 'vent_direction_dominante_deg',
      model: (r) => r.day.filledFrom.windDirectionDominant,
    },
  ];
}

function dailyFields(unit: Preferences['units']['wind']): readonly Field<DayRow>[] {
  const donors = dailyDonors(unit);
  return [
    { name: 'date', cell: (r) => r.day.date },
    { name: 'temps', cell: (r) => weatherCodeLabel(r.day.weatherCode) ?? '' },
    { name: 'code_wmo', cell: (r) => rounded(r.day.weatherCode, 0) },
    { name: 'temperature_min_c', cell: (r) => rounded(r.day.tempMin.value, 1) },
    { name: 'temperature_max_c', cell: (r) => rounded(r.day.tempMax.value, 1) },
    { name: 'pluie_mm', cell: (r) => rounded(r.day.precipitationSum.value, 1) },
    { name: 'heures_de_pluie', cell: (r) => rounded(r.day.precipitationHours.value, 0) },
    {
      name: `rafale_max_${windSuffix(unit)}`,
      cell: (r) => rounded(convertWindSpeed(r.day.windGustMax.value, unit), 1),
    },
    {
      name: 'vent_direction_dominante_deg',
      cell: (r) => degrees(r.day.windDirectionDominant.value),
    },
    { name: 'modele', cell: (r) => MODEL_LABELS[r.day.model] },
    { name: 'proba_pluie_ensemble_pct', cell: (r) => percentOf(r.ensemble?.rainProbability) },
    { name: 'proba_gel_ensemble_pct', cell: (r) => percentOf(r.ensemble?.frostProbability) },
    {
      name: 'proba_rafales_fortes_ensemble_pct',
      cell: (r) => percentOf(r.ensemble?.gustProbability),
    },
    {
      name: 'membres_ensemble',
      cell: (r) => (r.ensemble === undefined ? '' : String(r.ensemble.memberCount)),
    },
    { name: 'complete_par', cell: (r) => donorsCell(r, donors) },
    { name: 'provenance_temperature_min', cell: (r) => provenanceOf(r.day.tempMin) },
    { name: 'provenance_temperature_max', cell: (r) => provenanceOf(r.day.tempMax) },
    { name: 'provenance_pluie', cell: (r) => provenanceOf(r.day.precipitationSum) },
    { name: 'provenance_heures_de_pluie', cell: (r) => provenanceOf(r.day.precipitationHours) },
    { name: 'provenance_rafale_max', cell: (r) => provenanceOf(r.day.windGustMax) },
    {
      name: 'provenance_vent_direction',
      cell: (r) => provenanceOf(r.day.windDirectionDominant),
    },
    {
      name: 'provenance_ensemble',
      cell: (r) => (hasEnsembleValue(r.ensemble) ? 'forecast' : ''),
    },
  ];
}

/**
 * La liste des jours que montre l'ecran, un fichier : le modele retenu chaque jour, les probabilites de
 * l'ensemble ECMWF quand il couvre le jour, et pour chaque valeur sa provenance.
 */
export function dailyTable(
  days: readonly BlendedDay[],
  ensemble: readonly EnsembleDay[] | null,
  context: ExportContext,
): TableFile {
  const byDate = new Map((ensemble ?? []).map((entry) => [entry.date, entry]));
  const rows: DayRow[] = days.map((day) => ({ day, ensemble: byDate.get(day.date) }));
  const donors = dailyDonors(context.windUnit);
  const models = new Set<ModelId>();
  for (const row of rows) {
    models.add(row.day.model);
    for (const donor of donors) {
      const model = donor.model(row);
      if (model !== undefined) {
        models.add(model);
      }
    }
  }
  const withEnsemble = rows.some((row) => hasEnsembleValue(row.ensemble));
  const comments = [
    'Relevé : prévision jour par jour',
    ...placeLines(context),
    ...modelLines(models, withEnsemble),
    PROVENANCE_LINE,
    `Ensemble : proba_pluie = part des membres de l'ensemble ECMWF qui annoncent au moins 1 mm sur la journée ; proba_gel = un minimum à 0 °C ou moins ; proba_rafales_fortes = une rafale de ${ENSEMBLE_GUST_KMH} km/h et plus ; colonnes vides quand l'ensemble ne couvre pas le jour`,
    unitsLine(context.windUnit, 'rafale maximale'),
    FORMAT_LINE,
  ];
  return {
    name: `releve-jours-${placeSlug(placeName(context.place))}-${fileDay(context)}.csv`,
    content: assemble(comments, tableLines(rows, dailyFields(context.windUnit))),
  };
}

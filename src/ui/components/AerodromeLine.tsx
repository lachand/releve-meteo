import type { AerodromeObservation, AerodromeReport } from '../../domain/aerodromes';
import { localIsoFromUtc } from '../../domain/time';
import type { Preferences } from '../../domain/types';
import {
  MISSING,
  compassPoint,
  formatCompact,
  formatDuration,
  formatHour,
  formatInteger,
} from '../format';
import { describeWeather, skyPhrase, visibilityPhrase } from '../metarPresentation';
import { offsetPhrase } from '../stationSentences';
import { convertWindSpeed, windUnitLabel } from '../windUnit';
import styles from './AerodromeLine.module.css';

/*
 * La mesure d'un aerodrome voisin sous « Maintenant » : le dernier bulletin METAR de l'aerodrome le
 * plus proche, lu dans le fichier du relais (data/clients/observations.ts). Elle dit d'ou vient la
 * mesure, de quand elle date et a quelle distance du lieu elle a ete prise. Elle ne parle jamais au nom
 * de Meteo-France : le bulletin est relaye par NOAA et son auteur n'est pas verifie ici.
 */

type WindUnit = Preferences['units']['wind'];

/** Un bulletin plus vieux ne dit plus rien de la derniere heure. */
const OLD_CAVEAT =
  'Bulletin ancien : l’aérodrome n’en a pas publié de plus récent depuis plus d’une heure et demie.';

/** Degres : le signe moins typographique et l'absence de « -0 » sont ceux de `formatCompact`. */
function degrees(value: number): string {
  return formatCompact(value);
}

/** « 28 km/h du O », « calme », « 2 km/h, direction variable » ; null quand le bulletin ne donne pas de vent. */
function windText(report: AerodromeReport, unit: WindUnit): string | null {
  if (report.windSpeed === null) {
    return null;
  }
  if (report.windSpeed === 0) {
    return 'calme';
  }
  const text = `${formatInteger(convertWindSpeed(report.windSpeed, unit))} ${windUnitLabel(unit)}`;
  if (report.windDirection !== null) {
    return `${text} du ${compassPoint(report.windDirection)}`;
  }
  return report.windVariable ? `${text}, direction variable` : text;
}

function gustText(report: AerodromeReport, unit: WindUnit): string | null {
  return report.windGust === null
    ? null
    : `${formatInteger(convertWindSpeed(report.windGust, unit))} ${windUnitLabel(unit)}`;
}

function Reading({ label, children }: { readonly label: string; readonly children: string }) {
  return (
    <div className={styles.reading}>
      <dt>{label}</dt>
      <dd data-donnee>{children}</dd>
    </div>
  );
}

function Bulletin({ report, unit }: { readonly report: AerodromeReport; readonly unit: WindUnit }) {
  const weather = describeWeather(report.weather);
  return (
    <details className={styles.details}>
      <summary className={styles.summary}>Voir le bulletin</summary>
      <dl className={styles.readings} data-provenance="observed">
        <Reading label="Température">
          {report.temperature === null ? MISSING : `${degrees(report.temperature)}\u00a0°C`}
        </Reading>
        <Reading label="Point de rosée">
          {report.dewPoint === null ? MISSING : `${degrees(report.dewPoint)}\u00a0°C`}
        </Reading>
        <Reading label="Vent">{windText(report, unit) ?? MISSING}</Reading>
        <Reading label="Rafales">{gustText(report, unit) ?? MISSING}</Reading>
        <Reading label="Pression (QNH)">
          {report.pressure === null ? MISSING : `${formatInteger(report.pressure)}\u00a0hPa`}
        </Reading>
        <Reading label="Visibilité">
          {report.visibility === null ? MISSING : visibilityPhrase(report.visibility)}
        </Reading>
        <Reading label="Temps présent">
          {weather.length === 0 ? 'aucun phénomène rapporté' : weather.join(', ')}
        </Reading>
        <Reading label="Ciel">{report.sky === null ? MISSING : skyPhrase(report.sky)}</Reading>
      </dl>
      {report.bulletin !== null && (
        <p className={styles.raw}>
          <code>{report.bulletin}</code>
        </p>
      )}
    </details>
  );
}

interface AerodromeLineProps {
  /** null tant que le relais n'est pas lu, ou s'il est injoignable : la ligne se tait. */
  readonly observation: AerodromeObservation | null;
  readonly windUnit: WindUnit;
}

/** Ligne de mesure d'aerodrome sous « Maintenant ». */
export function AerodromeLine({ observation, windUnit }: AerodromeLineProps) {
  if (observation === null || observation.status === 'none') {
    return null;
  }
  const { match } = observation;
  const { report } = match;
  if (observation.status === 'expired') {
    return (
      <p className={styles.lineMuted}>
        {`Le dernier bulletin de ${report.name} (${report.id}) date de ${formatDuration(match.ageMinutes)} : trop ancien pour dire le temps de maintenant.`}
      </p>
    );
  }
  const hour = formatHour(localIsoFromUtc(report.observedAtMs));
  const wind = windText(report, windUnit);
  const gust = gustText(report, windUnit);
  return (
    <div className={styles.line}>
      <p data-provenance="observed">
        <span className={styles.pastille} aria-hidden="true" />
        Mesuré à l’aérodrome de <strong>{report.name}</strong> ({report.id}) à {hour} :{' '}
        {report.temperature === null ? (
          'température absente du bulletin'
        ) : (
          <strong>
            <span data-donnee>{degrees(report.temperature)}</span>
            {'\u00a0°C'}
          </strong>
        )}
        <span className={styles.age}> (il y a {formatDuration(match.ageMinutes)})</span>.
        {wind !== null && ` Vent ${wind}${gust === null ? '' : `, rafales ${gust}`}.`}
      </p>
      <p className={styles.where}>
        {`À ${offsetPhrase(match)}. Bulletin METAR de l’aérodrome, relayé par NOAA.`}
      </p>
      {observation.old && <p className={styles.caveat}>{OLD_CAVEAT}</p>}
      <Bulletin report={report} unit={windUnit} />
    </div>
  );
}

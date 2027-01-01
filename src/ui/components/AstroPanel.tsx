import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { COMPUTED, moonRiseSet, moonState, nextPrincipalPhase, twilight } from '../../domain/astro';
import type { TwilightKind, TwilightTimes } from '../../domain/astro';
import type { AlertPoint } from '../../domain/alerts';
import { nightClouds, nightWindow } from '../../domain/nightSky';
import { addLocalDays, localIsoFromUtc, utcMsFromLocalIso } from '../../domain/time';
import {
  moonRiseText,
  moonSentence,
  moonSetText,
  nightHeadline,
  nightModelText,
  nightRunText,
  phaseDateText,
  twilightNote,
  twilightRows,
} from '../astroPresentation';
import styles from './AstroPanel.module.css';

interface AstroPanelProps {
  readonly latitude: number;
  readonly longitude: number;
  readonly now: Date;
  /** Les points de la cascade : la nebulosite de la nuit en vient (modele retenu, bascules dites). */
  readonly points: readonly (AlertPoint | null)[];
}

const TWILIGHT_KINDS: readonly TwilightKind[] = ['civil', 'nautical', 'astronomical'];

const MOON_TABLE_LABEL = 'La lune aujourd’hui (calculé, heure de Paris)';
const TWILIGHT_TABLE_LABEL = 'Les crépuscules aujourd’hui (calculé, heure de Paris)';

/**
 * Un tableau qui peut defiler de cote (grands caracteres, ecran etroit) : sa zone prend le focus au clavier et
 * dit ce qu'elle contient, comme les autres tableaux larges du releve.
 */
function Scroller({ label, children }: { readonly label: string; readonly children: ReactNode }) {
  return (
    // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
    <div className={styles.scroller} role="region" aria-label={label} tabIndex={0}>
      {children}
    </div>
  );
}

/**
 * La lune, les crepuscules et la nebulosite de la nuit. La lune et les crepuscules sont CALCULES par
 * l'application (etiquette « calcule », `data-provenance="computed"`) ; la nebulosite est PREVUE par le
 * modele nomme (`data-provenance="forecast"`). Aucune phrase ne juge la nuit.
 */
export function AstroPanel({ latitude, longitude, now, points }: AstroPanelProps) {
  const nowMs = now.getTime();
  const sky = useMemo(() => {
    // Le jour de Paris qui contient maintenant : de minuit a minuit (23 h ou 25 h les jours de changement d'heure).
    const today = `${localIsoFromUtc(nowMs).slice(0, 10)}T00:00`;
    const from = utcMsFromLocalIso(today);
    const to = utcMsFromLocalIso(addLocalDays(today, 1));
    const twilights = Object.fromEntries(
      TWILIGHT_KINDS.map((kind) => [kind, twilight(latitude, longitude, kind, from, to)]),
    ) as Record<TwilightKind, TwilightTimes>;
    const window = nightWindow(latitude, longitude, nowMs);
    return {
      state: moonState(nowMs),
      moonDay: moonRiseSet(latitude, longitude, from, to),
      nextFull: nextPrincipalPhase(nowMs, 'full'),
      nextNew: nextPrincipalPhase(nowMs, 'new'),
      twilights,
      window,
      clouds: window === null ? null : nightClouds(points, window),
    };
  }, [latitude, longitude, nowMs, points]);

  const rows = twilightRows(sky.twilights);
  const note = twilightNote(sky.twilights);
  // La phrase de la nuit ne porte une provenance que quand elle dit un chiffre prevu.
  const hasMean = sky.clouds !== null && sky.clouds.meanPercent !== null;

  return (
    <div className={styles.panel}>
      <p className={styles.lead} data-donnee="astro-lune-phase" data-provenance={COMPUTED}>
        {moonSentence(sky.state)}
      </p>

      <Scroller label={MOON_TABLE_LABEL}>
        <table className={styles.table}>
          <caption className={styles.tableTitle}>{MOON_TABLE_LABEL}</caption>
          <tbody>
            <tr>
              <th scope="row">Lever</th>
              <td data-donnee="astro-lune-lever" data-provenance={COMPUTED}>
                {moonRiseText(sky.moonDay.rise)}
              </td>
            </tr>
            <tr>
              <th scope="row">Coucher</th>
              <td data-donnee="astro-lune-coucher" data-provenance={COMPUTED}>
                {moonSetText(sky.moonDay.set)}
              </td>
            </tr>
            <tr>
              <th scope="row">Prochaine pleine lune</th>
              <td data-donnee="astro-pleine-lune" data-provenance={COMPUTED}>
                {phaseDateText(sky.nextFull)}
              </td>
            </tr>
            <tr>
              <th scope="row">Prochaine nouvelle lune</th>
              <td data-donnee="astro-nouvelle-lune" data-provenance={COMPUTED}>
                {phaseDateText(sky.nextNew)}
              </td>
            </tr>
          </tbody>
        </table>
      </Scroller>

      <Scroller label={TWILIGHT_TABLE_LABEL}>
        <table className={styles.table}>
          <caption className={styles.tableTitle}>{TWILIGHT_TABLE_LABEL}</caption>
          <thead>
            <tr>
              <th scope="col">Crépuscule</th>
              <th scope="col">Début, le matin</th>
              <th scope="col">Fin, le soir</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.kind}>
                <th scope="row">
                  {row.label}
                  <span className={styles.sub}>{row.angle}</span>
                </th>
                <td data-donnee={`astro-crepuscule-${row.kind}-matin`} data-provenance={COMPUTED}>
                  {row.dawn}
                </td>
                <td data-donnee={`astro-crepuscule-${row.kind}-soir`} data-provenance={COMPUTED}>
                  {row.dusk}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Scroller>
      {note === null ? null : <p className={styles.note}>{note}</p>}

      <div className={styles.night}>
        <p className={styles.tableTitle} id="astro-nuit-titre">
          Nébulosité prévue de la nuit
        </p>
        <p
          className={styles.headline}
          data-donnee={hasMean ? 'astro-nuit-moyenne' : undefined}
          data-provenance={hasMean ? 'forecast' : undefined}
        >
          {nightHeadline(sky.window, sky.clouds, nowMs)}
        </p>
        {sky.clouds === null ? null : (
          <>
            <ol className={styles.runs} aria-labelledby="astro-nuit-titre">
              {sky.clouds.runs.map((run) => (
                <li
                  key={run.start}
                  data-donnee="astro-nuit-tranche"
                  data-provenance="forecast"
                  data-niveau={run.level ?? 'absent'}
                >
                  {nightRunText(run)}
                </li>
              ))}
            </ol>
            <p className={styles.note}>
              {nightModelText(sky.clouds)} Nébulosité totale à l’heure juste : elle ne distingue pas
              un voile haut d’un plafond bas.
            </p>
          </>
        )}
      </div>

      <p className={styles.note}>
        « Calculé » : la lune et les crépuscules viennent de la date, du lieu et d’une formule
        d’éphéméride publiée, sans modèle météo ni mesure ; l’écart à une bibliothèque astronomique
        complète est d’au plus une minute pour les levers, quelques minutes pour les phases. La nuit
        va du début du crépuscule civil du soir à celui du matin (soleil à plus de 6° sous
        l’horizon). Aucun avis sur la qualité de la nuit : ce sont des heures et des pourcentages.
      </p>
    </div>
  );
}

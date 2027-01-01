import { lazy } from 'react';
import { briefingAt } from '../../domain/briefing';
import { bestDryWindow, dryWindowPhase } from '../../domain/dryWindow';
import { solarOutlook } from '../../domain/solarOutlook';
import { mountainOutlook } from '../../domain/mountainOutlook';
import { anomalyAgainst } from '../../domain/normals';
import { upcomingPhase } from '../../domain/precipitationPhase';
import { lastCoveredIndex, whenWindow } from '../../domain/whenPicks';
import { briefingSentence } from '../briefingPresentation';
import { dryWindowTitle } from '../dryWindowPresentation';
import { useQuickObservations } from '../hooks/useQuickObservations';
import { NORMALS_CAVEAT, normalSentence } from '../normalsPresentation';
import { precipitationHeading } from '../precipitationPresentation';
import { RECORDS_SHEET_TITLE } from '../recordsPresentation';
import { RIVER_CLOSED_NOTE } from '../riverPresentation';
import { STATION_OBS_CLOSED_NOTE } from '../stationObsView';
import { AerodromeLine } from '../components/AerodromeLine';
import { AirQualityPanel } from '../components/AirQualityPanel';
import { AlertBanner, AlertRulesEditor } from '../components/Alerts';
import { ConditionsPanel } from '../components/ConditionsPanel';
import { DailyList } from '../components/DailyList';
import { DryWindowPanel } from '../components/DryWindowPanel';
import { LazyBoundary } from '../components/LazyBoundary';
import { MarinePanel } from '../components/MarinePanel';
import { MountainPanel } from '../components/MountainPanel';
import { shouldShowMountain } from '../mountainPresentation';
import { HourlyStrip } from '../components/HourlyStrip';
import { NowcastPanel } from '../components/NowcastPanel';
import { NowPanel } from '../components/NowPanel';
import { PhenomenaPanel } from '../components/PhenomenaPanel';
import { QuickObservationBar } from '../components/QuickObservationBar';
import { StationLine } from '../components/StationCheck';
import { VigilanceBanner, VigilanceLine } from '../components/Vigilance';
import { WhenPanel } from '../components/WhenPanel';
import { Collapsible } from './Collapsible';
import { Section } from './Section';
import { part } from '../parts';
import styles from './Views.module.css';
import { PHENOMENA_HORIZON_HOURS } from './viewModel';
import type { ForecastViewModel } from './viewModel';

// Le graphique embarque Chart.js : charge a la demande, seulement avec une puissance saisie.
const SolarPanel = lazy(() =>
  import('../components/SolarPanel').then((m) => ({ default: m.SolarPanel })),
);

// Le bulletin d'avalanche ne concerne que les lieux en massif : son code n'est charge que pour eux.
const AvalanchePanel = lazy(() =>
  import('../components/AvalanchePanel').then((m) => ({ default: m.AvalanchePanel })),
);

// Sol, neige et eau : un feuillet replie par defaut, dont le code (domaine, phrases, tableaux) n'est charge
// qu'a part, comme le bulletin d'avalanche.
const SoilPanel = lazy(() =>
  import('../components/SoilPanel').then((m) => ({ default: m.SoilPanel })),
);

// La station de Meteo-France la plus proche (sol et neige mesures) : lue seulement a l'ouverture du feuillet
// « Sol, neige et eau », et son code n'est charge qu'a part.
const StationObsSheet = lazy(() =>
  import('../components/StationObsSheet').then((m) => ({ default: m.StationObsSheet })),
);

// Les creneaux selon les seuils de l'utilisateur : un feuillet replie par defaut, charge a part.
const SlotsPanel = lazy(() =>
  import('../components/SlotsPanel').then((m) => ({ default: m.SlotsPanel })),
);

// La lune, les crepuscules et la nebulosite de la nuit : un feuillet replie par defaut, charge a part (la
// formule d'ephemeride n'est telechargee qu'a l'ouverture de la vue du jour complete, jamais en vue rapide).
const AstroPanel = lazy(() =>
  import('../components/AstroPanel').then((m) => ({ default: m.AstroPanel })),
);

// Les stations de mesure des cours d'eau (Hub'Eau) : un feuillet replie par defaut, qui ne lit ce service
// tiers qu'a son ouverture. Son code (domaine, phrases, graphique) n'est charge qu'a part, a ce moment.
const RiverSheet = lazy(() =>
  import('../components/RiverSheet').then((m) => ({ default: m.RiverSheet })),
);

// Le rang du jour et les extremes de 30 ans : un feuillet replie par defaut, charge a part comme les autres.
const RecordsPanel = lazy(() =>
  import('../components/RecordsPanel').then((m) => ({ default: m.RecordsPanel })),
);

/** Heures du nowcast (« Deux prochaines heures ») : celles dont la prevision horaire dit ce qui tombe. */
const NOWCAST_HOURS = 2;

export function TodayView({ vm }: { readonly vm: ForecastViewModel }) {
  const { cascade } = vm;
  // Lu une fois au montage, ecrit a chaque geste : l'objet rendu est stable (voir le hook).
  const observations = useQuickObservations();
  const nowPoint = cascade.nowIndex === -1 ? null : (cascade.points[cascade.nowIndex] ?? null);
  const confidenceNow =
    cascade.nowIndex === -1 ? null : (vm.confidence?.[cascade.nowIndex] ?? null);
  // L'etiquette locale de l'heure courante : les creneaux disent leur jour par rapport a elle.
  const nowTime = cascade.nowIndex === -1 ? null : (vm.bundle.timeline[cascade.nowIndex] ?? null);

  const briefing =
    nowPoint === null
      ? null
      : briefingAt({
          bundle: vm.bundle,
          index: cascade.nowIndex,
          active: { model: nowPoint.model, temperature: nowPoint.temperature.value },
          verdict: confidenceNow,
        });

  // « Quand ? » n'existe que s'il y a au moins une heure a venir que la cascade couvre.
  const hasWhen =
    whenWindow({ nowIndex: cascade.nowIndex, lastIndex: lastCoveredIndex(cascade.points) }) !==
    null;

  const todayDay = vm.days[0];
  const normalLine =
    todayDay === undefined || vm.todayNormal === null
      ? null
      : normalSentence({
          model: todayDay.model,
          forecastMax: todayDay.tempMax.value,
          normal: vm.todayNormal,
          anomaly: anomalyAgainst(
            { tempMax: todayDay.tempMax.value, tempMin: todayDay.tempMin.value },
            vm.todayNormal,
          ),
        });

  // Le jour prevu dont le rang est dit : aujourd'hui, jamais le premier jour venu (aujourd'hui peut manquer).
  const recordsDay = vm.days.find((day) => day.date === vm.today);

  const dryWindow = bestDryWindow({
    points: cascade.points.filter((point) => point !== null),
    now: vm.now,
  });
  // Ce qui tombe, pour dire « pluie » ou « précipitations » : le quart d'heure ne donne que de l'eau, sa nature
  // se lit dans la prevision horaire du modele retenu ; le creneau juge les heures de jour qui restent.
  const nowcastPhase = upcomingPhase(cascade.points, vm.now, NOWCAST_HOURS);
  const nowcastTitle = `${precipitationHeading(nowcastPhase)} au quart d’heure`;
  const dryPhase = dryWindowPhase({
    points: cascade.points.filter((point) => point !== null),
    now: vm.now,
  });

  const solar = solarOutlook({
    points: cascade.points.filter((point) => point !== null),
    peakKwp: vm.peakKwp,
    now: vm.now,
  });

  const mountain = mountainOutlook({
    points: cascade.points.filter((point) => point !== null),
    now: vm.now,
    elevation: vm.place.elevation,
  });

  // Le bulletin d'avalanche (lieux en massif seulement) : sous la montagne en lecture complete, apres le
  // creneau sec en lecture rapide ; le meme feuillet, jamais les deux a la fois.
  const avalancheSheet =
    vm.avalanche === null ? null : (
      <Collapsible id="avalanche" eyebrow="Montagne" title="Bulletin d’avalanche" defaultOpen>
        <LazyBoundary fallback={<p className="note">Chargement du bulletin…</p>}>
          <AvalanchePanel
            view={vm.avalanche}
            elevation={vm.place.elevation}
            now={vm.now}
            onOpenSettings={vm.openSettings}
          />
        </LazyBoundary>
      </Collapsible>
    );

  return (
    <div className={styles.stack} {...part('stack')}>
      <VigilanceBanner state={vm.vigilance} summary={vm.vigilanceSummary} now={vm.now} />
      <AlertBanner
        hits={vm.alertHits}
        spreadHits={vm.spreadHits}
        probabilityHits={vm.probabilityHits}
        airHits={vm.airHits}
        windUnit={vm.windUnit}
      />
      <Section eyebrow="Maintenant" className={styles.nowSheet} sheet="now">
        {briefing !== null && <p className={styles.briefing}>{briefingSentence(briefing)}</p>}
        <NowPanel
          point={nowPoint}
          confidence={confidenceNow}
          windUnit={vm.windUnit}
          explanation={vm.explanation}
          manual={vm.preferred !== null && vm.preferred === nowPoint?.model}
          onExplain={() => vm.navigate('modeles')}
        >
          <AerodromeLine observation={vm.aerodrome} windUnit={vm.windUnit} />
          <StationLine
            state={vm.station}
            check={vm.stationCheck}
            activeModel={cascade.activeModel}
            onDetail={() => vm.navigate('fiabilite', 'controle')}
          />
        </NowPanel>
      </Section>

      {!vm.quick && cascade.nowIndex !== -1 && (
        <Section eyebrow="Chez vous" title="Qu’y a-t-il dehors ?" className={styles.observeSheet}>
          <QuickObservationBar
            bundle={vm.bundle}
            nowIndex={cascade.nowIndex}
            now={vm.now}
            store={observations}
          />
        </Section>
      )}

      {!vm.quick && hasWhen && (
        <Section
          eyebrow="Quand ?"
          title="Le bulletin à l’heure de votre choix"
          className={styles.whenSheet}
        >
          <WhenPanel
            bundle={vm.bundle}
            cascade={cascade}
            confidence={vm.confidence}
            rainOutlook={vm.rainOutlook}
          />
        </Section>
      )}

      {vm.quick ? (
        <Section eyebrow="Deux prochaines heures" title={nowcastTitle}>
          <NowcastPanel state={vm.nowcast} now={vm.now} phase={nowcastPhase} />
        </Section>
      ) : (
        <div className={styles.twoColumns}>
          <Section eyebrow="Deux prochaines heures" title={nowcastTitle}>
            <NowcastPanel state={vm.nowcast} now={vm.now} phase={nowcastPhase} />
          </Section>
          <Section eyebrow={`${PHENOMENA_HORIZON_HOURS} heures`} title="Phénomènes à surveiller">
            <PhenomenaPanel episodes={vm.episodes} horizonHours={PHENOMENA_HORIZON_HOURS} />
            <VigilanceLine state={vm.vigilance} summary={vm.vigilanceSummary} now={vm.now} />
          </Section>
        </div>
      )}

      {!(dryWindow.status === 'none' && dryWindow.reason === 'night') && (
        <Section eyebrow="Aujourd’hui" title={dryWindowTitle(dryPhase)}>
          <DryWindowPanel window={dryWindow} windUnit={vm.windUnit} phase={dryPhase} />
        </Section>
      )}

      {/* Un bulletin officiel de montagne que l'on a pris la peine de regler ne se cache pas en lecture rapide. */}
      {vm.quick && avalancheSheet}

      {vm.quick && (
        <p className={styles.quickNote}>
          Lecture rapide : les heures, les jours, les modèles et la fiabilité restent dans les
          onglets ci-dessus.
        </p>
      )}

      {!vm.quick && (
        <>
          <Section
            eyebrow="Heure par heure"
            title="Les 24 prochaines heures"
            aside={
              <button type="button" className={styles.link} onClick={() => vm.navigate('heures')}>
                Détail sur 72 h
              </button>
            }
          >
            <HourlyStrip
              bundle={vm.bundle}
              cascade={cascade}
              hours={24}
              windUnit={vm.windUnit}
              caption="Prévision heure par heure sur 24 heures"
            />
          </Section>

          <Section
            eyebrow="Jours suivants"
            title="Tendance"
            sheet="wide"
            aside={
              <button type="button" className={styles.link} onClick={() => vm.navigate('jours')}>
                Voir 15 jours
              </button>
            }
          >
            {normalLine !== null && (
              <p className={styles.normalLine}>
                {normalLine} <span className={styles.quickNote}>{NORMALS_CAVEAT}</span>
              </p>
            )}
            <DailyList
              days={vm.days.slice(0, 5)}
              ensemble={vm.ensembleDays}
              windUnit={vm.windUnit}
              today={vm.today}
            />
          </Section>

          {solar !== null && vm.peakKwp !== null && (
            <Collapsible
              id="solar"
              eyebrow="Estimation"
              title="Production solaire sur 48 heures"
              defaultOpen
            >
              <LazyBoundary fallback={<p className="note">Chargement de l’estimation…</p>}>
                <SolarPanel outlook={solar} peakKwp={vm.peakKwp} today={vm.today} />
              </LazyBoundary>
            </Collapsible>
          )}

          {mountain !== null &&
            shouldShowMountain({
              kind: vm.terrain?.kind ?? null,
              elevation: vm.place.elevation,
              outlook: mountain,
            }) && (
              <Collapsible
                id="mountain"
                eyebrow="72 heures"
                title="Neige et isotherme 0 °C"
                defaultOpen
              >
                <MountainPanel outlook={mountain} />
              </Collapsible>
            )}

          {avalancheSheet}

          {vm.marine !== null && (
            <Collapsible id="marine" eyebrow="Littoral" title="Mer et houle" defaultOpen>
              <MarinePanel
                state={vm.marine.state}
                outlook={vm.marine.outlook}
                seaLevel={vm.marine.seaLevel}
              />
            </Collapsible>
          )}

          <Collapsible id="river" eyebrow="Rivières" title="Cours d’eau">
            {(open) =>
              open ? (
                <LazyBoundary fallback={<p className="note">Chargement des stations…</p>}>
                  <RiverSheet place={vm.place} now={vm.now} />
                </LazyBoundary>
              ) : (
                <p className="note">{RIVER_CLOSED_NOTE}</p>
              )
            }
          </Collapsible>

          <Collapsible id="soil" eyebrow="Jardin, terre et neige" title="Sol, neige et eau">
            {(open) => (
              <>
                <LazyBoundary fallback={<p className="note">Chargement du sol…</p>}>
                  <SoilPanel state={vm.soil} now={vm.now} />
                </LazyBoundary>
                {open ? (
                  <LazyBoundary fallback={<p className="note">Chargement de la station…</p>}>
                    <StationObsSheet
                      place={vm.place}
                      now={vm.now}
                      access={vm.stationObs}
                      onOpenSettings={vm.openSettings}
                    />
                  </LazyBoundary>
                ) : (
                  <p className="note">{STATION_OBS_CLOSED_NOTE}</p>
                )}
              </>
            )}
          </Collapsible>

          <Collapsible id="conditions" eyebrow="Repères du jour" title="Soleil, rosée, gel">
            <ConditionsPanel nowPoint={nowPoint} today={vm.days[0] ?? null} />
          </Collapsible>

          {vm.climate !== null && (
            <Collapsible id="records" eyebrow="Climat" title={RECORDS_SHEET_TITLE}>
              <LazyBoundary fallback={<p className="note">Chargement du climat…</p>}>
                <RecordsPanel
                  climate={vm.climate}
                  today={vm.today}
                  model={recordsDay?.model ?? null}
                  tempMax={recordsDay?.tempMax.value ?? null}
                  tempMin={recordsDay?.tempMin.value ?? null}
                />
              </LazyBoundary>
            </Collapsible>
          )}

          <Collapsible id="air" eyebrow="Air" title="Qualité de l’air et pollens">
            <AirQualityPanel state={vm.airQuality} hour={vm.currentHour} />
          </Collapsible>

          <Collapsible
            id="slots"
            eyebrow="Mes seuils"
            title="Les créneaux qui respectent mes seuils"
          >
            <LazyBoundary fallback={<p className="note">Chargement des créneaux…</p>}>
              <SlotsPanel
                thresholds={vm.slots}
                onChange={vm.setSlots}
                points={cascade.points}
                nowIndex={cascade.nowIndex}
                nowTime={nowTime}
                ensemble={vm.ensemble}
                ensembleState={vm.ensembleState}
                windUnit={vm.windUnit}
              />
            </LazyBoundary>
          </Collapsible>

          <Collapsible id="astro" eyebrow="Astronomie" title="Lune, crépuscules et nuit">
            <LazyBoundary fallback={<p className="note">Chargement de l’astronomie…</p>}>
              <AstroPanel
                latitude={vm.place.latitude}
                longitude={vm.place.longitude}
                now={vm.now}
                points={cascade.points}
              />
            </LazyBoundary>
          </Collapsible>

          <Collapsible id="alerts" eyebrow="Alertes personnelles" title="Me signaler, pour ce lieu">
            <AlertRulesEditor
              placeId={vm.place.id}
              placeName={vm.place.alias ?? vm.place.name}
              rules={vm.alertRules}
              windUnit={vm.windUnit}
              now={vm.now}
              onAdd={vm.addAlert}
              onToggle={vm.toggleAlert}
              onRemove={vm.removeAlert}
              onPause={vm.pauseAlert}
            />
          </Collapsible>
        </>
      )}
    </div>
  );
}

import { useMemo } from 'react';
import type { ReactNode } from 'react';
import { calibrationSummary } from '../../domain/calibration';
import { MODEL_ORDER } from '../../domain/models';
import { auditSelection } from '../../domain/selectionAudit';
import { BaselinePanel } from '../components/BaselinePanel';
import { CalibrationPanel } from '../components/CalibrationPanel';
import { JournalPanel } from '../components/JournalPanel';
import { LeadScoresPanel } from '../components/LeadScoresPanel';
import { OwnReadingsPanel } from '../components/OwnReadingsPanel';
import { QuickObservationsPanel } from '../components/QuickObservationsPanel';
import { RainCalibrationPanel } from '../components/RainCalibrationPanel';
import { RainCheckPanel } from '../components/RainCheckPanel';
import { ReliabilityGlance } from '../components/ReliabilityGlance';
import type { GlanceShare } from '../components/ReliabilityGlance';
import { ReliabilityPanel } from '../components/ReliabilityPanel';
import { SectionIndex } from '../components/SectionIndex';
import { SelectionAuditPanel } from '../components/SelectionAuditPanel';
import { StationCheckPanel } from '../components/StationCheck';
import { StationTraceChart } from '../components/StationTraceChart';
import { YesterdayPanel } from '../components/YesterdayPanel';
import { bilanFileName } from '../bilanImage';
import { formatLongDate } from '../format';
import { glanceBilanContent, glanceItems, glanceShareText } from '../glancePresentation';
import { useOwnReadings } from '../hooks/useOwnReadings';
import { useQuickObservations } from '../hooks/useQuickObservations';
import { useCalibration, useJournal } from '../hooks/useStoredHistory';
import { reliabilitySections } from '../reliabilitySections';
import { sharedPlaceSearch } from '../sharedPlace';
import { Collapsible } from './Collapsible';
import { Section } from './Section';
import { part } from '../parts';
import styles from './Views.module.css';
import type { ForecastViewModel } from './viewModel';

export function ReliabilityView({
  vm,
  rainRevision,
}: {
  readonly vm: ForecastViewModel;
  /** Change quand une probabilite de pluie a ete gardee ou tranchee : le bilan des probabilites se relit. */
  readonly rainRevision: string;
}) {
  const ownReadings = useOwnReadings();
  const quickObservations = useQuickObservations();
  // Les modeles dont on dispose ici : ceux dont on compare la prevision de la veille a vos mesures.
  const models = MODEL_ORDER.filter((model) => vm.bundle.series[model] !== undefined);
  // Change quand un nouveau bilan a pu etre enregistre : le journal et la confiance verifiee sont relus.
  const refreshKey =
    vm.station.status === 'ready' ? String(vm.station.fetchedAt) : vm.station.status;
  const journal = useJournal(vm.place.id, refreshKey);
  const calibration = useCalibration(vm.place.id, refreshKey);
  const loading = journal === null || calibration === null;
  const audit = useMemo(
    () => (journal === null || calibration === null ? null : auditSelection(journal, calibration)),
    [journal, calibration],
  );
  // undefined : en lecture ; null : rien d'enregistre. Le coup d'oeil distingue les deux.
  const summary = useMemo(
    () => (calibration === null ? undefined : calibrationSummary(calibration)),
    [calibration],
  );

  const placeName = vm.place.alias ?? vm.place.name;
  const hasTrace = vm.stationTrace !== null && vm.station.status === 'ready';
  const sections = reliabilitySections(placeName, hasTrace);
  const items = useMemo(
    () =>
      glanceItems({
        station: {
          state: vm.station,
          check: vm.stationCheck,
          activeModel: vm.cascade.activeModel,
        },
        verification: vm.verification,
        yesterday: vm.yesterday,
        calibration: summary,
        audit: loading ? undefined : audit,
      }),
    [
      vm.station,
      vm.stationCheck,
      vm.cascade.activeModel,
      vm.verification,
      vm.yesterday,
      summary,
      loading,
      audit,
    ],
  );
  // Le bilan partageable (texte et image) : seulement les lignes qui disent quelque chose, et l'adresse qui rouvre ce lieu
  // sur cet onglet (avec le modele choisi, s'il y en a un : le destinataire voit alors « Choix manuel »).
  const share = useMemo((): GlanceShare | null => {
    if (!items.some((item) => item.status === 'ready')) {
      return null;
    }
    const url = `${window.location.origin}${window.location.pathname}${sharedPlaceSearch(vm.place, 'fiabilite', vm.preferred)}`;
    const dateLabel = formatLongDate(vm.today);
    return {
      title: placeName,
      url,
      text: glanceShareText({ placeName, dateLabel, items, url }),
      // La meme chose en image : memes lignes, meme legende, meme adresse.
      image: {
        content: glanceBilanContent({ placeName, dateLabel, items, url }),
        fileName: bilanFileName(placeName, vm.today),
      },
    };
  }, [items, placeName, vm.place, vm.preferred, vm.today]);

  // Le contenu de chaque feuillet, par identifiant : l'ordre et les titres viennent de la liste unique.
  const bodies: Readonly<Record<string, ReactNode>> = {
    controle: (
      <StationCheckPanel
        state={vm.station}
        check={vm.stationCheck}
        activeModel={vm.cascade.activeModel}
        windUnit={vm.windUnit}
      />
    ),
    trace:
      vm.stationTrace !== null && vm.station.status === 'ready' ? (
        <StationTraceChart
          trace={vm.stationTrace}
          activeModel={vm.cascade.activeModel}
          stationName={vm.station.value.match?.station.name ?? 'la station'}
        />
      ) : null,
    pluie: <RainCheckPanel state={vm.station} check={vm.rainCheck} />,
    hier: (
      <YesterdayPanel
        state={vm.station}
        review={vm.yesterday}
        activeModel={vm.cascade.activeModel}
      />
    ),
    'mon-releve': (
      <OwnReadingsPanel place={vm.place} models={models} today={vm.today} store={ownReadings} />
    ),
    observations: <QuickObservationsPanel place={vm.place} store={quickObservations} />,
    journal: <JournalPanel placeId={vm.place.id} refreshKey={refreshKey} />,
    confiance: <CalibrationPanel placeId={vm.place.id} refreshKey={refreshKey} />,
    probabilites: (
      <RainCalibrationPanel placeId={vm.place.id} refreshKey={`${refreshKey}|${rainRevision}`} />
    ),
    choix: <SelectionAuditPanel audit={audit} loading={loading} />,
    echeances: (
      <LeadScoresPanel
        state={vm.station}
        scores={vm.leadScores}
        activeModel={vm.cascade.activeModel}
      />
    ),
    'qui-a-vu-juste': (
      <ReliabilityPanel state={vm.verification} activeModel={vm.cascade.activeModel} />
    ),
    'regle-simple': <BaselinePanel state={vm.verification} climate={vm.climate} />,
  };

  return (
    <div className={styles.stack} {...part('stack')}>
      <Section eyebrow="Bilan" title="La fiabilité en un coup d’œil" sheet="wide">
        <ReliabilityGlance items={items} share={share} />
      </Section>
      <SectionIndex
        label="Sections de la fiabilité"
        summary="Aller à une section"
        sections={sections}
      />
      {sections.map((section) => (
        <Collapsible
          key={section.id}
          id={section.id}
          eyebrow={section.eyebrow}
          title={section.title}
          defaultOpen={section.defaultOpen}
        >
          {bodies[section.id]}
        </Collapsible>
      ))}
    </div>
  );
}

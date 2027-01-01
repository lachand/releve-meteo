import { DailyList } from '../components/DailyList';
import { DriftPanel } from '../components/DriftPanel';
import { EnsembleChart } from '../components/EnsembleChart';
import { TableExportButton } from '../components/TableExportButton';
import type { DriftState } from '../hooks/useForecastDrift';
import { dailyTable } from '../tableExport';
import { daysAreFrozen, daysPhase, weekCumulSentence } from '../weekPresentation';
import { exportContext } from './exportContext';
import { Section } from './Section';
import { part } from '../parts';
import styles from './Views.module.css';
import type { ForecastViewModel } from './viewModel';

export function DaysView({
  vm,
  drift = { status: 'idle' },
}: {
  readonly vm: ForecastViewModel;
  /** Ce que la prevision a change depuis hier ; rien sans memoire de l'appareil. */
  readonly drift?: DriftState;
}) {
  const week = weekCumulSentence(vm.days);
  return (
    <div className={styles.stack} {...part('stack')}>
      {(drift.status === 'ready' || drift.status === 'collecting') && (
        <Section eyebrow="Depuis hier" title="La prévision a bougé">
          <DriftPanel state={drift} />
        </Section>
      )}
      <Section
        eyebrow="Jour par jour"
        title={`${vm.days.length} jours, modèle retenu chaque jour`}
        sheet="wide"
        aside={
          vm.days.length === 0 ? undefined : (
            <TableExportButton
              className={styles.link}
              label="Enregistrer en CSV"
              detail={`prévision jour par jour sur ${vm.days.length} jours`}
              title={vm.place.alias ?? vm.place.name}
              build={(exportedAt) =>
                dailyTable(vm.days, vm.ensembleDays, exportContext(vm, exportedAt))
              }
            />
          )
        }
      >
        {week !== null && <p className={styles.lede}>{week}</p>}
        <DailyList
          days={vm.days}
          ensemble={vm.ensembleDays}
          windUnit={vm.windUnit}
          today={vm.today}
        />
      </Section>
      <Section eyebrow="15 jours" title="Ce que dit l’ensemble ECMWF">
        <p className={styles.lede}>
          Au-delà de quelques jours, une prévision unique ne suffit plus. L’ensemble relance le
          modèle ECMWF avec 51 états initiaux légèrement différents : quand les trajectoires restent
          groupées, la tendance est solide ; quand l’éventail s’ouvre, elle devient incertaine.
        </p>
        {vm.ensembleState === 'loading' && (
          <div
            className={styles.skeleton}
            role="status"
            aria-busy="true"
            aria-label="Chargement de l'ensemble"
          />
        )}
        {vm.ensembleState === 'error' && (
          <p className={styles.muted}>
            Ensemble indisponible pour le moment : les 10 jours déterministes ci-dessus restent
            valables.
          </p>
        )}
        {vm.ensembleDays !== null && (
          <EnsembleChart
            days={vm.ensembleDays}
            memberCount={vm.ensembleMembers}
            phase={daysPhase(vm.days)}
            withNote={!daysAreFrozen(vm.days)}
          />
        )}
      </Section>
    </div>
  );
}

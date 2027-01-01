import { upcomingPhase } from '../../domain/precipitationPhase';
import { EnsembleSpaghetti } from '../components/EnsembleSpaghetti';
import { HourlyStrip } from '../components/HourlyStrip';
import { PrecipitationChart } from '../components/PrecipitationChart';
import { PressureChart } from '../components/PressureChart';
import { RainOutlookChart } from '../components/RainOutlookChart';
import { SymbolLegend } from '../components/SymbolLegend';
import { TableExportButton } from '../components/TableExportButton';
import { Timeline48h } from '../components/Timeline48h';
import { WindRose } from '../components/WindRose';
import type { HourlyColumn } from '../hourlyColumns';
import { hourlyColumns } from '../hourlyColumns';
import { wetNoun } from '../precipitationPresentation';
import { hourlyTable } from '../tableExport';
import { exportContext } from './exportContext';
import { Section } from './Section';
import { part } from '../parts';
import styles from './Views.module.css';
import type { ForecastViewModel } from './viewModel';

/** Heures de la probabilite de pluie de l'ensemble : « 72 heures ». */
const RAIN_OUTLOOK_HOURS = 72;

export function HoursView({ vm }: { readonly vm: ForecastViewModel }) {
  // Les membres de l'ensemble comptent de l'eau sans dire sa phase : le mot vient de la prevision retenue.
  const rainPhase = upcomingPhase(vm.cascade.points, vm.now, RAIN_OUTLOOK_HOURS);
  // Les memes colonnes que celles des deux tableaux : le fichier dit ce que l'ecran montre.
  const hours72 = hourlyColumns(vm.bundle, vm.cascade, 72, 1);
  const days10 = hourlyColumns(vm.bundle, vm.cascade, 240, 3);
  const exportButton = (columns: readonly HourlyColumn[], step: number, detail: string) =>
    columns.length === 0 ? undefined : (
      <TableExportButton
        className={styles.link}
        label="Enregistrer en CSV"
        detail={detail}
        title={vm.place.alias ?? vm.place.name}
        build={(exportedAt) => hourlyTable(columns, exportContext(vm, exportedAt), step)}
      />
    );
  return (
    <div className={styles.stack} {...part('stack')}>
      <Section eyebrow="48 heures" title="Température et écart entre modèles">
        <Timeline48h bundle={vm.bundle} cascade={vm.cascade} confidence={vm.confidence} />
      </Section>
      <Section eyebrow="48 heures" title="Précipitations">
        <PrecipitationChart bundle={vm.bundle} cascade={vm.cascade} />
      </Section>
      <Section eyebrow="72 heures" title="Température : les trajectoires de l’ensemble">
        <EnsembleSpaghetti spaghetti={vm.temperatureSpaghetti} />
      </Section>
      <Section eyebrow="72 heures" title={`Probabilité de ${wetNoun(rainPhase)}, heure par heure`}>
        <RainOutlookChart
          hours={vm.rainOutlook}
          memberCount={vm.ensembleMembers}
          phase={rainPhase}
        />
      </Section>
      <Section
        eyebrow="72 heures"
        title="Relevé horaire"
        aside={exportButton(hours72, 1, 'relevé horaire sur 72 heures')}
      >
        <HourlyStrip
          bundle={vm.bundle}
          cascade={vm.cascade}
          hours={72}
          windUnit={vm.windUnit}
          caption="Prévision heure par heure sur 72 heures"
        />
      </Section>
      <Section
        eyebrow="Au-delà"
        title="De 3 à 10 jours, pas de 3 heures"
        aside={exportButton(days10, 3, 'prévision de 3 à 10 jours, pas de 3 heures')}
      >
        <HourlyStrip
          bundle={vm.bundle}
          cascade={vm.cascade}
          hours={240}
          step={3}
          windUnit={vm.windUnit}
          caption="Prévision toutes les trois heures jusqu'à dix jours"
        />
      </Section>
      <div className={styles.twoColumns}>
        <Section eyebrow="72 heures" title="Pression">
          <PressureChart bundle={vm.bundle} cascade={vm.cascade} />
        </Section>
        <Section eyebrow="48 heures" title="Rose des vents">
          <WindRose bundle={vm.bundle} cascade={vm.cascade} windUnit={vm.windUnit} />
        </Section>
      </div>
      <Section eyebrow="Légende" title="Symboles du relevé">
        <SymbolLegend />
      </Section>
    </div>
  );
}

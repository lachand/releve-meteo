import type { ExportContext } from '../tableExport';
import type { ForecastViewModel } from './viewModel';

/**
 * Ce que les fichiers d'export disent du lieu, de la prevision lue et de l'unite de vent affichee. Le
 * lieu est celui de la prevision (`bundle.place`) : c'est lui qui porte l'altitude lue chez la source.
 */
export function exportContext(vm: ForecastViewModel, exportedAt: number): ExportContext {
  return {
    place: vm.place,
    forecastAt: vm.bundle.fetchedAt,
    exportedAt,
    windUnit: vm.windUnit,
  };
}

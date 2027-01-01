import { useCallback, useMemo, useState } from 'react';
import { getForecastGrid, getSpreadGrid } from '../../data/repository';
import { snowDonorOf } from '../../domain/gridLayers';
import type { ModelId } from '../../domain/types';
import { DisagreementMap } from '../components/DisagreementMap';
import { FavouritesMap } from '../components/FavouritesMap';
import { FavouritesTable } from '../components/FavouritesTable';
import { LightningMap } from '../components/LightningMap';
import { ForecastMap } from '../components/ForecastMap';
import { PlaceComparison } from '../components/PlaceComparison';
import { RadarMap } from '../components/RadarMap';
import { SatelliteMap } from '../components/SatelliteMap';
import { useDataset } from '../hooks/useDataset';
import { snapshotFromView, useFavouriteSnapshots } from '../hooks/useFavouriteSnapshots';
import { MODEL_LABELS } from '../modelPresentation';
import { Section } from './Section';
import { part } from '../parts';
import styles from './Views.module.css';
import type { ForecastViewModel } from './viewModel';

export function MapView({ vm }: { readonly vm: ForecastViewModel }) {
  // La carte de prevision suit le modele retenu pour l'heure presente.
  const model = vm.cascade.activeModel ?? vm.cascade.available[0] ?? null;
  const grid = useDataset(model === null ? null : `grid|${vm.place.id}|${model}`, () =>
    // `model` est non nul des que la cle l'est.
    getForecastGrid(vm.place, model as ModelId),
  );

  // Neige : AROME ne la fournit pas (toute sa serie arrive a null). La carte la lit alors chez son voisin du
  // meme producteur, AROME France, et seulement quand on choisit la couche : 81 appels de plus au quota.
  // La demande vaut pour un lieu, pas pour le suivant.
  const snowDonorModel = model === null ? null : snowDonorOf(model);
  const placeId = vm.place.id;
  const [snowRequestedFor, setSnowRequestedFor] = useState<string | null>(null);
  const requestSnow = useCallback(() => setSnowRequestedFor(placeId), [placeId]);
  const snowGrid = useDataset(
    snowDonorModel !== null && snowRequestedFor === placeId
      ? `grid|${placeId}|${snowDonorModel}`
      : null,
    () =>
      // `snowDonorModel` est non nul des que la cle l'est.
      getForecastGrid(vm.place, snowDonorModel as ModelId),
  );

  // Quatre grilles de 81 points : la carte du desaccord ne se charge qu'a la demande.
  const [spreadRequested, setSpreadRequested] = useState(false);
  const spread = useDataset(spreadRequested ? `spread|${vm.place.id}` : null, () =>
    getSpreadGrid(vm.place),
  );

  const { snapshots: favourites, retry } = useFavouriteSnapshots(vm.favourites);

  // Le lieu ouvert se compare avec les favoris, meme s'il n'en est pas un : sa ligne vient de la
  // cascade de la page (pas d'autre requete, et le meme modele que partout ailleurs).
  const openIsFavourite = vm.favourites.some((place) => place.id === vm.place.id);
  const compared = useMemo(
    () =>
      openIsFavourite
        ? favourites
        : [
            snapshotFromView({
              place: vm.place,
              view: vm.cascade,
              preferred: vm.preferred,
              now: vm.now,
            }),
            ...favourites,
          ],
    [openIsFavourite, favourites, vm.place, vm.cascade, vm.preferred, vm.now],
  );

  return (
    <div className={styles.stack} {...part('stack')}>
      <Section eyebrow="Radar" title="Pluie observée, deux dernières heures">
        <p className={styles.lede}>
          Réflectivité radar composite (RainViewer) : les deux dernières heures, observées, image
          par image toutes les dix minutes ; une éventuelle extrapolation serait marquée « prévu ».
          Contrairement au reste du relevé, cette carte est une observation.
        </p>
        <RadarMap key={vm.place.id} place={vm.place} onOpenPoint={vm.openPoint} />
      </Section>
      <Section eyebrow="Satellite" title="Nuages observés par satellite, deux dernières heures">
        <p className={styles.lede}>
          Ce que le satellite européen Meteosat voit d’en haut, image par image toutes les dix
          minutes : où sont les nuages et à quelle hauteur, de jour comme de nuit en infrarouge. Une
          observation, comme le radar, mais qui montre le dessus des nuages, pas la pluie qui tombe
          ni le temps au sol. Pour la pluie, voir le radar plus haut.
        </p>
        <SatelliteMap key={vm.place.id} place={vm.place} now={vm.now} />
      </Section>
      <Section eyebrow="Foudre" title="Éclairs observés par satellite, deux dernières heures">
        <p className={styles.lede}>
          Ce que le satellite européen MTG a vu : les éclairs, dans les nuages comme vers le sol,
          image par image toutes les cinq minutes. Une observation, comme le radar, mais pas un
          réseau de détection des impacts au sol. Pour savoir où l’orage est <em>prévu</em>, voir la
          couche « Orage » de la carte de prévision plus bas.
        </p>
        <LightningMap key={vm.place.id} place={vm.place} now={vm.now} />
      </Section>
      {model !== null && (
        <Section
          eyebrow="Prévision"
          title={`Pluie, neige, température, vent et orage selon ${MODEL_LABELS[model]}, 48 heures`}
        >
          <p className={styles.lede}>
            La suite du radar : ce que calcule le modèle retenu, heure par heure, sur cent
            kilomètres autour du lieu. Utile pour voir d’où vient une averse, où s’arrête une pluie,
            où le vent se lève, ce que change le relief. La couche « Orage » montre où le modèle
            prévoit de l’instabilité, pas où la foudre frappe. Quand le relais des observations en
            publie, les mesures des aérodromes voisins (observé) se posent, sur les couches
            température, vent et rafales, à l’heure en cours, à comparer à la case prévue.
          </p>
          <ForecastMap
            key={vm.place.id}
            place={vm.place}
            model={model}
            state={grid}
            now={vm.now}
            onOpenPoint={vm.openPoint}
            windUnit={vm.windUnit}
            observations={vm.aerodromeReports}
            {...(snowDonorModel === null
              ? {}
              : { snowDonor: { model: snowDonorModel, state: snowGrid, onRequest: requestSnow } })}
          />
        </Section>
      )}
      <Section eyebrow="Incertitude" title="Où les modèles se contredisent, 48 heures">
        <DisagreementMap
          place={vm.place}
          now={vm.now}
          state={spread}
          requested={spreadRequested}
          onRequest={() => setSpreadRequested(true)}
        />
      </Section>
      {favourites.length > 0 && (
        <Section eyebrow="Favoris" title="Mes lieux, en ce moment">
          <FavouritesMap snapshots={favourites} activePlaceId={vm.place.id} onOpen={vm.openPlace} />
        </Section>
      )}
      {compared.length > 1 && (
        <Section eyebrow="Mes lieux" title="Comparer mes lieux, 24 heures">
          <p className={styles.lede}>
            Vos favoris et le lieu ouvert, s’il n’en est pas un. Chaque ligne est la prévision du
            modèle que la page de ce lieu retiendrait, nommé dans la dernière colonne : deux lieux
            peuvent suivre deux modèles différents, et une partie de leur écart peut venir de là.
            Relevé ne classe pas vos lieux ; les colonnes se trient d’un clic, à votre guise.
          </p>
          <FavouritesTable
            snapshots={compared}
            activePlaceId={vm.place.id}
            guestPlaceId={openIsFavourite ? null : vm.place.id}
            windUnit={vm.windUnit}
            onOpen={vm.openPlace}
            onRetry={retry}
          />
        </Section>
      )}
      {compared.length > 1 && (
        <Section eyebrow="Mes lieux" title="Comparer deux lieux, 48 heures">
          <PlaceComparison snapshots={compared} activePlaceId={vm.place.id} />
        </Section>
      )}
    </div>
  );
}

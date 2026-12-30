import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { useEffect, useRef, useState } from 'react';
import type { SatelliteFrame, SatelliteFrames } from '../../data/clients/satellite';
import { getSatellite } from '../../data/repository';
import { SATELLITE_PRODUCTS } from '../../domain/satellite';
import type { SatelliteProductId } from '../../domain/satellite';
import type { Place } from '../../domain/types';
import { formatTemperature } from '../format';
import { useFrameLoop } from '../hooks/useFrameLoop';
import { addPaperBaseLayer, removeMap } from '../mapBase';
import { cssVar } from '../modelPresentation';
import {
  CLOUD_TYPE_LEGEND,
  INFRARED_SCALE,
  SATELLITE_LABELS,
  sunTooLowSentence,
  withheldSentence,
} from '../satellitePresentation';
import radar from './RadarMap.module.css';
import styles from './SatelliteMap.module.css';

interface SatelliteMapProps {
  readonly place: Place;
  readonly now: Date;
}

const DEFAULT_ZOOM = 6;
/** Les images sont pleines (sans transparence) : le fond de carte reste lisible par en dessous. */
const SATELLITE_OPACITY = 0.8;
const EUMETSAT_ATTRIBUTION = '&copy; <a href="https://www.eumetsat.int/">EUMETSAT</a>';

const timeFormatter = new Intl.DateTimeFormat('fr-FR', {
  timeZone: 'Europe/Paris',
  hour: '2-digit',
  minute: '2-digit',
});

type SlotStatus = 'pending' | 'ok' | 'failed';

/** Une image de la boucle : sa couche Leaflet, et si elle est arrivee. */
interface Slot {
  readonly frame: SatelliteFrame;
  readonly overlay: L.ImageOverlay;
  readonly status: SlotStatus;
}

/** Ce que la carte sait d'un produit : rien de lisible, ou ses images (peut-etre aucune faute de soleil). */
type View =
  | { readonly productId: SatelliteProductId; readonly kind: 'unavailable' }
  | {
      readonly productId: SatelliteProductId;
      readonly kind: 'frames';
      readonly frames: SatelliteFrames;
      readonly slots: readonly Slot[];
    };

const NO_SLOTS: readonly Slot[] = [];
/** Espace insecable : la valeur et son unite ne se separent pas en fin de ligne. */
const NBSP = String.fromCharCode(0xa0);

/**
 * Satellite observe : ce que voit l'imageur FCI du satellite Meteosat (MTG, EUMETSAT) depuis
 * l'espace, deux heures en boucle, en infrarouge ou en « type de nuage ». Une observation : le
 * dessus des nuages, pas la pluie ni le temps au sol. La boucle ne demarre qu'une fois toutes les
 * images arrivees, et une image qui n'arrive pas est ecartee plutot que montree blanche. App monte
 * ce composant avec `key={place.id}` : changer de lieu recree l'instance.
 */
export function SatelliteMap({ place, now }: SatelliteMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const [productId, setProductId] = useState<SatelliteProductId>('infrared');
  const [view, setView] = useState<View | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (container === null) {
      return;
    }
    // Sans fondu des tuiles : aucune animation decorative (DESIGN.md).
    const map = L.map(container, { fadeAnimation: false }).setView(
      [place.latitude, place.longitude],
      DEFAULT_ZOOM,
    );
    addPaperBaseLayer(map);
    const ink = cssVar('--encre') || '#1c2733';
    L.circleMarker([place.latitude, place.longitude], {
      radius: 6,
      color: ink,
      weight: 2,
      fillColor: ink,
      fillOpacity: 0.9,
    })
      .bindTooltip(place.alias ?? place.name)
      .addTo(map);
    mapRef.current = map;
    return () => {
      removeMap(map);
      mapRef.current = null;
    };
  }, [place.latitude, place.longitude, place.alias, place.name]);

  useEffect(() => {
    const controller = new AbortController();
    const layers: L.Layer[] = [];
    void getSatellite(
      productId,
      { latitude: place.latitude, longitude: place.longitude },
      controller.signal,
    ).then((result) => {
      if (controller.signal.aborted) {
        return;
      }
      const map = mapRef.current;
      if (map === null || !result.ok) {
        setView({ productId, kind: 'unavailable' });
        return;
      }
      const { area, frames } = result.value;
      const bounds = L.latLngBounds([area.south, area.west], [area.north, area.east]);
      const settle = (overlay: L.ImageOverlay, status: SlotStatus) =>
        setView((previous) =>
          previous !== null && previous.kind === 'frames' && previous.productId === productId
            ? {
                ...previous,
                slots: previous.slots.map((slot) =>
                  slot.overlay === overlay ? { ...slot, status } : slot,
                ),
              }
            : previous,
        );
      // Une image par instant, toutes demandees d'emblee ; seule la courante est visible.
      const slots: Slot[] = frames.map((frame) => {
        const overlay = L.imageOverlay(frame.imageUrl, bounds, {
          attribution: EUMETSAT_ATTRIBUTION,
          opacity: 0,
          interactive: false,
          alt: '',
        });
        overlay.once('load', () => settle(overlay, 'ok'));
        overlay.once('error', () => settle(overlay, 'failed'));
        layers.push(overlay.addTo(map));
        return { frame, overlay, status: 'pending' };
      });
      if (slots.length > 0) {
        // Cadre de la zone couverte, pour savoir ou s'arrete l'image quand on s'eloigne.
        layers.push(
          L.rectangle(bounds, {
            color: cssVar('--encre') || '#1c2733',
            weight: 1,
            opacity: 0.7,
            dashArray: '4 4',
            fill: false,
            interactive: false,
          }).addTo(map),
        );
      }
      setView({ productId, kind: 'frames', frames: result.value, slots });
    });
    return () => {
      controller.abort();
      layers.forEach((layer) => layer.remove());
    };
  }, [productId, place.latitude, place.longitude]);

  // Tant que le produit demande n'est pas arrive, l'ecran de l'ancien ne vaut rien.
  const current = view !== null && view.productId === productId ? view : null;
  const slots = current?.kind === 'frames' ? current.slots : NO_SLOTS;
  // Une image qui n'arrive pas est ecartee de la boucle, du curseur et de l'age annonce.
  const shown = slots.filter((slot) => slot.status !== 'failed');
  const ready = slots.length > 0 && slots.every((slot) => slot.status !== 'pending');
  const loop = useFrameLoop(shown.length, ready);
  const shownSlot = shown[loop.index];

  useEffect(() => {
    slots.forEach((slot) => slot.overlay.setOpacity(slot === shownSlot ? SATELLITE_OPACITY : 0));
  }, [slots, shownSlot]);

  const where = place.alias ?? place.name;
  const label = shownSlot === undefined ? '' : timeFormatter.format(new Date(shownSlot.frame.time));
  const latestShown = shown.at(-1)?.frame;
  const ageMinutes =
    latestShown === undefined
      ? null
      : Math.max(0, Math.round((now.getTime() - latestShown.time) / 60_000));
  const withheld =
    current?.kind === 'frames' ? withheldSentence(current.frames.withheld, where) : null;
  const noLight = current?.kind === 'frames' && current.frames.frames.length === 0;
  const unavailable = current?.kind === 'unavailable' || (ready && shown.length === 0);
  const choose = (next: SatelliteProductId) => {
    setProductId(next);
    loop.showLatest();
  };

  return (
    <div className={radar.wrapper}>
      <div className={styles.products} role="group" aria-label="Produit satellite">
        {SATELLITE_PRODUCTS.map((product) => (
          <button
            key={product.id}
            type="button"
            aria-pressed={product.id === productId}
            onClick={() => choose(product.id)}
          >
            {SATELLITE_LABELS[product.id]}
          </button>
        ))}
      </div>
      <div
        ref={containerRef}
        className={radar.map}
        aria-label={`Carte du satellite, ${SATELLITE_LABELS[productId].toLowerCase()}, autour de ${place.name}`}
      />
      {unavailable && (
        <p className={radar.caption}>Satellite observé indisponible pour l’instant.</p>
      )}
      {current === null && <p className={radar.caption}>Chargement des images du satellite…</p>}
      {current?.kind === 'frames' && noLight && (
        <p className={styles.notice} role="status">
          {sunTooLowSentence(
            current.frames.sunElevation,
            where,
            timeFormatter.format(new Date(current.frames.latest)),
          )}
        </p>
      )}
      {slots.length > 0 && !ready && !unavailable && (
        <p className={radar.caption}>Chargement des images du satellite…</p>
      )}
      {ready && shown.length > 1 && shownSlot !== undefined && (
        <div className={radar.controls}>
          <button
            type="button"
            className={radar.play}
            onClick={() => loop.setPlaying(!loop.playing)}
            aria-pressed={loop.playing}
          >
            {loop.playing ? 'Pause' : 'Lecture'}
          </button>
          <input
            type="range"
            min={0}
            max={shown.length - 1}
            value={loop.index}
            onChange={(event) => loop.select(Number(event.target.value))}
            className={radar.slider}
            aria-label="Image du satellite"
            aria-valuetext={`${label}, observé`}
          />
          <p className={radar.frameLabel} aria-live="polite" data-provenance="observed">
            <span data-donnee>{label}</span> <span className={radar.observed}>observé</span>
          </p>
        </div>
      )}
      {slots.length > 0 && !unavailable && (
        <>
          {productId === 'infrared' ? (
            <p className={styles.scale}>
              <span>{`${formatTemperature(INFRARED_SCALE.coldest)}${NBSP}°C, blanc, très froid`}</span>
              <span className={styles.gradient} aria-hidden="true" />
              <span>{`+${INFRARED_SCALE.warmest}${NBSP}°C, noir, chaud`}</span>
            </p>
          ) : (
            <ul className={styles.swatches} aria-label="Légende des couleurs du type de nuage">
              {CLOUD_TYPE_LEGEND.map((entry) => (
                <li key={entry.color}>
                  <span
                    className={styles.chip}
                    style={{ background: entry.color }}
                    aria-hidden="true"
                  />
                  <span>{entry.label}</span>
                </li>
              ))}
            </ul>
          )}
          <p className={radar.caption}>
            {productId === 'infrared'
              ? 'Infrarouge à 10,5 µm : le satellite mesure la température de ce qu’il voit, de jour comme de nuit. Plus c’est blanc, plus le sommet est froid, donc haut : un nuage élevé et épais. Le gris moyen peut être un nuage bas, le sol ou la mer, que l’infrarouge distingue mal.'
              : 'Les couleurs combinent la hauteur, l’épaisseur et la nature (eau ou glace) des nuages. Légende d’après le guide EUMETRAIN d’EUMETSAT ; les teintes varient avec l’humidité de l’air. Produit de jour seulement.'}
          </p>
          <p className={radar.caption}>
            {`Image du satellite Meteosat (MTG, imageur FCI), EUMETSAT, sur 800 km de côté${
              ageMinutes === null || latestShown === undefined
                ? ''
                : ` ; dernière image de ${timeFormatter.format(new Date(latestShown.time))}, il y a ${ageMinutes} min`
            }. `}
            {withheld !== null && `${withheld} `}
            Le satellite voit le dessus des nuages, pas ce qu’il y a dessous : un voile de cirrus ne
            dit pas qu’il fera gris au sol. Données ouvertes, produit pouvant évoluer.
          </p>
        </>
      )}
    </div>
  );
}

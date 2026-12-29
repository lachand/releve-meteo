import L from 'leaflet';
import { BASE_TILES, TileHttpError, loadTileBlob } from '../pwa/tileCache';
import styles from './mapBase.module.css';
import { OSM_TILE_URL } from './tileSource';

/*
 * Fond de carte commun au radar et a la carte de prevision : tuiles
 * OpenStreetMap passees en gris sepia (encre claire sur papier, ou papier
 * de nuit en theme sombre), dans un volet a part pour que le filtre ne
 * touche jamais les couches de donnees posees par-dessus.
 *
 * Les tuiles regardees en ligne restent ensuite lisibles hors ligne et d'un
 * lancement a l'autre (sept jours sans retourner au reseau, voir
 * pwa/tileCache.ts). Deux voies, un seul cache (`meteo-fr-tiles-v1`) :
 * - un service worker controle la page : il garde les tuiles lui-meme
 *   (sw.ts, regle 7) et le calque est celui de Leaflet, inchange ;
 * - sinon (application Android : une WebView ou le service worker ne tourne
 *   pas, premiere visite, navigateur sans service worker), la page les garde
 *   elle-meme dans ce meme Cache Storage, par `PersistentTileLayer`.
 */

const OSM_ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const BASE_PANE = 'fond';

/** Un service worker controle-t-il la page ? Alors c'est lui qui lit et garde les tuiles (sw.ts, regle 7). */
function serviceWorkerKeepsTiles(): boolean {
  return typeof navigator !== 'undefined' && navigator.serviceWorker?.controller != null;
}

/** Donne l'image au navigateur tout seul, comme le calque ordinaire de Leaflet (`crossOrigin: true` compris). */
function loadDirectly(tile: HTMLImageElement, url: string, done: L.DoneCallback): void {
  tile.crossOrigin = '';
  tile.addEventListener('load', () => done(undefined, tile), { once: true });
  tile.addEventListener('error', () => done(new Error('tuile illisible'), tile), { once: true });
  tile.src = url;
}

/**
 * Calque de tuiles qui lit chacune dans le Cache Storage de la page avant le reseau, et la garde (pwa/tileCache.ts).
 * L'image est donnee a l'element `<img>` par une adresse `blob:` temporaire, rendue des qu'elle est chargee.
 *
 * Jamais pire qu'un calque ordinaire : quand la lecture par `fetch` elle-meme echoue (hors ligne sans copie, ou
 * une particularite de la plateforme que rien ici ne peut essayer, comme une WebView), le navigateur charge
 * l'image tout seul, comme avant. Quand le serveur a repondu par une erreur (404, 429, 5xx), on ne le sollicite
 * pas une seconde fois : l'element reste vide et Leaflet recoit l'erreur (evenement `tileerror`).
 */
export class PersistentTileLayer extends L.TileLayer {
  protected override createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('img');
    // Vide : les tuiles sont decoratives, un lecteur d'ecran les ignore (comme dans Leaflet).
    tile.alt = '';
    const url = this.getTileUrl(coords);
    loadTileBlob(url, BASE_TILES, { store: !serviceWorkerKeepsTiles() }).then(
      (blob) => {
        const objectUrl = URL.createObjectURL(blob);
        const release = (): void => URL.revokeObjectURL(objectUrl);
        tile.addEventListener(
          'load',
          () => {
            release();
            done(undefined, tile);
          },
          { once: true },
        );
        tile.addEventListener(
          'error',
          () => {
            release();
            done(new Error('tuile illisible'), tile);
          },
          { once: true },
        );
        tile.src = objectUrl;
      },
      (error: unknown) => {
        if (error instanceof TileHttpError) {
          done(error, tile);
          return;
        }
        loadDirectly(tile, url, done);
      },
    );
    return tile;
  }
}

export function addPaperBaseLayer(map: L.Map): L.TileLayer {
  const pane = map.getPane(BASE_PANE) ?? map.createPane(BASE_PANE);
  if (styles.fond !== undefined) {
    pane.classList.add(styles.fond);
  }
  // Sous les couches de tuiles de donnees (volet 'tilePane', z-index 200).
  pane.style.zIndex = '150';
  // crossOrigin : OSM envoie Access-Control-Allow-Origin: *. Sans cette
  // option, les tuiles arrivent en reponses opaques que le service worker
  // ne peut pas horodater (sw.ts, piege 1).
  const options: L.TileLayerOptions = {
    attribution: OSM_ATTRIBUTION,
    maxZoom: 19,
    crossOrigin: true,
    pane: BASE_PANE,
  };
  const keptByPage = typeof caches !== 'undefined' && !serviceWorkerKeepsTiles();
  const layer = keptByPage
    ? new PersistentTileLayer(OSM_TILE_URL, options)
    : L.tileLayer(OSM_TILE_URL, options);
  return layer.addTo(map);
}

/**
 * Detruit une carte. Leaflet 1.9 acheve une animation de zoom par une
 * minuterie de 250 ms liee au moment du zoom, qui s'execute meme apres
 * remove() et leve alors une erreur (volets detruits) : quitter l'onglet
 * pendant un zoom suffisait. La minuterie ne fait rien si la carte n'est
 * plus marquee « en train de zoomer ».
 */
export function removeMap(map: L.Map): void {
  (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
  map.remove();
}

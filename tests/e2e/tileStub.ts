import type { Page } from '@playwright/test';

// PNG transparent de 1x1 pixel.
const TRANSPARENT_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
// JPEG gris de 1x1 pixel : le satellite se demande en jpeg (images pleines, sans transparence).
const GRAY_JPEG_BASE64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/wAALCAABAAEBAREA/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/9oACAEBAAA/ACv/2Q==';

export interface TileStubOptions {
  /**
   * Instant de la derniere image du satellite (infrarouge et type de nuage), ISO UTC. Par defaut
   * 13 h 20, sept minutes avant l'instant fige des tests.
   */
  readonly satelliteLatest?: string;
}

/**
 * Intercepte les tuiles OSM/RainViewer avant toute navigation. OpenStreetMap
 * impose une politique explicite contre l'usage automatise repete de ses
 * tuiles (operations.osmfoundation.org/policies/tiles), constatee en
 * pratique pendant le developpement du Lot 6 : quelques verifications
 * manuelles suffisent a declencher des tuiles de repli cote serveur. La
 * carte radar se monte sur toute page ou une prevision se charge
 * (App.tsx) : sans ce repli, chaque execution de la suite e2e (et chaque
 * CI) martelerait tile.openstreetmap.org a chaque test. Verifiee
 * manuellement une fois en conditions reelles plutot que dans la suite
 * automatisee, cf. BACKLOG.md "Ecarts constates".
 */
export async function stubTileRequests(page: Page, options: TileStubOptions = {}): Promise<void> {
  const png = Buffer.from(TRANSPARENT_PNG_BASE64, 'base64');
  const jpeg = Buffer.from(GRAY_JPEG_BASE64, 'base64');
  const satelliteLatest = options.satelliteLatest ?? '2026-09-28T13:20:00Z';
  // RadarMap.tsx charge ces tuiles avec `crossOrigin: true` (commentaire du
  // composant : necessaire pour des reponses non opaques, cachables par le
  // service worker). Sans l'en-tete CORS ici aussi, le navigateur rejette
  // ces reponses bouchonnees comme il rejetterait une vraie reponse sans
  // Access-Control-Allow-Origin, ce qui journalise une erreur console.
  const corsHeaders = { 'access-control-allow-origin': '*' };
  await page.route('https://tile.openstreetmap.org/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: corsHeaders, body: png }),
  );
  await page.route('https://tilecache.rainviewer.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', headers: corsHeaders, body: png }),
  );
  await page.route('https://api.rainviewer.com/**', (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      headers: corsHeaders,
      body: JSON.stringify({
        host: 'https://tilecache.rainviewer.com',
        radar: { past: [{ time: 1700000000, path: '/v2/radar/stub' }] },
      }),
    }),
  );
  // EUMETView : foudre (une image toutes les 5 minutes) et satellite (toutes les 10). Capacites
  // avec une derniere image a l'instant fige des fixtures, puis des images de 1 pixel : png
  // transparent pour la foudre, jpeg pour le satellite.
  await page.route('https://view.eumetsat.int/**', (route) => {
    const url = route.request().url();
    if (url.includes('request=GetCapabilities')) {
      const lightning = url.includes('/li_afa/');
      const latest = lightning ? '2026-09-28T13:25:00Z' : satelliteLatest;
      const step = lightning ? 'PT5M' : 'PT10M';
      return route.fulfill({
        status: 200,
        contentType: 'text/xml',
        headers: corsHeaders,
        body: `<WMS_Capabilities><Dimension name="time" default="${latest}" units="ISO8601">2025-05-30T15:00:00.000Z/${latest.replace('Z', '.000Z')}/${step}</Dimension></WMS_Capabilities>`,
      });
    }
    return url.includes('format=image%2Fjpeg')
      ? route.fulfill({ status: 200, contentType: 'image/jpeg', headers: corsHeaders, body: jpeg })
      : route.fulfill({ status: 200, contentType: 'image/png', headers: corsHeaders, body: png });
  });
}

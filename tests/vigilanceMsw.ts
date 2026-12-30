import { HttpResponse, http } from 'msw';
import { VIGILANCE_BUCKET, bucketListing } from './fixtures/vigilance';

/*
 * Reponses MSW du bucket public de Meteo-France pour la vigilance : la liste d'un jour (un seul dossier de
 * bulletin, quel que soit le jour demande) et le bulletin national `document`. Les essais qui ne s'occupent
 * ni du choix du dossier ni de la liste (depot, veille, widget, application) n'en ecrivent pas d'autre ;
 * `src/data/clients/vigilance.test.ts` regarde, lui, chaque requete.
 */

/** Dossier de bulletin que rend la liste : 06 h a Paris en hiver. */
export const BULLETIN_FOLDER = '050004';

export interface VigilanceMswOptions {
  /** Compteurs incrementes a chaque requete, pour verifier ce qui part sur le reseau. */
  readonly counts?: { listings: number; documents: number };
  /** Statut du fichier de bulletin (defaut 200). */
  readonly documentStatus?: number;
}

export function vigilanceHandlers(document: unknown, options: VigilanceMswOptions = {}) {
  return [
    http.get(`${VIGILANCE_BUCKET}/`, ({ request }) => {
      if (options.counts !== undefined) {
        options.counts.listings += 1;
      }
      const prefix = new URL(request.url).searchParams.get('prefix') ?? '';
      return new HttpResponse(bucketListing(prefix, [BULLETIN_FOLDER]), {
        headers: { 'content-type': 'application/xml' },
      });
    }),
    http.get(`${VIGILANCE_BUCKET}/data/vigilance/*`, () => {
      if (options.counts !== undefined) {
        options.counts.documents += 1;
      }
      return options.documentStatus === undefined || options.documentStatus === 200
        ? HttpResponse.json(document as Record<string, unknown>)
        : new HttpResponse(null, { status: options.documentStatus });
    }),
  ];
}

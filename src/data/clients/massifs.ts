import type { Massif, MassifZone } from '../../domain/massif';
import { request } from './http';
import type { HttpResult } from './http';

/*
 * Les contours officiels des 35 massifs du bulletin d'avalanche (Meteo-France, Licence Ouverte 2.0), un
 * fichier statique genere par `scripts/generate-massifs.py` et servi avec l'application. Il n'est lu que
 * pour un lieu qui peut etre en massif (`mayBeInMassif`) : 150 ko que Paris ou Brest n'ont aucune raison de
 * telecharger. Une fois lu, le service worker le garde (rien d'autre a precacher).
 */

const MASSIFS_URL = '/data/massifs-bra.json';

const ZONES: ReadonlySet<unknown> = new Set<MassifZone>([
  'Alpes du Nord',
  'Alpes du Sud',
  'Corse',
  'Pyrénées',
]);

function isPoint(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === 2 &&
    typeof value[0] === 'number' &&
    Number.isFinite(value[0]) &&
    typeof value[1] === 'number' &&
    Number.isFinite(value[1])
  );
}

/** Un anneau ferme d'au moins trois points distincts : le dernier reprend le premier. */
function isRing(value: unknown): boolean {
  if (!Array.isArray(value) || value.length < 4 || !value.every(isPoint)) {
    return false;
  }
  const first = value[0] as readonly number[];
  const last = value[value.length - 1] as readonly number[];
  return first[0] === last[0] && first[1] === last[1];
}

function isMassif(value: unknown): value is Massif {
  if (typeof value !== 'object' || value === null) {
    return false;
  }
  const massif = value as Record<string, unknown>;
  return (
    typeof massif.id === 'number' &&
    Number.isInteger(massif.id) &&
    massif.id >= 1 &&
    massif.id <= 99 &&
    typeof massif.name === 'string' &&
    massif.name !== '' &&
    ZONES.has(massif.zone) &&
    Array.isArray(massif.rings) &&
    massif.rings.length > 0 &&
    massif.rings.every(isRing)
  );
}

/** Les massifs du fichier, ou un echec : un fichier a moitie lisible ne donne pas un massif a moitie fiable. */
function readMassifs(raw: unknown): HttpResult<readonly Massif[]> {
  const list = (raw as { massifs?: unknown } | null)?.massifs;
  if (!Array.isArray(list) || list.length === 0 || !list.every(isMassif)) {
    return { ok: false, failure: { kind: 'malformed', detail: 'fichier des massifs illisible' } };
  }
  const massifs = list as readonly Massif[];
  if (new Set(massifs.map((massif) => massif.id)).size !== massifs.length) {
    return { ok: false, failure: { kind: 'malformed', detail: 'fichier des massifs illisible' } };
  }
  return { ok: true, value: massifs };
}

let loaded: readonly Massif[] | null = null;
let inflight: Promise<HttpResult<readonly Massif[]>> | null = null;

/**
 * Les massifs, lus une seule fois. Un echec n'est pas garde : hors ligne a la premiere visite, la demande
 * suivante relit le fichier, au lieu de dire pour toute la session qu'il n'y a pas de massif ici.
 */
export function loadMassifs(): Promise<HttpResult<readonly Massif[]>> {
  if (loaded !== null) {
    return Promise.resolve({ ok: true, value: loaded });
  }
  inflight ??= request<unknown>(MASSIFS_URL, { retries: 1 }).then((result) => {
    inflight = null;
    const massifs = result.ok ? readMassifs(result.value) : result;
    if (massifs.ok) {
      loaded = massifs.value;
    }
    return massifs;
  });
  return inflight;
}

/** Oublie les massifs lus. Utilise par les tests. */
export function resetMassifsForTests(): void {
  loaded = null;
  inflight = null;
}

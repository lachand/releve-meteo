import type { ApkRelease } from '../data/clients/apkRelease';
import type { ApkVersion, PublishedApk, UpdateOffer } from '../domain/apkUpdate';
import { localIsoFromUtc } from '../domain/time';
import { formatDayMonth, formatHour, formatOneDecimal } from './format';

/*
 * Les phrases de la mise a jour de l'application Android : le bandeau, et le feuillet des reglages.
 * Rien ici n'est un chiffre meteo ; seulement des numeros de version, une taille et une heure d'envoi.
 */

/** « 0.1.14 (n° 14) » ; le numero seul quand Android ne donne pas de nom de version. */
export function versionLabel(version: ApkVersion): string {
  return version.name === String(version.code)
    ? `n°\u00a0${version.code}`
    : `${version.name} (n°\u00a0${version.code})`;
}

/** « 6,1 Mo » (espace insecable), ou null quand GitHub ne dit pas la taille. */
export function formatApkSize(bytes: number | null): string | null {
  return bytes === null ? null : `${formatOneDecimal(bytes / 1_000_000)}\u00a0Mo`;
}

/** « 28 decembre a 09h06 », heure de Paris, depuis un instant. */
function sentAt(utcMs: number): string {
  const iso = localIsoFromUtc(utcMs);
  return `${formatDayMonth(iso)} à ${formatHour(iso)}`;
}

/** La phrase du bandeau : la version publiee, et celle qu'on a. */
export function bannerSentence(installed: ApkVersion, newer: PublishedApk): string {
  return `Une nouvelle version de l’application est disponible : ${newer.version.name} (vous avez la ${installed.name}).`;
}

/** Ce que l'on sait de la version proposee : numero, commit, taille, heure d'envoi. */
export function availableDetail(newer: PublishedApk, release: ApkRelease): string {
  const parts = [versionLabel(newer.version)];
  if (newer.commit !== null) {
    parts.push(`commit ${newer.commit}`);
  }
  const size = formatApkSize(release.sizeBytes);
  if (size !== null) {
    parts.push(size);
  }
  if (release.uploadedAtUtcMs !== null) {
    parts.push(`envoyée le ${sentAt(release.uploadedAtUtcMs)}`);
  }
  return parts.join(', ');
}

export interface UpdateStatusInput {
  readonly status: 'idle' | 'checking' | 'ready' | 'error';
  readonly offer: UpdateOffer | null;
  readonly release: ApkRelease | null;
}

/**
 * La ligne d'etat du feuillet. Une publication sans version lisible n'est jamais presentee comme
 * « a jour » : on ne sait pas, et on le dit.
 */
export function statusSentence(input: UpdateStatusInput): string {
  const { offer, release } = input;
  if (offer === null || release === null) {
    return input.status === 'error'
      ? 'Vérification impossible : GitHub ne répond pas pour l’instant. Réessayez plus tard.'
      : 'Vérification en cours.';
  }
  if (offer.state === 'unknown') {
    return 'La publication ne dit pas sa version : rien n’est proposé.';
  }
  if (offer.state === 'current' || offer.newer === null) {
    return 'Aucune version plus récente n’est publiée.';
  }
  return `Version plus récente publiée : ${availableDetail(offer.newer, release)}.`;
}

/** « Derniere lecture de la publication : 28 decembre a 09h06. » ; la copie gardee est dite. */
export function checkedSentence(checkedAt: number | null, stale: boolean): string | null {
  if (checkedAt === null) {
    return null;
  }
  const base = `Dernière lecture de la publication : ${sentAt(checkedAt)}.`;
  return stale ? `${base} Copie gardée sur l’appareil : GitHub ne répond pas.` : base;
}

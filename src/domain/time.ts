import type { LocalIsoHour } from './types';

const TIME_ZONE = 'Europe/Paris';

const ZONE_FORMATTER = new Intl.DateTimeFormat('en-US', {
  timeZone: TIME_ZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

/** Offset Europe/Paris (minutes a l'est de UTC) pour un instant UTC donne. */
function offsetMinutesAt(utcMs: number): number {
  const parts = ZONE_FORMATTER.formatToParts(new Date(utcMs));
  const get = (type: string): number => {
    const part = parts.find((p) => p.type === type);
    // Chaque `type` demande ici correspond a une option de ZONE_FORMATTER :
    // formatToParts la retourne toujours. Filet de securite non atteignable
    // en pratique, exclu de la couverture plutot que simule par un test.
    /* v8 ignore next */
    return part === undefined ? 0 : Number(part.value);
  };
  const asIfUtc = Date.UTC(
    get('year'),
    get('month') - 1,
    get('day'),
    get('hour'),
    get('minute'),
    get('second'),
  );
  return (asIfUtc - utcMs) / (60 * 1000);
}

/**
 * Convertit une heure murale Europe/Paris (annee, mois, jour, heure, minute)
 * en instant UTC (epoch ms), independamment du fuseau horaire de la
 * machine d'execution. Necessaire car domain/ doit produire le meme
 * resultat quel que soit le serveur ou le navigateur qui l'execute.
 *
 * Resout l'ambiguite par une double approximation : le fuseau reel n'a que
 * des transitions d'une heure, donc deux iterations suffisent toujours a
 * converger.
 */
function zonedWallTimeToUtcMs(
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  const firstOffset = offsetMinutesAt(guess);
  const adjusted = guess - firstOffset * 60 * 1000;
  const secondOffset = offsetMinutesAt(adjusted);
  return secondOffset === firstOffset ? adjusted : guess - secondOffset * 60 * 1000;
}

function parseLocalIso(iso: LocalIsoHour): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(iso);
  if (match === null) {
    throw new Error(`Format d'instant local invalide: ${iso}`);
  }
  const [, year, month, day, hour, minute] = match as unknown as [
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  return zonedWallTimeToUtcMs(
    Number(year),
    Number(month),
    Number(day),
    Number(hour),
    Number(minute),
  );
}

/**
 * Difference en heures entre deux instants ISO locaux Europe/Paris,
 * tolerante au changement d'heure : le calcul passe par l'instant UTC reel
 * de chaque borne, pas par une simple soustraction d'heures murales.
 */
export function hoursBetween(from: LocalIsoHour, to: LocalIsoHour): number {
  return (parseLocalIso(to) - parseLocalIso(from)) / (60 * 60 * 1000);
}

/**
 * Echeance en heures entre l'instant now et un point de timeline local.
 * Negative si le point est passe. Utilise par modelCascade.ts, seul autre
 * module autorise a raisonner sur des echeances : toute l'arithmetique
 * passe malgre tout par ce fichier.
 */
export function leadHoursFrom(now: Date, point: LocalIsoHour): number {
  return (parseLocalIso(point) - now.getTime()) / (60 * 60 * 1000);
}

/**
 * Heure murale Europe/Paris ('YYYY-MM-DDTHH:mm') d'un instant UTC. Sert a
 * aligner des observations horodatees en UTC (stations) sur la timeline
 * locale des previsions.
 */
export function localIsoFromUtc(utcMs: number): LocalIsoHour {
  const parts = ZONE_FORMATTER.formatToParts(new Date(utcMs));
  const get = (type: string): string => {
    const part = parts.find((p) => p.type === type);
    // Meme garantie que dans offsetMinutesAt : chaque type demande est une
    // option du formateur, toujours present.
    /* v8 ignore next */
    return part === undefined ? '00' : part.value;
  };
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`;
}

/** Numero du jour civil d'une heure murale ('YYYY-MM-DDTHH:mm') : une date, pas un instant. */
function localDayNumber(iso: LocalIsoHour): number {
  const match = /^(\d{4})-(\d{2})-(\d{2})T\d{2}:\d{2}$/.exec(iso);
  if (match === null) {
    throw new Error(`Format d'instant local invalide: ${iso}`);
  }
  const [, year, month, day] = match as unknown as [string, string, string, string];
  return Math.round(Date.UTC(Number(year), Number(month) - 1, Number(day)) / (24 * 60 * 60 * 1000));
}

/**
 * Nombre de jours civils entre les dates de deux heures murales Europe/Paris : 0 le meme jour, 1 le
 * lendemain, quelle que soit l'heure (« demain 8 h » est a 18 h de « ce soir 14 h »). Le calcul porte
 * sur les dates : un jour de 23 h ou de 25 h (changement d'heure) compte pour un jour.
 */
export function calendarDaysBetween(from: LocalIsoHour, to: LocalIsoHour): number {
  return localDayNumber(to) - localDayNumber(from);
}

/**
 * L'heure murale de `days` jours civils plus tard, heure et minute conservees : un jour civil, pas
 * 24 heures (un changement d'heure ne decale donc rien). Ne passe pas par un instant : c'est une
 * date, comme `calendarDaysBetween`.
 */
export function addLocalDays(iso: LocalIsoHour, days: number): LocalIsoHour {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})$/.exec(iso);
  if (match === null) {
    throw new Error(`Format d'instant local invalide: ${iso}`);
  }
  const [, year, month, day, time] = match as unknown as [string, string, string, string, string];
  const shifted = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day) + days));
  return `${shifted.toISOString().slice(0, 10)}T${time}`;
}

/** Instant UTC (epoch ms) d'une heure murale locale Europe/Paris. */
export function utcMsFromLocalIso(iso: LocalIsoHour): number {
  return parseLocalIso(iso);
}

const PARIS_WALL = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Instant UTC (epoch ms) d'une heure murale de Paris ecrite `AAAA-MM-JJTHH:MM` ou `AAAA-MM-JJTHH:MM:SS`
 * (le format sans fuseau du bulletin d'avalanche), ou `null` si le texte n'a pas exactement cette forme
 * ou nomme un jour ou une heure qui n'existe pas (30 fevrier, 24 h). Un fuseau explicite (`Z`, `+01:00`)
 * n'est pas une heure murale : on ne le reinterprete pas.
 */
export function utcMsFromParisWall(text: string): number | null {
  const match = PARIS_WALL.exec(text);
  if (match === null) {
    return null;
  }
  const [year, month, day, hour, minute, second] = [
    Number(match[1]),
    Number(match[2]),
    Number(match[3]),
    Number(match[4]),
    Number(match[5]),
    Number(match[6] ?? '0'),
  ];
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (
    month < 1 ||
    month > 12 ||
    calendar.getUTCDate() !== day ||
    hour > 23 ||
    minute > 59 ||
    second > 59
  ) {
    return null;
  }
  // Les secondes s'ajoutent apres : `utcMsFromLocalIso` travaille a la minute.
  return (
    utcMsFromLocalIso(`${match[1]}-${match[2]}-${match[3]}T${match[4]}:${match[5]}`) + second * 1000
  );
}

/** Index du premier point de timeline egal ou posterieur a now. -1 si aucun. */
export function indexOfNow(timeline: readonly LocalIsoHour[], now: Date): number {
  const nowMs = now.getTime();
  for (const [i, point] of timeline.entries()) {
    if (parseLocalIso(point) >= nowMs) {
      return i;
    }
  }
  return -1;
}

/**
 * Detecte un saut d'offset UTC Europe/Paris dans la serie (passage heure
 * ete/hiver). Compare directement l'offset a chaque point plutot que
 * l'ecart d'heures entre points consecutifs : quand Open-Meteo omet
 * l'heure inexistante du printemps, l'ecart reel reste de 1h de part et
 * d'autre du saut, seul l'offset change.
 */
export function hasDstTransition(timeline: readonly LocalIsoHour[]): boolean {
  const [first, ...rest] = timeline;
  if (first === undefined) {
    return false;
  }
  const baseline = offsetMinutesAt(parseLocalIso(first));
  return rest.some((point) => offsetMinutesAt(parseLocalIso(point)) !== baseline);
}

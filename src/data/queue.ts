const pending = new Map<string, Promise<unknown>>();

/**
 * Deduplique les appels concurrents sur la meme cle : si une tache est deja
 * en vol pour cette cle, les appelants suivants recoivent la meme promesse
 * plutot que de declencher une nouvelle requete.
 */
export function enqueue<T>(key: string, task: () => Promise<T>): Promise<T> {
  const existing = pending.get(key);
  if (existing !== undefined) {
    return existing as Promise<T>;
  }
  const promise = task().finally(() => {
    pending.delete(key);
  });
  pending.set(key, promise);
  return promise;
}

export function pendingCount(): number {
  return pending.size;
}

/**
 * Un plafond de taches en vol. `run(tache)` la lance tout de suite s'il reste de la place, sinon la met
 * en file ; la file se vide dans l'ordre d'arrivee. La place est rendue (et la suivante lancee) avant
 * que l'appelant ne recoive le resultat. Une tache qui echoue, ou qui leve avant de rendre sa promesse,
 * rend sa place comme les autres, ne touche pas les suivantes, et rejette seulement SA promesse. Un
 * plafond qui n'est pas un nombre fini vaut un.
 */
export function createLimiter(limit: number): <T>(task: () => Promise<T>) => Promise<T> {
  const capacity = Number.isFinite(limit) ? Math.max(1, Math.floor(limit)) : 1;
  let running = 0;
  const waiting: (() => void)[] = [];

  const release = (): void => {
    running -= 1;
    waiting.shift()?.();
  };

  return <T>(task: () => Promise<T>): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      const start = (): void => {
        running += 1;
        let promise: Promise<T>;
        try {
          promise = task();
        } catch (error) {
          release();
          reject(error);
          return;
        }
        promise.then(
          (value) => {
            release();
            resolve(value);
          },
          (error: unknown) => {
            release();
            reject(error);
          },
        );
      };
      if (running < capacity) {
        start();
      } else {
        waiting.push(start);
      }
    });
}

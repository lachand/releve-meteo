import { describe, expect, it } from 'vitest';
import { createLimiter, enqueue, pendingCount } from './queue';

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (error: unknown) => void;
} {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('enqueue', () => {
  it("ne declenche qu'une seule tache pour deux appels concurrents sur la meme cle", async () => {
    let calls = 0;
    const { promise, resolve } = deferred<string>();
    const task = () => {
      calls += 1;
      return promise;
    };

    const first = enqueue('key', task);
    const second = enqueue('key', task);
    resolve('valeur');

    await expect(first).resolves.toBe('valeur');
    await expect(second).resolves.toBe('valeur');
    expect(calls).toBe(1);
  });

  it('declenche une tache par cle sur des cles differentes', async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
      return calls;
    };
    await Promise.all([enqueue('a', task), enqueue('b', task)]);
    expect(calls).toBe(2);
  });

  it('retire la cle une fois la tache reglee, une nouvelle tache demarre ensuite', async () => {
    let calls = 0;
    const task = async () => {
      calls += 1;
      return calls;
    };
    await enqueue('key', task);
    expect(pendingCount()).toBe(0);
    await enqueue('key', task);
    expect(calls).toBe(2);
  });

  it('retire aussi la cle quand la tache echoue, sans empoisonner les appels suivants', async () => {
    const failing = enqueue('key', () => Promise.reject(new Error('echec reseau')));
    await expect(failing).rejects.toThrow('echec reseau');
    expect(pendingCount()).toBe(0);

    const succeeding = enqueue('key', () => Promise.resolve('ok'));
    await expect(succeeding).resolves.toBe('ok');
  });

  it('pendingCount reflete les taches en vol', async () => {
    expect(pendingCount()).toBe(0);
    const { promise, resolve } = deferred<void>();
    const inFlight = enqueue('key', () => promise);
    expect(pendingCount()).toBe(1);
    resolve();
    await inFlight;
    expect(pendingCount()).toBe(0);
  });
});

describe('createLimiter', () => {
  /** Une tache dont on regle l'issue a la main, et qui compte combien tournent en meme temps. */
  function probe() {
    const state = { running: 0, peak: 0, started: [] as string[] };
    const task = (name: string) => {
      const gate = deferred<string>();
      return {
        gate,
        run: () => {
          state.started.push(name);
          state.running += 1;
          state.peak = Math.max(state.peak, state.running);
          return gate.promise.finally(() => {
            state.running -= 1;
          });
        },
      };
    };
    return { state, task };
  }

  it('lance tout de suite ce qui tient sous le plafond, et met le reste en file', async () => {
    const limit = createLimiter(2);
    const { state, task } = probe();
    const [a, b, c] = [task('a'), task('b'), task('c')];
    const results = [limit(a.run), limit(b.run), limit(c.run)];
    expect(state.started).toEqual(['a', 'b']);
    a.gate.resolve('A');
    await results[0];
    // La place libre est prise par la suivante, dans l'ordre d'arrivee.
    expect(state.started).toEqual(['a', 'b', 'c']);
    b.gate.resolve('B');
    c.gate.resolve('C');
    expect(await Promise.all(results)).toEqual(['A', 'B', 'C']);
    expect(state.peak).toBe(2);
  });

  it('ne depasse jamais le plafond, quel que soit le nombre de taches', async () => {
    const limit = createLimiter(4);
    const { state, task } = probe();
    const tasks = Array.from({ length: 11 }, (_, index) => task(String(index)));
    const results = tasks.map((entry) => limit(entry.run));
    expect(state.started).toHaveLength(4);
    for (const entry of tasks) {
      entry.gate.resolve('ok');
      await Promise.resolve();
    }
    await Promise.all(results);
    expect(state.started).toHaveLength(11);
    expect(state.peak).toBe(4);
  });

  it('une tache qui echoue libere sa place et laisse les autres aller a leur terme', async () => {
    const limit = createLimiter(1);
    const { task } = probe();
    const [bad, good] = [task('bad'), task('good')];
    const failing = limit(bad.run);
    const following = limit(good.run);
    bad.gate.reject(new Error('reseau'));
    await expect(failing).rejects.toThrow('reseau');
    good.gate.resolve('suite');
    await expect(following).resolves.toBe('suite');
  });

  it('une tache qui leve avant de rendre sa promesse est un echec comme un autre', async () => {
    const limit = createLimiter(1);
    const throwing = limit(() => {
      throw new Error('leve tout de suite');
    });
    await expect(throwing).rejects.toThrow('leve tout de suite');
    await expect(limit(() => Promise.resolve('suite'))).resolves.toBe('suite');
  });

  it('un plafond inferieur a un vaut un : les taches passent une a une', async () => {
    const limit = createLimiter(0);
    const { state, task } = probe();
    const [a, b] = [task('a'), task('b')];
    const results = [limit(a.run), limit(b.run)];
    expect(state.started).toEqual(['a']);
    a.gate.resolve('A');
    await results[0];
    b.gate.resolve('B');
    await results[1];
    expect(state.peak).toBe(1);
  });

  it('un plafond qui n est pas un nombre fini vaut aussi un, sans bloquer personne', async () => {
    const limit = createLimiter(Number.NaN);
    await expect(limit(() => Promise.resolve('seule'))).resolves.toBe('seule');
    await expect(limit(() => Promise.resolve('suivante'))).resolves.toBe('suivante');
  });
});

// Partage par les essais qui gardent des tuiles (src/pwa/tileCache.test.ts, src/ui/mapBase.test.ts).
/*
 * Un Cache Storage en memoire : assez fidele pour ce que le module en fait (open, match, put, keys, delete),
 * sans navigateur. Les cles sont les adresses ; `match` rend une copie, comme le vrai.
 */
export class FakeCache {
  readonly entries = new Map<string, Response>();
  failPut = false;
  puts = 0;

  private static urlOf(request: Request | string): string {
    return typeof request === 'string' ? request : request.url;
  }

  async match(request: Request | string): Promise<Response | undefined> {
    return this.entries.get(FakeCache.urlOf(request))?.clone();
  }

  async put(request: Request | string, response: Response): Promise<void> {
    if (this.failPut) {
      throw new DOMException('quota', 'QuotaExceededError');
    }
    this.puts += 1;
    // Une cle deja presente est remplacee et passe en dernier, comme dans un vrai Cache Storage.
    const key = FakeCache.urlOf(request);
    this.entries.delete(key);
    this.entries.set(key, response);
  }

  async keys(): Promise<Request[]> {
    return [...this.entries.keys()].map((url) => new Request(url));
  }

  async delete(request: Request | string): Promise<boolean> {
    return this.entries.delete(FakeCache.urlOf(request));
  }
}

export class FakeCacheStorage {
  readonly stores = new Map<string, FakeCache>();
  refuseOpen = false;

  async open(name: string): Promise<FakeCache> {
    if (this.refuseOpen) {
      throw new DOMException('refus', 'SecurityError');
    }
    let store = this.stores.get(name);
    if (store === undefined) {
      store = new FakeCache();
      this.stores.set(name, store);
    }
    return store;
  }

  store(name: string): FakeCache {
    const store = this.stores.get(name);
    if (store === undefined) {
      throw new Error(`cache absent : ${name}`);
    }
    return store;
  }
}

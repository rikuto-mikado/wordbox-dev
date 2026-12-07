/**
 * On-demand static JSON chunk loader with in-memory caching.
 *
 * - Startup fetches only the lightweight manifest.
 * - Section chunks (~100 words, ~20KB gzipped) are fetched on demand, de-duplicated
 *   while in flight, and cached for the lifetime of the page.
 * - Failed requests are evicted so the next call retries cleanly.
 */
import {
  DATA_SCHEMA_VERSION,
  type Manifest,
  type ManifestSection,
  type SectionChunk,
  type WordEntry,
} from "@/types";

export type WordDataErrorKind = "network" | "http" | "schema" | "unknown-section";

export class WordDataError extends Error {
  readonly kind: WordDataErrorKind;
  constructor(kind: WordDataErrorKind, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "WordDataError";
    this.kind = kind;
  }
}

export interface WordLoader {
  getManifest(): Promise<Manifest>;
  /** Synchronous access to an already-loaded manifest (null if not yet loaded). */
  peekManifest(): Manifest | null;
  getSection(sectionId: string): Promise<WordEntry[]>;
  /** Synchronous access to an already-loaded section (null if not yet loaded). */
  peekSection(sectionId: string): WordEntry[] | null;
  getSections(sectionIds: readonly string[]): Promise<WordEntry[]>;
  /** Warm the cache without awaiting; errors are swallowed (they resurface on real use). */
  prefetchSection(sectionId: string): void;
  getWord(wordId: string): WordEntry | null;
}

export interface WordLoaderOptions {
  /** Root URL that contains manifest.json and sections/. */
  baseUrl: string;
  fetchFn?: typeof fetch;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function assertManifest(data: unknown): asserts data is Manifest {
  if (
    !isRecord(data) ||
    data["schemaVersion"] !== DATA_SCHEMA_VERSION ||
    typeof data["datasetVersion"] !== "string" ||
    !Array.isArray(data["sections"]) ||
    !Array.isArray(data["tracks"])
  ) {
    throw new WordDataError("schema", "Manifest is missing or has an unsupported schema version.");
  }
}

function assertChunk(data: unknown, sectionId: string): asserts data is SectionChunk {
  if (
    !isRecord(data) ||
    data["schemaVersion"] !== DATA_SCHEMA_VERSION ||
    data["sectionId"] !== sectionId ||
    !Array.isArray(data["words"])
  ) {
    throw new WordDataError("schema", `Section ${sectionId} has an unexpected format.`);
  }
}

export function createWordLoader({ baseUrl, fetchFn }: WordLoaderOptions): WordLoader {
  const root = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  const doFetch = fetchFn ?? ((input, init) => fetch(input, init));

  let manifestPromise: Promise<Manifest> | null = null;
  let manifest: Manifest | null = null;
  const sectionPromises = new Map<string, Promise<WordEntry[]>>();
  const sections = new Map<string, WordEntry[]>();
  const wordIndex = new Map<string, WordEntry>();

  async function fetchJson(path: string, cacheKey?: string): Promise<unknown> {
    const url = cacheKey ? `${root}${path}?v=${encodeURIComponent(cacheKey)}` : `${root}${path}`;
    let res: Response;
    try {
      res = await doFetch(url, { credentials: "same-origin" });
    } catch (cause) {
      throw new WordDataError("network", "Could not reach the word data. Check your connection.", { cause });
    }
    if (!res.ok) throw new WordDataError("http", `Failed to load ${path} (HTTP ${res.status}).`);
    try {
      return await res.json();
    } catch (cause) {
      throw new WordDataError("schema", `${path} is not valid JSON.`, { cause });
    }
  }

  function getManifest(): Promise<Manifest> {
    if (!manifestPromise) {
      manifestPromise = fetchJson("manifest.json").then(
        (data) => {
          assertManifest(data);
          manifest = data;
          return data;
        },
        (err: unknown) => {
          manifestPromise = null;
          throw err;
        },
      );
    }
    return manifestPromise;
  }

  function findSection(m: Manifest, sectionId: string): ManifestSection {
    const meta = m.sections.find((s) => s.id === sectionId);
    if (!meta) throw new WordDataError("unknown-section", `Unknown section "${sectionId}".`);
    return meta;
  }

  function getSection(sectionId: string): Promise<WordEntry[]> {
    const cached = sections.get(sectionId);
    if (cached) return Promise.resolve(cached);
    let pending = sectionPromises.get(sectionId);
    if (!pending) {
      pending = getManifest()
        .then((m) => {
          const meta = findSection(m, sectionId);
          // The content hash busts HTTP caches whenever the section changes.
          return fetchJson(meta.path, meta.hash);
        })
        .then((data) => {
          assertChunk(data, sectionId);
          const words = Object.freeze([...data.words]) as WordEntry[];
          sections.set(sectionId, words);
          for (const w of words) wordIndex.set(w.id, w);
          return words;
        })
        .finally(() => {
          sectionPromises.delete(sectionId);
        });
      sectionPromises.set(sectionId, pending);
    }
    return pending;
  }

  return {
    getManifest,
    peekManifest: () => manifest,
    getSection,
    peekSection: (id) => sections.get(id) ?? null,
    async getSections(ids) {
      const lists = await Promise.all(ids.map(getSection));
      return lists.flat();
    },
    prefetchSection(id) {
      getSection(id).catch(() => undefined);
    },
    getWord: (id) => wordIndex.get(id) ?? null,
  };
}

/** App-wide singleton rooted at the deployed base path. */
export const wordLoader: WordLoader = createWordLoader({
  baseUrl: `${import.meta.env.BASE_URL}data/`,
});

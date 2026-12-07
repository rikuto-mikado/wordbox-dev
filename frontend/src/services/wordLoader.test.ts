import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { DATA_SCHEMA_VERSION } from "@/types";
import { createWordLoader, WordDataError } from "./wordLoader";

const DATA_DIR = fileURLToPath(new URL("../../public/data/", import.meta.url));

/** Serves the real compiled chunks from public/data. */
function fileFetch(failures: Record<string, number> = {}) {
  const calls: string[] = [];
  const fn = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const path = url.replace(/^\/data\//, "").replace(/\?.*$/, "");
    if ((failures[path] ?? 0) > 0) {
      failures[path] = (failures[path] ?? 0) - 1;
      throw new TypeError("network down");
    }
    try {
      return new Response(readFileSync(DATA_DIR + path, "utf-8"), { status: 200 });
    } catch {
      return new Response("not found", { status: 404 });
    }
  });
  return { fn: fn as unknown as typeof fetch, calls };
}

describe("wordLoader", () => {
  it("loads the manifest once and sections on demand with de-duplication", async () => {
    const { fn, calls } = fileFetch();
    const loader = createWordLoader({ baseUrl: "/data", fetchFn: fn });
    expect(loader.peekManifest()).toBeNull();

    const manifest = await loader.getManifest();
    expect(manifest.totalWords).toBe(manifest.sections.reduce((n, sec) => n + sec.wordCount, 0));
    expect(calls).toEqual(["/data/manifest.json"]);

    const [a, b] = await Promise.all([loader.getSection("sec-001"), loader.getSection("sec-001")]);
    expect(a).toBe(b);
    expect(a).toHaveLength(100);
    expect(calls.filter((c) => c.includes("sec-001"))).toHaveLength(1);
    expect(calls[1]).toMatch(/sections\/sec-001\.json\?v=[0-9a-f]{12}$/);

    expect(loader.peekSection("sec-001")).toBe(a);
    expect(loader.getWord("wb-0001")?.word).toBe("analyse");
  });

  it("rejects unknown sections with a typed error", async () => {
    const loader = createWordLoader({ baseUrl: "/data", fetchFn: fileFetch().fn });
    await expect(loader.getSection("sec-999")).rejects.toMatchObject({ kind: "unknown-section" });
  });

  it("evicts failed requests so the next call retries", async () => {
    const { fn } = fileFetch({ "manifest.json": 1 });
    const loader = createWordLoader({ baseUrl: "/data", fetchFn: fn });
    const err = await loader.getManifest().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(WordDataError);
    expect((err as WordDataError).kind).toBe("network");
    await expect(loader.getManifest()).resolves.toMatchObject({ schemaVersion: DATA_SCHEMA_VERSION });
  });
});

describe("compiled dataset invariants", () => {
  it("every section matches its manifest entry, with game-safe coreJa and honest enrichment", async () => {
    const loader = createWordLoader({ baseUrl: "/data", fetchFn: fileFetch().fn });
    const manifest = await loader.getManifest();
    expect(manifest.enrichedWords).toBeGreaterThan(0);
    for (const sec of manifest.sections) {
      const words = await loader.getSection(sec.id);
      expect(words).toHaveLength(sec.wordCount);
      expect(words.filter((w) => w.enriched)).toHaveLength(sec.enrichedCount);
      for (const u of sec.units) {
        expect(words.filter((w) => w.unit === u.unit)).toHaveLength(u.wordCount);
        expect(words.filter((w) => w.unit === u.unit && w.enriched)).toHaveLength(u.enrichedCount);
      }
      for (const w of words) {
        expect(w.sectionId).toBe(sec.id);
        expect(w.coreJa.length).toBeGreaterThan(0);
        expect(w.coreJa.length).toBeLessThanOrEqual(12);
        expect(w.senses[0]?.pos).toBe(w.primaryPos);
        if (w.enriched) {
          expect(w.paraphrases.length).toBeGreaterThanOrEqual(2);
          expect(w.collocations.length).toBeGreaterThanOrEqual(2);
          expect(w.examples.length).toBeGreaterThanOrEqual(1);
        }
      }
    }
  });
});

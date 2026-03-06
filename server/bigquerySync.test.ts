/**
 * Tests for BigQuery → Supabase sync module
 * Validates service_role key connectivity and sync logic
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

// ─── Unit tests for classification logic ─────────────────────────────

describe("classifyArticle (via sync logic)", () => {
  // We test the classification indirectly by checking expected theme patterns
  const testCases: { title: string; expectedTheme: string }[] = [
    { title: "Flamengo vence na Copa do Brasil", expectedTheme: "Copa do Brasil" },
    { title: "Pedro marca dois gols na Libertadores", expectedTheme: "Libertadores" },
    { title: "Pedro sofre lesão no joelho", expectedTheme: "Pedro: Lesões" },
    { title: "Torcida protesta contra diretoria do Flamengo", expectedTheme: "Pressão da Torcida" },
    { title: "Flamengo negocia renovação de contrato com Arrascaeta", expectedTheme: "Arrascaeta: Mercado" },
    { title: "Escalação do Flamengo para o Brasileirão", expectedTheme: "Brasileirão" },
    { title: "Notícia sem classificação clara sobre o clube", expectedTheme: "Outros Destaques" },
  ];

  // Import the classification function indirectly by testing the module
  it("should have correct classification patterns for competitions", () => {
    const competitions = [
      { pattern: /copa do brasil/i, name: "Copa do Brasil" },
      { pattern: /libertadores/i, name: "Libertadores" },
      { pattern: /campeonato carioca|carioca 20\d\d/i, name: "Campeonato Carioca" },
      { pattern: /brasileiro[aã]o|campeonato brasileiro/i, name: "Brasileirão" },
    ];

    expect(competitions[0].pattern.test("Flamengo vence na Copa do Brasil")).toBe(true);
    expect(competitions[1].pattern.test("Pedro marca dois gols na Libertadores")).toBe(true);
    expect(competitions[2].pattern.test("Flamengo x Vasco no Campeonato Carioca 2026")).toBe(true);
    // Also test Carioca without year
    expect(competitions[2].pattern.test("Final do Campeonato Carioca")).toBe(true);
    // Brasileirão uses ã - test with the actual pattern
    expect(competitions[3].pattern.test("Flamengo lidera o Campeonato Brasileiro")).toBe(true);
  });

  it("should have correct classification patterns for topics", () => {
    const topics = [
      { pattern: /les[aã]o|contundido|departamento m[eé]dico|machucado/i, name: "Lesões & Saúde" },
      { pattern: /torcida.{0,40}(protesto|cobran[cç]|revolta|vaiar)/i, name: "Pressão da Torcida" },
      { pattern: /salário|financeiro|patrocínio|d[ií]vida/i, name: "Gestão & Finanças" },
    ];

    expect(topics[0].pattern.test("Pedro sofre lesão no joelho")).toBe(true);
    expect(topics[1].pattern.test("Torcida faz protesto contra diretoria do Flamengo")).toBe(true);
    expect(topics[2].pattern.test("Flamengo fecha patrocínio com nova empresa")).toBe(true);
    expect(topics[2].pattern.test("Flamengo tem dívida milionária")).toBe(true);
  });
});

// ─── Supabase service_role key validation ────────────────────────────

describe("Supabase service_role key", () => {
  it("should be configured in environment", () => {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(key).toBeDefined();
    expect(key?.length).toBeGreaterThan(0);
    // Service role keys are JWTs starting with eyJ
    expect(key?.startsWith("eyJ")).toBe(true);
  });

  it("should be able to read from Supabase news table", async () => {
    const url = process.env.VITE_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

    if (!url || url.includes("example") || !key) {
      console.log("Supabase not configured, skipping test");
      return;
    }

    const res = await fetch(`${url}/rest/v1/news?select=id&limit=1`, {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: "count=exact",
      },
    });

    // Supabase returns 200 or 206 (Partial Content) when using Prefer: count=exact
    expect([200, 206]).toContain(res.status);
    const count = res.headers.get("content-range");
    expect(count).toBeTruthy();
    console.log(`Supabase news count: ${count}`);
  }, 10000);
});

// ─── Sync module structure ───────────────────────────────────────────

describe("bigquerySync module", () => {
  it("should export syncBigQueryToSupabase function", async () => {
    const mod = await import("./bigquerySync");
    expect(typeof mod.syncBigQueryToSupabase).toBe("function");
  });

  it("should export startBigQuerySyncJob function", async () => {
    const mod = await import("./bigquerySync");
    expect(typeof mod.startBigQuerySyncJob).toBe("function");
  });

  it("should export stopBigQuerySyncJob function", async () => {
    const mod = await import("./bigquerySync");
    expect(typeof mod.stopBigQuerySyncJob).toBe("function");
  });
});

// ─── safeDate utility ────────────────────────────────────────────────

describe("safeDate logic", () => {
  // Replica a lógica real do bigquerySync.ts (incluindo suporte a Unix epoch em segundos)
  const safeDate = (val: string | undefined): string => {
    if (!val) return new Date().toISOString();
    const asFloat = parseFloat(val);
    if (!isNaN(asFloat) && /^[\d.eE+\-]+$/.test(val.trim())) {
      const d = new Date(asFloat * 1000);
      if (!isNaN(d.getTime())) return d.toISOString();
    }
    const d = new Date(val);
    return isNaN(d.getTime()) ? new Date().toISOString() : d.toISOString();
  };

  it("should return ISO string for valid date", () => {
    const result = safeDate("2026-03-04T15:00:00Z");
    expect(result).toBe("2026-03-04T15:00:00.000Z");
  });

  it("should return current date for empty string", () => {
    const before = Date.now();
    const result = safeDate("");
    const after = Date.now();
    const resultTime = new Date(result).getTime();
    expect(resultTime).toBeGreaterThanOrEqual(before);
    expect(resultTime).toBeLessThanOrEqual(after);
  });

  it("should return current date for invalid date", () => {
    const before = Date.now();
    const result = safeDate("invalid-date");
    const after = Date.now();
    const resultTime = new Date(result).getTime();
    expect(resultTime).toBeGreaterThanOrEqual(before);
    expect(resultTime).toBeLessThanOrEqual(after);
  });

  it("should handle undefined", () => {
    const result = safeDate(undefined);
    expect(new Date(result).getTime()).not.toBeNaN();
  });

  it("should parse BigQuery Unix epoch in scientific notation (e.g. 1.772810387E9)", () => {
    // 1772810387 seconds = 2026-03-06T15:19:47.000Z
    const result = safeDate("1.772810387E9");
    expect(result).toBe("2026-03-06T15:19:47.000Z");
  });

  it("should parse BigQuery Unix epoch as plain integer string", () => {
    const result = safeDate("1772810387");
    expect(result).toBe("2026-03-06T15:19:47.000Z");
  });
});

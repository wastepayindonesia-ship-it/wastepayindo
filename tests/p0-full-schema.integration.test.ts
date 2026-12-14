/**
 * Diagnostik: replay skema hasil translasi pada cluster disposable.
 *
 *   WASTEPAY_RLS_TEST=1 npx vitest run tests/p0-full-schema.integration.test.ts
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestCluster, type TestCluster } from "./helpers/pg-test-cluster";
import {
  createDatabaseWithSchema,
  describeSchema,
  SCHEMA_DERIVED,
  SCHEMA_DERIVED_FKS,
} from "./helpers/canonical-schema";

const ENABLED = process.env.WASTEPAY_RLS_TEST === "1";

let cluster: TestCluster;

describe.skipIf(!ENABLED)("P0 full schema replay", () => {
  beforeAll(async () => {
    cluster = await startTestCluster();
  }, 120_000);

  afterAll(async () => {
    if (cluster) await cluster.stop();
  });

  it("replay seluruh migrasi repo (translasi SQLite + native PG)", async () => {
    const result = await createDatabaseWithSchema(
      cluster,
      "full_schema",
      "tests/fixtures/schema-derived-tables.generated.sql",
      ["tests/fixtures/canonical-schema-pg.generated.sql", SCHEMA_DERIVED_FKS]
    );

    if (result.failed.length > 0) {
      console.error("GAGAL:", result.failed);
    }
    expect(result.failed).toEqual([]);

    const schema = await describeSchema(cluster, "full_schema");
    console.log("TABEL:", schema.tables.length, "KOLOM:", schema.columnCount);
    console.log(schema.tables.join(", "));

    expect(schema.tables.length).toBeGreaterThan(0);
  }, 180_000);
});

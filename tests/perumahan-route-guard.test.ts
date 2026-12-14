import { describe, expect, it } from "vitest";
import { resolveRequiredApiRole } from "../src/proxy";

/**
 * Regresi P0-10.
 *
 * `POST /api/perumahan/{id}/unit` pernah selalu ditolak 403 oleh proxy karena
 * `API_ROLE_MAP` hanya mendaftarkan `GET:/api/perumahan/` dan
 * `PUT:/api/perumahan/`. Handler-nya lengkap dan test lamanya hijau karena
 * test memanggil handler langsung, bukan lewat pencocokan rute proxy.
 *
 * Test ini mengunci kontrak resolusi rute agar celah yang sama tidak kembali.
 */
describe("proxy: resolusi role API perumahan", () => {
  it("mendaftarkan seluruh method yang dipakai route perumahan", () => {
    expect(resolveRequiredApiRole("GET", "/api/perumahan")).toBe(10);
    expect(resolveRequiredApiRole("POST", "/api/perumahan")).toBe(50);
    expect(resolveRequiredApiRole("GET", "/api/perumahan/5")).toBe(10);
    expect(resolveRequiredApiRole("PUT", "/api/perumahan/5")).toBe(50);
    expect(resolveRequiredApiRole("GET", "/api/perumahan/5/unit")).toBe(10);
    // Inti regresi: POST pada sub-path bertingkat harus ter-resolve, bukan null.
    expect(resolveRequiredApiRole("POST", "/api/perumahan/5/unit")).toBe(50);
  });

  it("POST unit menuntut level admin, bukan petugas", () => {
    const level = resolveRequiredApiRole("POST", "/api/perumahan/12/unit");
    expect(level).toBe(50);
    expect(level).toBeGreaterThan(resolveRequiredApiRole("GET", "/api/perumahan/12/unit")!);
  });

  it("method yang memang belum diimplementasikan tetap fail-closed (null)", () => {
    expect(resolveRequiredApiRole("DELETE", "/api/perumahan/5")).toBeNull();
    expect(resolveRequiredApiRole("PATCH", "/api/perumahan/5/unit")).toBeNull();
  });

  it("tidak membuka rute lain secara tidak sengaja lewat prefix perumahan", () => {
    // Prefix `/api/perumahan/` tidak boleh cocok dengan path yang hanya mirip.
    expect(resolveRequiredApiRole("GET", "/api/perumahanku")).toBeNull();
    expect(resolveRequiredApiRole("POST", "/api/perumahanku/1/unit")).toBeNull();
  });

  it("rute perumahan tetap butuh sesi (bukan rute publik)", () => {
    // Semua level > 0 berarti wajib melewati pemeriksaan peran, bukan publik.
    for (const [method, path] of [
      ["GET", "/api/perumahan"],
      ["POST", "/api/perumahan"],
      ["GET", "/api/perumahan/1"],
      ["PUT", "/api/perumahan/1"],
      ["GET", "/api/perumahan/1/unit"],
      ["POST", "/api/perumahan/1/unit"],
    ] as const) {
      const level = resolveRequiredApiRole(method, path);
      expect(level, `${method} ${path}`).not.toBeNull();
      expect(level!, `${method} ${path}`).toBeGreaterThanOrEqual(10);
    }
  });
});

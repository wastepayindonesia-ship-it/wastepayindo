import { beforeEach, describe, expect, it, vi } from "vitest";
import { existsSync } from "node:fs";
import { join } from "node:path";

vi.mock("../src/lib/auth", () => ({
  getSession: vi.fn(),
}));

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    user: {
      findUnique: vi.fn(),
    },
    tenantMembership: {
      findUnique: vi.fn(),
    },
    pengaturan: {
      findMany: vi.fn(),
      upsert: vi.fn(),
    },
    pelanggan: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock("../src/lib/server/wa-bot-service", () => ({
  processIncomingWaMessage: vi.fn(),
}));

vi.mock("../src/lib/wa", () => ({
  kirimWhatsApp: vi.fn(),
}));

vi.mock("../src/lib/rate-limit", () => ({
  allowAttempt: vi.fn(async () => true),
}));

import { getSession } from "../src/lib/auth";
import { prisma } from "../src/lib/prisma";
import { processIncomingWaMessage } from "../src/lib/server/wa-bot-service";
import { kirimWhatsApp } from "../src/lib/wa";
import { GET as getTemplates, POST as postTemplates } from "../src/app/api/pengaturan/template-pesan/route";
import { GET as webhookGet, POST as webhookPost } from "../src/app/api/publik/wa-webhook/route";
import {
  clearTakeoverStateForTest,
  isWaAutoReplyEnabled,
  setTakeover,
} from "../src/lib/server/wa-takeover-service";

describe("WhatsApp Security & Auto-Reply Stop Fixes", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.unstubAllEnvs();
    clearTakeoverStateForTest();
  });

  describe("/api/pengaturan/template-pesan authorization & validation", () => {
    it("rejects unauthenticated GET and POST with 401", async () => {
      vi.mocked(getSession).mockResolvedValue(null);

      const getRes = await getTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan")
      );
      expect(getRes.status).toBe(401);

      const postRes = await postTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ WA_TEMPLATE_TAGIHAN_BARU: "Test" }),
        })
      );
      expect(postRes.status).toBe(401);
      expect(prisma.pengaturan.findMany).not.toHaveBeenCalled();
      expect(prisma.pengaturan.upsert).not.toHaveBeenCalled();
    });

    it("rejects non-admin roles (e.g. kasir) with 403", async () => {
      vi.mocked(getSession).mockResolvedValue({
        id: 2,
        email: "kasir@test.invalid",
        nama: "Kasir",
        role: "kasir",
      });

      const getRes = await getTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan")
      );
      expect(getRes.status).toBe(403);

      const postRes = await postTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ WA_TEMPLATE_TAGIHAN_BARU: "Test" }),
        })
      );
      expect(postRes.status).toBe(403);
    });

    it("allows admin GET and valid POST, rejecting invalid payload with 400", async () => {
      vi.mocked(getSession).mockResolvedValue({
        id: 1,
        email: "admin@test.invalid",
        nama: "Admin",
        role: "admin",
      });
      vi.mocked(prisma.user.findUnique).mockResolvedValue({
        id: 1,
        tenantId: "tenant-pilot-upsheru",
        role: "admin",
        aktif: true,
      } as never);
      vi.mocked(prisma.pengaturan.findMany).mockResolvedValue([
        { key: "WA_TEMPLATE_TAGIHAN_BARU", value: "Halo [NAMA]" } as never,
      ]);

      const getReq = new Request("https://test.invalid/api/pengaturan/template-pesan", {
        headers: { authorization: "Bearer test-token" },
      });
      const getRes = await getTemplates(getReq);
      expect(getRes.status).toBe(200);
      expect(getSession).toHaveBeenCalledWith(getReq);
      expect(await getRes.json()).toEqual({ WA_TEMPLATE_TAGIHAN_BARU: "Halo [NAMA]" });

      const badPost = await postTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(["invalid"]),
        })
      );
      expect(badPost.status).toBe(400);

      const okPost = await postTemplates(
        new Request("https://test.invalid/api/pengaturan/template-pesan", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            WA_TEMPLATE_TAGIHAN_BARU: "Tagihan baru",
            NON_TEMPLATE_KEY: "should-be-ignored",
          }),
        })
      );
      expect(okPost.status).toBe(200);
      expect(prisma.pengaturan.upsert).toHaveBeenCalledTimes(1);
    });
  });

  describe("wa-takeover-service non-public storage & auto-reply toggle", () => {
    it("never creates public/uploads/wa_bot_state.json", () => {
      setTakeover("081234567890", 12, "manual_pause", "test message");
      const publicFile = join(process.cwd(), "public", "uploads", "wa_bot_state.json");
      expect(existsSync(publicFile)).toBe(false);
    });

    it("defaults auto-reply to disabled in production unless explicitly enabled", () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "");
      expect(isWaAutoReplyEnabled()).toBe(false);

      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "false");
      expect(isWaAutoReplyEnabled()).toBe(false);

      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "true");
      expect(isWaAutoReplyEnabled()).toBe(true);
    });
  });

  describe("/api/publik/wa-webhook auto-reply stop & no double-reply/PII leak", () => {
    it("stops auto-reply cleanly when WA_AUTO_REPLY_ENABLED=false or production default", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "");

      const getRes = await webhookGet(new Request("https://upsheru.com/api/publik/wa-webhook"));
      expect(getRes.status).toBe(200);
      const getJson = await getRes.json();
      expect(getJson.autoReplyEnabled).toBe(false);

      const postRes = await webhookPost(
        new Request("https://upsheru.com/api/publik/wa-webhook", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sender: "6281234567890", message: "halo" }),
        })
      );
      expect(postRes.status).toBe(200);
      expect(await postRes.json()).toEqual({
        status: true,
        sent: false,
        autoReplyPaused: true,
      });
      expect(processIncomingWaMessage).not.toHaveBeenCalled();
      expect(kirimWhatsApp).not.toHaveBeenCalled();
    });

    it("does not return reply, message, or response keys in production JSON when enabled", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "true");
      vi.mocked(processIncomingWaMessage).mockResolvedValue({
        reply: "SENSITIVE REPLY TEXT",
        intent: "TAGIHAN",
        pelangganId: 99,
      });
      vi.mocked(kirimWhatsApp).mockResolvedValue({ ok: true });

      const postRes = await webhookPost(
        new Request("https://upsheru.com/api/publik/wa-webhook", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sender: "6281234567890", message: "tagihan" }),
        })
      );
      expect(postRes.status).toBe(200);
      const json = await postRes.json();
      expect(json).toEqual({ status: true, sent: true });
      expect(json).not.toHaveProperty("reply");
      expect(json).not.toHaveProperty("message");
      expect(json).not.toHaveProperty("response");
    });

    it("omits message key on group/fromMe early returns and rejects JWT_SECRET on GET admin action", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("WA_AUTO_REPLY_ENABLED", "true");
      vi.stubEnv("JWT_SECRET", "jwt-secret-should-not-unlock-webhook-actions");
      vi.stubEnv("WA_WEBHOOK_SECRET", "");
      vi.stubEnv("WEBHOOK_SECRET", "");

      const badAdminGet = await webhookGet(
        new Request("https://upsheru.com/api/publik/wa-webhook?debug=1", {
          headers: { "x-webhook-secret": "jwt-secret-should-not-unlock-webhook-actions" },
        })
      );
      expect(badAdminGet.status).toBe(401);

      const groupRes = await webhookPost(
        new Request("https://upsheru.com/api/publik/wa-webhook", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sender: "120363430666363149@g.us", isGroup: true, message: "halo" }),
        })
      );
      expect(groupRes.status).toBe(200);
      const groupJson = await groupRes.json();
      expect(groupJson).toEqual({
        status: true,
        sent: false,
        reason: "Pesan grup diabaikan oleh bot",
      });
      expect(groupJson).not.toHaveProperty("message");
    });
  });
});

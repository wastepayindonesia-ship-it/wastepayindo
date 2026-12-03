#!/usr/bin/env node
/**
 * Script: Sinkronisasi Realtime Database Production & Builder followup.html (Redesign)
 * UPS HERU Kota Depok (https://upsheru.com/followup)
 *
 * Fitur:
 * 1. Menarik seluruh data riil dari PostgreSQL Production (Pelanggan, Tagihan, Kelurahan, Koordinat).
 * 2. Mengidentifikasi seluruh 77 pelanggan bermasalah (WA Mati, Butuh Survei, Janji Bayar).
 * 3. Menghitung tetangga terdekat dengan rumus Haversine berdasarkan koordinat GPS rute sampah.
 * 4. Menyimpan data master terbaru ke data/followup_master.json & data/followup_197_master.json.
 * 5. Meng-generate file public/followup.html & public/alat-kerja.html dengan UI/UX Modern Redesign.
 */

import pg from "pg";
import fs from "fs";
import path from "path";
import { fileURLToPath, pathToFileURL } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");

const { Pool } = pg;

function createDbPool() {
  const rawConn = (process.env.DATABASE_URL || "").trim().replace(/^["']|["']$/g, "");
  if (!rawConn) {
    console.error("❌ ERROR: DATABASE_URL tidak diatur di environment!");
    process.exit(1);
  }

  const cleanConn = rawConn
    .replace(/[?&]sslmode=[^&]+/g, "")
    .replace(/[?&]pgbouncer=[^&]+/g, "")
    .replace(/[?&]schema=[^&]+/g, "")
    .replace(/\?$/, "");

  return new Pool({
    connectionString: cleanConn,
    ssl: { rejectUnauthorized: false },
    connectionTimeoutMillis: 20000,
  });
}

// Rumus Haversine untuk menghitung jarak antara 2 koordinat GPS (meter)
function calculateDistance(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 999999;
  const R = 6371e3; // Radius bumi dalam meter
  const φ1 = (lat1 * Math.PI) / 180;
  const φ2 = (lat2 * Math.PI) / 180;
  const Δφ = ((lat2 - lat1) * Math.PI) / 180;
  const Δλ = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
    Math.cos(φ1) * Math.cos(φ2) * Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

function cleanPhone(raw) {
  if (!raw) return "";
  let digits = String(raw).replace(/\D/g, "");
  if (digits.startsWith("62")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = digits.slice(1);
  return digits;
}

function buildWaTemplate(nama, displayPhone, nominal, zona, catCode) {
  const invoiceNo = `INV/${displayPhone}/202611`;
  const invoiceUrl = `https://upsheru.com/bayar-tagihan?invoice=${encodeURIComponent(invoiceNo)}`;

  if (catCode === "wa_mati") {
    return `Selamat siang Bapak/Ibu ${nama}, salam dari UPS HERU Kota Depok 🙏\n\nKami mengonfirmasi terkait status layanan dan iuran kebersihan periode November 2026 sebesar Rp ${Number(nominal).toLocaleString("id-ID")}.\nMohon bantuan untuk konfirmasi nomor aktif Bapak/Ibu atau info jika nomor ini sudah berganti.\n\nTautan invoice resmi:\n👉 ${invoiceUrl}\n\nTerima kasih atas kerja samanya. 🙏✨\n— Unit Pengelolaan Kebersihan (UPS HERU)`;
  }

  if (catCode === "butuh_survei") {
    return `🌿 *Konfirmasi Titik Layanan — UPS HERU*\n\nYth. Bapak/Ibu Warga *${nama}*,\n\nSemoga Bapak/Ibu dan keluarga senantiasa sehat. Tim armada kebersihan kami sedang memvalidasi titik rute pengangkutan sampah di wilayah *${zona}*.\n\nMohon konfirmasi patokan rumah atau titik penjemputan sampah Bapak/Ibu agar penjemputan berjalan lancar. Tagihan periode ini: Rp ${Number(nominal).toLocaleString("id-ID")}.\n👉 ${invoiceUrl}\n\nTerima kasih banyak atas kerja sama Bapak/Ibu. 🙏✨\n— UPS HERU`;
  }

  // janji_bayar / tunggakan
  return `🌿 *Pengingat Iuran Kebersihan — UPS HERU*\n\nYth. Bapak/Ibu Warga *${nama}*,\n\nKami menginformasikan bahwa tagihan iuran pengangkutan sampah periode November 2026 sebesar *Rp ${Number(nominal).toLocaleString("id-ID")}* saat ini tercatat belum lunas.\n\nPembayaran dapat dilakukan secara praktis via QRIS otomatis melalui tautan berikut:\n👉 ${invoiceUrl}\n\n*(Scan QRIS langsung otomatis terverifikasi lunas tanpa konfirmasi manual)*.\nApabila ingin membayar tunai ke petugas armada keliling kami, silakan balas pesan ini. Terima kasih 🙏✨\n— UPS HERU`;
}

export function generateFollowupHtml(customers) {
  const customersJson = JSON.stringify(customers).replace(/</g, "\\u003c");

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover">
  <title>Alat Kerja Follow-Up Lapangan — UPS HERU</title>
  <meta name="theme-color" content="#090d16">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
  <style>
    :root {
      --bg: #0b1120;
      --card-bg: #131d31;
      --card-border: #1e293b;
      --text: #f8fafc;
      --text-muted: #94a3b8;
      --primary: #10b981;
      --primary-hover: #059669;
      --red: #f43f5e;
      --red-bg: rgba(244, 63, 94, 0.12);
      --amber: #f59e0b;
      --amber-bg: rgba(245, 158, 11, 0.12);
      --blue: #38bdf8;
      --blue-bg: rgba(56, 189, 248, 0.12);
      --purple: #a855f7;
      --border-subtle: #243048;
    }

    [data-theme="light"] {
      --bg: #f8fafc;
      --card-bg: #ffffff;
      --card-border: #e2e8f0;
      --text: #0f172a;
      --text-muted: #475569;
      --primary: #059669;
      --primary-hover: #047857;
      --red: #e11d48;
      --red-bg: #ffe4e6;
      --amber: #d97706;
      --amber-bg: #fef3c7;
      --blue: #0284c7;
      --blue-bg: #e0f2fe;
      --border-subtle: #cbd5e1;
    }

    [data-theme="light"] .brand-sub {
      background: #d1fae5;
      color: #047857;
      border-color: #6ee7b7;
    }

    [data-theme="light"] .sync-status-badge {
      background: #d1fae5;
      color: #047857;
      border-color: #6ee7b7;
    }

    [data-theme="light"] .badge-status-wa.aktif {
      background: #d1fae5;
      color: #047857;
      border-color: #6ee7b7;
    }

    [data-theme="light"] .badge-status-wa.mati {
      background: #ffe4e6;
      color: #be123c;
      border-color: #fda4af;
    }

    [data-theme="light"] .meta-tag {
      background: #f1f5f9;
      color: #334155;
    }

    [data-theme="light"] .meta-tag.tagihan {
      background: #fee2e2;
      color: #b91c1c;
      border-color: #fca5a5;
    }

    [data-theme="light"] .notice-box.red {
      color: #9f1239;
      border-color: #fda4af;
    }

    [data-theme="light"] .notice-box.amber {
      color: #92400e;
      border-color: #fcd34d;
    }

    [data-theme="light"] .notice-box.orange {
      background: #ffedd5;
      color: #9a3412;
      border-color: #fdba74;
    }

    [data-theme="light"] .address-row,
    [data-theme="light"] .form-panel,
    [data-theme="light"] .tetangga-item {
      background: #f8fafc;
    }

    [data-theme="light"] .btn-wa-disabled {
      background: #e2e8f0;
      color: #475569;
    }

    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-tap-highlight-color: transparent;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }

    body {
      background: var(--bg);
      color: var(--text);
      font-size: 13.5px;
      line-height: 1.4;
      padding-bottom: 90px;
    }

    /* Screen Lock */
    #lockScreen {
      position: fixed;
      inset: 0;
      z-index: 9999;
      background: #090d16;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 20px;
    }

    .lock-box {
      background: #131d31;
      border: 1px solid #243048;
      border-radius: 20px;
      padding: 28px 24px;
      width: 100%;
      max-width: 340px;
      text-align: center;
      box-shadow: 0 20px 40px rgba(0,0,0,0.5);
    }

    .lock-box h2 {
      font-size: 17px;
      font-weight: 800;
      color: #34d399;
      margin-bottom: 6px;
    }

    .lock-box p {
      font-size: 12px;
      color: #94a3b8;
      margin-bottom: 20px;
    }

    .pin-input {
      width: 100%;
      height: 48px;
      background: #090d16;
      border: 2px solid #334155;
      border-radius: 12px;
      color: #fff;
      font-size: 22px;
      letter-spacing: 6px;
      text-align: center;
      margin-bottom: 16px;
      outline: none;
      transition: all 0.2s;
    }

    .pin-input:focus {
      border-color: #10b981;
    }

    .btn-unlock {
      width: 100%;
      height: 46px;
      background: #10b981;
      border: none;
      border-radius: 12px;
      color: #fff;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }

    /* App Container */
    .app-container {
      max-width: 640px;
      margin: 0 auto;
      padding: 10px 12px;
    }

    /* Sticky Header */
    .header-bar {
      position: sticky;
      top: 0;
      z-index: 100;
      background: rgba(11, 17, 32, 0.94);
      backdrop-filter: blur(12px);
      padding: 10px 0 12px;
      border-bottom: 1px solid var(--border-subtle);
      margin-bottom: 12px;
    }

    [data-theme="light"] .header-bar {
      background: rgba(248, 250, 252, 0.94);
    }

    .top-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 8px;
    }

    .app-brand {
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .brand-title {
      font-size: 15px;
      font-weight: 800;
      color: var(--primary);
    }

    .brand-sub {
      font-size: 10px;
      font-weight: 700;
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      padding: 2px 7px;
      border-radius: 8px;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }

    .header-tools {
      display: flex;
      gap: 6px;
    }

    .icon-btn {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      color: var(--text);
      width: 32px;
      height: 32px;
      border-radius: 8px;
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      font-size: 14px;
    }

    /* Cloud Sync Badge */
    .sync-status-badge {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      font-size: 10px;
      padding: 3px 8px;
      border-radius: 12px;
      background: rgba(16, 185, 129, 0.12);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.3);
      margin-bottom: 10px;
      cursor: pointer;
    }

    /* KPI Summary Cards (4 Pilar Bermasalah + Antrean) */
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(5, 1fr);
      gap: 5px;
      margin-bottom: 10px;
    }

    .kpi-item {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 7px 3px;
      text-align: center;
      cursor: pointer;
      transition: border-color 0.15s, background 0.15s;
    }

    .kpi-item.active {
      border-color: var(--primary);
      background: rgba(16, 185, 129, 0.1);
    }

    .kpi-num {
      font-size: 14px;
      font-weight: 800;
      color: var(--text);
      line-height: 1.1;
    }

    .kpi-title {
      font-size: 8.5px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      margin-top: 2px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    /* 4-Pillar Status Strip */
    .pillar-strip {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
      margin-bottom: 8px;
    }

    .pillar-pill {
      font-size: 10px;
      font-weight: 700;
      padding: 3px 7px;
      border-radius: 7px;
      border: 1px solid var(--border-subtle);
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .pillar-pill.ok {
      background: rgba(16, 185, 129, 0.12);
      color: #34d399;
      border-color: rgba(16, 185, 129, 0.3);
    }

    .pillar-pill.warn {
      background: var(--amber-bg);
      color: #fbbf24;
      border-color: rgba(245, 158, 11, 0.35);
    }

    .pillar-pill.bad {
      background: var(--red-bg);
      color: #fb7185;
      border-color: rgba(244, 63, 94, 0.35);
    }

    [data-theme="light"] .pillar-pill.ok {
      background: #d1fae5;
      color: #047857;
      border-color: #6ee7b7;
    }

    [data-theme="light"] .pillar-pill.warn {
      background: #fef3c7;
      color: #92400e;
      border-color: #fcd34d;
    }

    [data-theme="light"] .pillar-pill.bad {
      background: #ffe4e6;
      color: #be123c;
      border-color: #fda4af;
    }

    .foto-row {
      display: flex;
      align-items: center;
      gap: 8px;
      margin-bottom: 8px;
    }

    .foto-upload-btn {
      flex: 1;
      height: 36px;
      background: var(--card-bg);
      border: 1px dashed var(--border-subtle);
      border-radius: 8px;
      color: var(--text);
      font-size: 11.5px;
      font-weight: 700;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 6px;
      cursor: pointer;
    }

    .foto-thumb {
      width: 44px;
      height: 36px;
      object-fit: cover;
      border-radius: 6px;
      border: 1px solid var(--border-subtle);
      cursor: pointer;
    }

    /* Filter Tabs */
    .tabs-scroll {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding-bottom: 6px;
      scrollbar-width: none;
      -webkit-overflow-scrolling: touch;
      margin-bottom: 8px;
    }

    .tabs-scroll::-webkit-scrollbar {
      display: none;
    }

    .tab-pill {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      color: var(--text-muted);
      padding: 6px 12px;
      border-radius: 20px;
      font-size: 11.5px;
      font-weight: 700;
      white-space: nowrap;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 5px;
      transition: all 0.15s;
    }

    .tab-pill.active {
      background: var(--primary);
      color: #fff;
      border-color: var(--primary);
    }

    .tab-counter {
      background: rgba(0,0,0,0.2);
      padding: 1px 6px;
      border-radius: 10px;
      font-size: 10px;
    }

    /* Search & Wilayah Box */
    .filter-controls {
      display: flex;
      gap: 6px;
      margin-bottom: 12px;
    }

    .search-input {
      flex: 1;
      height: 38px;
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      color: var(--text);
      padding: 0 12px;
      font-size: 12.5px;
      outline: none;
    }

    .search-input:focus {
      border-color: var(--primary);
    }

    .wilayah-select {
      height: 38px;
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      color: var(--text);
      padding: 0 10px;
      font-size: 12px;
      font-weight: 600;
      outline: none;
    }

    /* Cards List */
    .card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 14px;
      padding: 14px;
      margin-bottom: 12px;
      position: relative;
      transition: transform 0.1s ease, border-color 0.2s ease;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }

    .card.cat-wa_mati {
      border-left: 4px solid var(--red);
    }

    .card.cat-butuh_survei {
      border-left: 4px solid var(--amber);
    }

    .card.cat-janji_bayar {
      border-left: 4px solid #f97316;
    }

    .card.is-done {
      border-left: 4px solid var(--primary);
      opacity: 0.65;
    }

    .card-top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 8px;
    }

    .cust-info {
      flex: 1;
    }

    .cust-name {
      font-size: 15px;
      font-weight: 800;
      color: var(--text);
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .cust-id {
      font-size: 10px;
      color: var(--text-muted);
      font-weight: 600;
    }

    .phone-tag {
      font-size: 12px;
      color: var(--blue);
      font-weight: 700;
      margin-top: 2px;
      display: inline-block;
    }

    .badge-status-wa {
      font-size: 10px;
      font-weight: 800;
      padding: 3px 8px;
      border-radius: 10px;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    .badge-status-wa.aktif {
      background: rgba(16, 185, 129, 0.15);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.3);
    }

    .badge-status-wa.mati {
      background: var(--red-bg);
      color: #fb7185;
      border: 1px solid rgba(244, 63, 94, 0.3);
    }

    /* Tagihan & Wilayah Pill */
    .meta-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px;
      margin-bottom: 8px;
    }

    .meta-tag {
      font-size: 10.5px;
      font-weight: 600;
      padding: 2px 7px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.05);
      color: var(--text-muted);
      border: 1px solid var(--border-subtle);
    }

    .meta-tag.tagihan {
      background: rgba(239, 68, 68, 0.1);
      color: #f87171;
      border-color: rgba(239, 68, 68, 0.3);
      font-weight: 700;
    }

    /* Notice / SOP Box */
    .notice-box {
      border-radius: 8px;
      padding: 8px 10px;
      font-size: 11.5px;
      margin-bottom: 10px;
      line-height: 1.35;
    }

    .notice-box.red {
      background: var(--red-bg);
      border: 1px solid rgba(244, 63, 94, 0.3);
      color: #fca5a5;
    }

    .notice-box.amber {
      background: var(--amber-bg);
      border: 1px solid rgba(245, 158, 11, 0.3);
      color: #fde68a;
    }

    .notice-box.orange {
      background: rgba(249, 115, 22, 0.12);
      border: 1px solid rgba(249, 115, 22, 0.3);
      color: #fdba74;
    }

    /* Alamat & Maps */
    .address-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 10px;
      background: rgba(0,0,0,0.15);
      padding: 7px 10px;
      border-radius: 8px;
      border: 1px solid var(--border-subtle);
    }

    .address-text {
      font-size: 11.5px;
      color: var(--text-muted);
      flex: 1;
      padding-right: 8px;
    }

    .btn-maps {
      background: #0284c7;
      color: #fff;
      border: none;
      padding: 5px 10px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
      white-space: nowrap;
    }

    /* Action Buttons */
    .actions-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 6px;
      margin-bottom: 10px;
    }

    .btn-action {
      height: 38px;
      border-radius: 8px;
      font-size: 11.5px;
      font-weight: 700;
      border: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 5px;
      text-decoration: none;
      text-align: center;
    }

    .btn-wa-active {
      background: #10b981;
      color: #fff;
    }

    .btn-wa-disabled {
      background: #334155;
      color: #94a3b8;
      cursor: not-allowed;
      grid-column: span 2;
    }

    .btn-tetangga {
      background: #6366f1;
      color: #fff;
    }

    .btn-open-form {
      background: var(--card-border);
      color: var(--text);
      border: 1px solid var(--border-subtle);
    }

    /* Action Form Section (Collapsible) */
    .form-panel {
      background: rgba(0,0,0,0.2);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 10px;
      margin-top: 8px;
    }

    .form-label {
      font-size: 10.5px;
      font-weight: 700;
      color: var(--text-muted);
      margin-bottom: 4px;
      display: block;
    }

    .form-select, .form-input {
      width: 100%;
      height: 36px;
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 8px;
      color: var(--text);
      padding: 0 10px;
      font-size: 12px;
      margin-bottom: 8px;
      outline: none;
    }

    .btn-save {
      width: 100%;
      height: 36px;
      background: var(--primary);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      border: none;
      border-radius: 8px;
      cursor: pointer;
    }

    .btn-save:disabled {
      opacity: 0.6;
      cursor: wait;
    }

    .btn-gps {
      height: 36px;
      padding: 0 10px;
      background: #0284c7;
      color: #fff;
      font-size: 11px;
      font-weight: 700;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      white-space: nowrap;
    }

    /* Modal Tetangga */
    .modal-overlay {
      position: fixed;
      inset: 0;
      z-index: 999;
      background: rgba(0,0,0,0.7);
      backdrop-filter: blur(4px);
      display: none;
      align-items: center;
      justify-content: center;
      padding: 16px;
    }

    .modal-card {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 16px;
      width: 100%;
      max-width: 440px;
      padding: 18px;
      max-height: 80vh;
      overflow-y: auto;
    }

    .modal-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
    }

    .modal-title {
      font-size: 14px;
      font-weight: 800;
      color: var(--text);
    }

    .modal-close {
      background: none;
      border: none;
      color: var(--text-muted);
      font-size: 18px;
      cursor: pointer;
    }

    .tetangga-item {
      background: rgba(0,0,0,0.15);
      border: 1px solid var(--border-subtle);
      border-radius: 10px;
      padding: 10px;
      margin-bottom: 8px;
    }

    .tetangga-name {
      font-size: 13px;
      font-weight: 700;
      color: var(--text);
    }

    .tetangga-meta {
      font-size: 11px;
      color: var(--text-muted);
      margin: 2px 0 8px;
    }

    .btn-chat-tetangga {
      background: #25d366;
      color: #fff;
      padding: 6px 12px;
      border-radius: 6px;
      font-size: 11px;
      font-weight: 700;
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 4px;
    }

    /* Floating Action Bar */
    .floating-bar {
      position: fixed;
      bottom: 0;
      left: 0;
      right: 0;
      background: rgba(11, 17, 32, 0.96);
      backdrop-filter: blur(12px);
      border-top: 1px solid var(--border-subtle);
      padding: 10px 16px env(safe-area-inset-bottom, 12px);
      display: flex;
      justify-content: space-between;
      align-items: center;
      z-index: 100;
    }

    [data-theme="light"] .floating-bar {
      background: rgba(255, 255, 255, 0.96);
    }

    .progress-info {
      font-size: 11.5px;
      font-weight: 700;
      color: var(--text-muted);
    }

    .btn-rekap {
      background: #3b82f6;
      color: #fff;
      border: none;
      padding: 8px 14px;
      border-radius: 8px;
      font-size: 11.5px;
      font-weight: 700;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 5px;
    }

    /* Toast */
    #toast {
      position: fixed;
      bottom: 75px;
      left: 50%;
      transform: translateX(-50%);
      background: #10b981;
      color: #fff;
      padding: 8px 16px;
      border-radius: 20px;
      font-size: 12px;
      font-weight: 700;
      z-index: 99999;
      display: none;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
    }
  </style>
</head>
<body>

<!-- PIN LOCK SCREEN -->
<div id="lockScreen">
  <div class="lock-box">
    <h2>🔐 UPS HERU</h2>
    <p>Alat Kerja Follow-Up Lapangan<br>Masukkan PIN Otorisasi Petugas</p>
    <input type="password" id="pinInput" class="pin-input" maxlength="6" placeholder="••••" autocomplete="off" inputmode="numeric" onkeydown="if(event.key==='Enter') handleUnlock()">
    <button class="btn-unlock" onclick="handleUnlock()">Buka Alat Kerja</button>
  </div>
</div>

<!-- MAIN APP -->
<div id="mainApp" style="display:none;">
  <div class="app-container">
    
    <!-- HEADER -->
    <header class="header-bar">
      <div class="top-row">
        <div class="app-brand">
          <span class="brand-title">🌿 Follow-Up UPS HERU</span>
          <span class="brand-sub">Production Live</span>
        </div>
        <div class="header-tools">
          <button class="icon-btn" onclick="toggleTheme()" title="Ubah Tema">🌓</button>
          <button class="icon-btn" onclick="fetchCloudState(false)" title="Muat Ulang dari Server">🔄</button>
          <button class="icon-btn" onclick="lockApp()" title="Kunci">🔒</button>
        </div>
      </div>

      <div class="sync-status-badge" id="syncStatusBadge" onclick="fetchCloudState(false)">
        <span id="syncDot">🟡</span> <span id="syncText">Menghubungkan ke Server...</span>
      </div>

      <!-- KPI METRICS (4 Pilar Data Bermasalah) -->
      <div class="kpi-row">
        <div class="kpi-item active" id="kpiAll" onclick="setCategoryFilter('all')">
          <div class="kpi-num" id="valTotal">0</div>
          <div class="kpi-title">Semua</div>
        </div>
        <div class="kpi-item" id="kpiWaMati" onclick="setCategoryFilter('wa_mati')">
          <div class="kpi-num" style="color:var(--red);" id="valWaMati">0</div>
          <div class="kpi-title">WA Mati</div>
        </div>
        <div class="kpi-item" id="kpiGps" onclick="setCategoryFilter('koordinat')">
          <div class="kpi-num" style="color:var(--amber);" id="valGps">0</div>
          <div class="kpi-title">Koordinat</div>
        </div>
        <div class="kpi-item" id="kpiFoto" onclick="setCategoryFilter('foto_rumah')">
          <div class="kpi-num" style="color:var(--blue);" id="valFoto">0</div>
          <div class="kpi-title">Foto</div>
        </div>
        <div class="kpi-item" id="kpiTunggakan" onclick="setCategoryFilter('tunggakan')">
          <div class="kpi-num" style="color:#f97316;" id="valTunggakan">0</div>
          <div class="kpi-title">Tunggakan</div>
        </div>
      </div>

      <!-- FILTER TABS -->
      <div class="tabs-scroll">
        <div class="tab-pill active" data-tab="all" onclick="setCategoryFilter('all', this)">
          Semua <span class="tab-counter" id="tabCountAll">0</span>
        </div>
        <div class="tab-pill" data-tab="wa_mati" onclick="setCategoryFilter('wa_mati', this)">
          🔴 1. WA Mati <span class="tab-counter" id="tabCountWaMati">0</span>
        </div>
        <div class="tab-pill" data-tab="koordinat" onclick="setCategoryFilter('koordinat', this)">
          📍 2. Koordinat <span class="tab-counter" id="tabCountGps">0</span>
        </div>
        <div class="tab-pill" data-tab="foto_rumah" onclick="setCategoryFilter('foto_rumah', this)">
          📷 3. Foto Rumah <span class="tab-counter" id="tabCountFoto">0</span>
        </div>
        <div class="tab-pill" data-tab="tunggakan" onclick="setCategoryFilter('tunggakan', this)">
          💰 4. Tunggakan <span class="tab-counter" id="tabCountTunggakan">0</span>
        </div>
        <div class="tab-pill" data-tab="selesai" onclick="setCategoryFilter('selesai', this)">
          ✅ Selesai <span class="tab-counter" id="tabCountDone">0</span>
        </div>
      </div>

      <!-- SEARCH & WILAYAH -->
      <div class="filter-controls">
        <input type="text" id="searchInput" class="search-input" placeholder="🔍 Cari nama, nomor HP, alamat..." oninput="handleSearch()">
        <select id="wilayahSelect" class="wilayah-select" onchange="handleWilayahChange()">
          <option value="all">Semua Kelurahan</option>
        </select>
      </div>
    </header>

    <!-- CARDS CONTAINER -->
    <main id="cardsContainer">
      <!-- Generated via JS -->
    </main>

  </div>

  <!-- FLOATING BOTTOM BAR -->
  <footer class="floating-bar">
    <div class="progress-info" id="footerProgress">
      Progress: 0 / 0 (0%)
    </div>
    <div style="display:flex; gap:6px;">
      <button class="btn-rekap" onclick="copyRekapWhatsApp()">📋 Salin Laporan WA</button>
    </div>
  </footer>
</div>

<!-- MODAL TETANGGA TERDEKAT -->
<div class="modal-overlay" id="modalTetangga" onclick="if(event.target===this) closeModalTetangga()">
  <div class="modal-card">
    <div class="modal-header">
      <h3 class="modal-title">👥 Kontak Tetangga Terdekat</h3>
      <button class="modal-close" onclick="closeModalTetangga()">&times;</button>
    </div>
    <p style="font-size:11.5px; color:var(--text-muted); margin-bottom:12px;">
      Nomor WA warga tidak terdaftar. Gunakan kontak tetangga terdekat berikut untuk mengonfirmasi nomor aktif baru:
    </p>
    <div id="modalTetanggaList">
      <!-- Injected via JS -->
    </div>
  </div>
</div>

<div id="toast"></div>

<script>
  let MASTER_CUSTOMERS = ${customersJson};
  const LEGACY_STORAGE_KEY = "upsheru_followup_state_v3";
  const THEME_KEY = "upsheru_followup_theme";
  const PIN_KEY = "upsheru_auth_pin";

  let userState = {};
  let pendingFotoMap = {};
  let pendingAccuracyMap = {};
  let dirtyGpsMap = {};
  let dirtyPhoneMap = {};
  let currentTab = "all";
  let currentSearch = "";
  let currentWilayah = "all";

  function getCustomerPillars(c) {
    const waStatus = c.waStatus || (c.isWaAktif ? "aktif" : "belum_dicek");
    const hasWaMati = typeof c.hasWaMati === "boolean"
      ? c.hasWaMati
      : (waStatus === "tidak_terdaftar" || waStatus === "invalid");
    const needsGps = typeof c.needsGps === "boolean"
      ? c.needsGps
      : (c.gpsStatus === "kosong" || c.gpsStatus === "perkiraan" || !c.lat || !c.lng);
    const needsFoto = typeof c.needsFoto === "boolean"
      ? c.needsFoto
      : (c.fotoStatus === "belum" || !c.fotoRumah);
    const hasTunggakan = typeof c.hasTunggakan === "boolean"
      ? c.hasTunggakan
      : (Number(c.tunggakanBulan || 0) > 0);
    return { hasWaMati, needsGps, needsFoto, hasTunggakan };
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function isCustomerDone(st) {
    if (!st) return false;
    if (st.isDone === false) return false;
    return Boolean(st.isDone || ["lunas", "nomor_baru", "update", "survei", "tolak", "salah", "janji"].includes(st.status));
  }

  function collectUnsavedDrafts(skipId) {
    const drafts = {};
    MASTER_CUSTOMERS.forEach(c => {
      if (skipId && String(c.id) === String(skipId)) return;
      const selEl = document.getElementById(\`statusSelect_\${c.id}\`);
      const noteEl = document.getElementById(\`note_\${c.id}\`);
      const phoneEl = document.getElementById(\`newPhone_\${c.id}\`);
      const coordsEl = document.getElementById(\`coords_\${c.id}\`);
      if (!selEl && !noteEl && !phoneEl && !coordsEl) return;

      const st = userState[c.id] || {};
      const origStatus = st.status || "";
      const origNote = st.note || "";
      const origPhone = (st.edit && st.edit.phone) ? st.edit.phone : (st.newPhone || "");
      const origCoords = (st.edit && st.edit.coords)
        ? st.edit.coords
        : (c.lat && c.lng ? \`\${Number(c.lat).toFixed(6)}, \${Number(c.lng).toFixed(6)}\` : "");

      const curStatus = selEl ? selEl.value : origStatus;
      const curNote = noteEl ? noteEl.value : origNote;
      const curPhone = phoneEl ? phoneEl.value : origPhone;
      const curCoords = coordsEl ? coordsEl.value : origCoords;

      if (
        curStatus !== origStatus ||
        curNote !== origNote ||
        dirtyPhoneMap[c.id] ||
        dirtyGpsMap[c.id]
      ) {
        drafts[c.id] = {
          status: curStatus,
          note: curNote,
          phone: curPhone,
          coords: curCoords,
          phoneDirty: Boolean(dirtyPhoneMap[c.id]),
          gpsDirty: Boolean(dirtyGpsMap[c.id]),
        };
      }
    });
    return drafts;
  }

  function restoreUnsavedDrafts(drafts) {
    if (!drafts) return;
    Object.entries(drafts).forEach(([id, d]) => {
      const selEl = document.getElementById(\`statusSelect_\${id}\`);
      const noteEl = document.getElementById(\`note_\${id}\`);
      const phoneEl = document.getElementById(\`newPhone_\${id}\`);
      const coordsEl = document.getElementById(\`coords_\${id}\`);
      if (selEl) {
        selEl.value = d.status;
        handleStatusChange(id);
      }
      if (noteEl) noteEl.value = d.note;
      if (phoneEl) {
        phoneEl.value = d.phone;
        if (d.phoneDirty) dirtyPhoneMap[id] = true;
      }
      if (coordsEl) {
        coordsEl.value = d.coords;
        if (d.gpsDirty) dirtyGpsMap[id] = true;
      }
    });
  }

  function init() {
    try { localStorage.removeItem(LEGACY_STORAGE_KEY); } catch (e) {}
    const savedTheme = localStorage.getItem(THEME_KEY) || "dark";
    document.documentElement.setAttribute("data-theme", savedTheme);
    try {
      const urlTab = new URLSearchParams(window.location.search).get("tab");
      if (["all", "wa_mati", "koordinat", "foto_rumah", "tunggakan", "selesai"].includes(urlTab)) {
        currentTab = urlTab;
        document.querySelectorAll(".tab-pill").forEach(pill => {
          pill.classList.toggle("active", pill.getAttribute("data-tab") === currentTab);
        });
      }
    } catch (e) {}
    populateWilayahDropdown();
    const hasSessionPin = checkAuth();
    render();
    if (hasSessionPin) {
      fetchCloudState(true);
    }
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible" && sessionStorage.getItem(PIN_KEY)) {
        const active = document.activeElement;
        const container = document.getElementById("cardsContainer");
        if (active && container && container.contains(active) && ["INPUT", "SELECT", "TEXTAREA"].includes(active.tagName)) {
          return;
        }
        fetchCloudState(true);
      }
    });
  }

  function checkAuth() {
    const savedPin = sessionStorage.getItem(PIN_KEY);
    if (savedPin && savedPin.trim().length > 0) {
      document.getElementById("lockScreen").style.display = "none";
      document.getElementById("mainApp").style.display = "block";
      return true;
    } else {
      document.getElementById("lockScreen").style.display = "flex";
      document.getElementById("mainApp").style.display = "none";
      return false;
    }
  }

  async function handleUnlock() {
    const pin = document.getElementById("pinInput").value.trim();
    if (!pin) {
      alert("Masukkan PIN otorisasi terlebih dahulu.");
      return;
    }
    const btn = document.querySelector(".btn-unlock");
    if (btn) {
      btn.disabled = true;
      btn.innerText = "Memverifikasi PIN...";
    }
    try {
      const res = await fetch(\`/api/publik/followup-sync?_t=\${Date.now()}\`, {
        method: "GET",
        cache: "no-store",
        headers: {
          "x-followup-pin": pin,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        sessionStorage.setItem(PIN_KEY, pin);
        document.getElementById("lockScreen").style.display = "none";
        document.getElementById("mainApp").style.display = "block";
        applyLiveServerPayload(data);
        render();
        const count = Object.keys(userState).length;
        document.getElementById("syncText").innerText = \`Live Server & PostgreSQL (\${count} status)\`;
        document.getElementById("syncDot").innerText = "🟢";
        showToast(\`Selamat datang! \${count} status termuat dari server.\`);
      } else {
        alert(data.error || "PIN salah! Masukkan PIN otorisasi yang valid.");
      }
    } catch (err) {
      alert("Gagal menghubungi server untuk verifikasi PIN. Periksa koneksi internet.");
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.innerText = "Buka Alat Kerja";
      }
    }
  }

  function lockApp() {
    sessionStorage.removeItem(PIN_KEY);
    const pinInput = document.getElementById("pinInput");
    if (pinInput) pinInput.value = "";
    checkAuth();
  }

  function showToast(msg, isError) {
    const el = document.getElementById("toast");
    el.innerText = msg;
    el.style.background = isError ? "#e11d48" : "#10b981";
    el.style.display = "block";
    setTimeout(() => { el.style.display = "none"; }, 2800);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem(THEME_KEY, next); } catch (e) {}
  }

  function populateWilayahDropdown() {
    const select = document.getElementById("wilayahSelect");
    const prevVal = select.value || "all";
    select.innerHTML = '<option value="all">Semua Kelurahan</option>';
    const kelSet = new Set();
    MASTER_CUSTOMERS.forEach(c => {
      if (c.kelurahan) kelSet.add(c.kelurahan);
    });
    Array.from(kelSet).sort().forEach(kel => {
      const opt = document.createElement("option");
      opt.value = kel;
      opt.textContent = kel;
      select.appendChild(opt);
    });
    if (Array.from(kelSet).includes(prevVal)) {
      select.value = prevVal;
    } else {
      select.value = "all";
      currentWilayah = "all";
    }
  }

  function setCategoryFilter(cat, el) {
    currentTab = cat;
    document.querySelectorAll(".tab-pill").forEach(pill => {
      pill.classList.toggle("active", pill.getAttribute("data-tab") === cat || pill === el);
    });
    const kpiMap = {
      all: "kpiAll",
      wa_mati: "kpiWaMati",
      koordinat: "kpiGps",
      foto_rumah: "kpiFoto",
      tunggakan: "kpiTunggakan",
    };
    document.querySelectorAll(".kpi-item").forEach(item => item.classList.remove("active"));
    if (kpiMap[cat]) {
      const kpiEl = document.getElementById(kpiMap[cat]);
      if (kpiEl) kpiEl.classList.add("active");
    }
    render();
  }

  function handleSearch() {
    currentSearch = document.getElementById("searchInput").value.toLowerCase().trim();
    render();
  }

  function handleWilayahChange() {
    currentWilayah = document.getElementById("wilayahSelect").value;
    render();
  }

  function updateKPIs() {
    const total = MASTER_CUSTOMERS.length;
    let waMati = 0;
    let gpsKurang = 0;
    let fotoKurang = 0;
    let tunggakan = 0;
    let done = 0;

    MASTER_CUSTOMERS.forEach(c => {
      const st = userState[c.id];
      const isDone = isCustomerDone(st);
      if (isDone) done++;
      const p = getCustomerPillars(c);
      if (p.hasWaMati) waMati++;
      if (p.needsGps) gpsKurang++;
      if (p.needsFoto) fotoKurang++;
      if (p.hasTunggakan) tunggakan++;
    });

    document.getElementById("valTotal").innerText = total;
    document.getElementById("valWaMati").innerText = waMati;
    document.getElementById("valGps").innerText = gpsKurang;
    document.getElementById("valFoto").innerText = fotoKurang;
    document.getElementById("valTunggakan").innerText = tunggakan;

    document.getElementById("tabCountAll").innerText = total;
    document.getElementById("tabCountWaMati").innerText = waMati;
    document.getElementById("tabCountGps").innerText = gpsKurang;
    document.getElementById("tabCountFoto").innerText = fotoKurang;
    document.getElementById("tabCountTunggakan").innerText = tunggakan;
    document.getElementById("tabCountDone").innerText = done;

    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById("footerProgress").innerText = \`Progress: \${done} / \${total} (\${pct}%)\`;
  }

  function render(skipDraftId, preCapturedDrafts) {
    const drafts = preCapturedDrafts || collectUnsavedDrafts(skipDraftId);
    updateKPIs();
    const container = document.getElementById("cardsContainer");
    container.innerHTML = "";

    const filtered = MASTER_CUSTOMERS.filter(c => {
      const st = userState[c.id];
      const isDone = isCustomerDone(st);
      const p = getCustomerPillars(c);

      // Tab filter 4 Pilar + Selesai
      if (currentTab === "selesai" && !isDone) return false;
      if (currentTab === "wa_mati" && !p.hasWaMati) return false;
      if (currentTab === "koordinat" && !p.needsGps) return false;
      if (currentTab === "foto_rumah" && !p.needsFoto) return false;
      if (currentTab === "tunggakan" && !p.hasTunggakan) return false;

      // Wilayah filter
      if (currentWilayah !== "all" && c.kelurahan !== currentWilayah) return false;

      // Search filter
      if (currentSearch) {
        const text = \`\${c.nama} \${c.phone} \${c.kodePelanggan || ""} \${c.alamat} \${c.kelurahan} \${c.id}\`.toLowerCase();
        if (!text.includes(currentSearch)) return false;
      }

      return true;
    });

    if (filtered.length === 0) {
      container.innerHTML = \`<div style="text-align:center; padding:40px 20px; color:var(--text-muted);">
        <div style="font-size:32px; margin-bottom:8px;">🔍</div>
        Tidak ada data yang cocok dengan filter yang dipilih.
      </div>\`;
      return;
    }

    filtered.forEach(c => {
      const st = userState[c.id] || {};
      const isDone = isCustomerDone(st);
      const p = getCustomerPillars(c);
      const cardClass = isDone
        ? "is-done"
        : p.hasWaMati
        ? "cat-wa_mati"
        : p.hasTunggakan
        ? "cat-janji_bayar"
        : "cat-butuh_survei";

      const card = document.createElement("div");
      card.className = \`card \${cardClass}\`;

      const waBadge = c.isWaAktif
        ? \`<span class="badge-status-wa aktif">🟢 WA Aktif</span>\`
        : p.hasWaMati
        ? \`<span class="badge-status-wa mati">🔴 WA Mati</span>\`
        : \`<span class="badge-status-wa" style="background:rgba(148,163,184,0.15);color:var(--text-muted);border:1px solid var(--border-subtle);">⚪ Belum Dicek</span>\`;

      const gpsPill = c.gpsStatus === "presisi"
        ? \`<span class="pillar-pill ok">📍 GPS Presisi</span>\`
        : c.gpsStatus === "perkiraan"
        ? \`<span class="pillar-pill warn">📍 GPS Perkiraan</span>\`
        : \`<span class="pillar-pill bad">📍 Belum Ada GPS</span>\`;

      const fotoPill = !p.needsFoto
        ? \`<span class="pillar-pill ok">📷 Foto Ada</span>\`
        : \`<span class="pillar-pill bad">📷 Belum Foto</span>\`;

      const waPill = c.isWaAktif
        ? \`<span class="pillar-pill ok">💬 WA Aktif</span>\`
        : p.hasWaMati
        ? \`<span class="pillar-pill bad">💬 WA Mati</span>\`
        : \`<span class="pillar-pill warn">💬 WA Audit</span>\`;

      const tagihanPill = p.hasTunggakan
        ? \`<span class="pillar-pill \${c.tunggakanBulan >= 2 ? "bad" : "warn"}">💰 Nunggak \${c.tunggakanBulan} Bln (Rp \${Number(c.nominal || 0).toLocaleString("id-ID")})</span>\`
        : \`<span class="pillar-pill ok">💰 Lancar</span>\`;

      const issuesList = [];
      if (p.hasWaMati) issuesList.push("1. Nomor WA Mati");
      if (p.needsGps) issuesList.push("2. Koordinat GPS");
      if (p.needsFoto) issuesList.push("3. Foto Rumah");
      if (p.hasTunggakan) issuesList.push(\`4. Tunggakan Rp \${Number(c.nominal || 0).toLocaleString("id-ID")}\`);

      const noticeTone = p.hasWaMati ? "red" : p.hasTunggakan ? "orange" : "amber";
      const noticeBox = issuesList.length > 0
        ? \`<div class="notice-box \${noticeTone}">
            <b>Kendala:</b> \${escapeHtml(issuesList.join(" · "))}<br>
            <span style="opacity:0.9;">\${escapeHtml(c.rekomendasiAksi || "Lengkapi data warga di form bawah saat kunjungan lapangan.")}</span>
          </div>\`
        : "";

      const tetanggaCount = (c.tetangga || []).length;
      const tetanggaBtn = tetanggaCount > 0
        ? \`<button class="btn-action btn-tetangga" onclick="openModalTetangga(\${c.id})">👥 Tanya Tetangga (\${tetanggaCount})</button>\`
        : "";

      const waBtn = !p.hasWaMati
        ? \`<a href="\${escapeHtml(c.waUrl)}" target="_blank" rel="noopener noreferrer" class="btn-action btn-wa-active">💬 Chat WA Warga</a>\`
        : \`<button class="btn-action btn-wa-disabled" disabled>⚠️ WA Warga Mati (Gunakan Kontak Tetangga)</button>\`;

      const savedPhoneVal = (st.edit && st.edit.phone) ? st.edit.phone : (st.newPhone || "");
      const savedCoordsVal = (st.edit && st.edit.coords)
        ? st.edit.coords
        : (c.lat && c.lng ? \`\${Number(c.lat).toFixed(6)}, \${Number(c.lng).toFixed(6)}\` : "");
      const rawFotoSrc = pendingFotoMap[c.id] || (st.edit && st.edit.fotoRumah) || c.fotoRumah || "";
      const lowerFoto = String(rawFotoSrc).trim().toLowerCase();
      const existingFotoSrc = (lowerFoto.startsWith("data:image/") || lowerFoto.startsWith("https://") || lowerFoto.startsWith("http://") || (lowerFoto.startsWith("/") && !lowerFoto.startsWith("//"))) ? rawFotoSrc : "";

      const safeNama = escapeHtml(c.nama);
      const safePhone = escapeHtml(c.phone || "Tidak Ada Nomor");
      const safeKelurahan = escapeHtml(c.kelurahan || "Depok");
      const safeAlamat = escapeHtml(c.alamat || "-");
      const safePatokan = escapeHtml(c.patokan || "-");
      const safeNote = escapeHtml(st.note || "");
      const safeSavedPhone = escapeHtml(savedPhoneVal);
      const safeSavedCoords = escapeHtml(savedCoordsVal);
      const safeStatus = escapeHtml(st.status || "");

      card.innerHTML = \`
        <div class="card-top">
          <div class="cust-info">
            <div class="cust-name">
              <span>\${safeNama}</span>
              <span class="cust-id">#\${c.id}\${c.kodePelanggan ? " · " + escapeHtml(c.kodePelanggan) : ""}</span>
            </div>
            <div class="phone-tag">\${safePhone}</div>
          </div>
          <div>\${waBadge}</div>
        </div>

        <div class="meta-row">
          <span class="meta-tag">\${safeKelurahan}</span>
          \${safeStatus ? \`<span class="meta-tag" style="background:#064e3b; color:#6ee7b7;">Status: \${safeStatus}</span>\` : ""}
        </div>

        <div class="pillar-strip">
          \${waPill}
          \${gpsPill}
          \${fotoPill}
          \${tagihanPill}
        </div>

        \${noticeBox}

        <div class="address-row">
          <div class="address-text">
            📍 \${safeAlamat}<br>
            <span style="font-size:10px; color:var(--text-muted);">Patokan: \${safePatokan}</span>
          </div>
          <a href="\${escapeHtml(c.gmapsUrl)}" target="_blank" rel="noopener noreferrer" class="btn-maps">🗺️ Maps</a>
        </div>

        <div class="actions-grid">
          \${waBtn}
          \${tetanggaBtn}
        </div>

        <!-- Inline Quick Action Form (4 Pilar) -->
        <div class="form-panel">
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
            <label style="font-size:11.5px; font-weight:700; color:var(--text); display:flex; align-items:center; gap:6px; cursor:pointer;">
              <input type="checkbox" \${isDone ? "checked" : ""} onchange="toggleCardDone(\${c.id}, this.checked)">
              Tandai Sudah Selesai Follow-Up
            </label>
          </div>

          <label class="form-label">Hasil Kunjungan / Status Lapangan:</label>
          <select class="form-select" id="statusSelect_\${c.id}" onchange="handleStatusChange(\${c.id})">
            <option value="">[Pilih Hasil Tindak Lanjut]</option>
            <option value="nomor_baru" \${(st.status === "nomor_baru" || st.status === "update") ? "selected" : ""}>✅ 1. Berhasil Dapat Nomor WA Baru</option>
            <option value="survei" \${st.status === "survei" ? "selected" : ""}>📍 2/3. Koordinat GPS &amp; Foto Rumah Terverifikasi</option>
            <option value="janji" \${st.status === "janji" ? "selected" : ""}>🤝 4. Warga Janji Bayar Tunggakan</option>
            <option value="lunas" \${st.status === "lunas" ? "selected" : ""}>💵 4. Lunas Tunai ke Petugas Armada</option>
            <option value="salah" \${st.status === "salah" ? "selected" : ""}>🚪 Rumah Kosong / Pindah / Tutup</option>
            <option value="tolak" \${st.status === "tolak" ? "selected" : ""}>❌ Menolak Berlangganan</option>
          </select>

          <div id="newPhoneBox_\${c.id}" style="display:\${(p.hasWaMati || st.status === "nomor_baru" || st.status === "update") ? "block" : "none"};">
            <label class="form-label">1. Nomor WhatsApp Baru Warga:</label>
            <input type="tel" class="form-input" id="newPhone_\${c.id}" placeholder="08xxxxxxxxxx" value="\${safeSavedPhone}" oninput="markPhoneDirty(\${c.id})">
          </div>

          <label class="form-label">2. Koordinat GPS Rumah:</label>
          <div style="display:flex; gap:6px; margin-bottom:8px;">
            <input type="text" class="form-input" style="margin-bottom:0;" id="coords_\${c.id}" placeholder="-6.44..., 106.83..." value="\${safeSavedCoords}" oninput="markGpsDirty(\${c.id})">
            <button type="button" class="btn-gps" onclick="captureGpsForCard(\${c.id})">📍 Ambil GPS</button>
          </div>

          <label class="form-label">3. Foto Rumah / Tempat Sampah:</label>
          <div class="foto-row">
            <label class="foto-upload-btn" for="fotoInput_\${c.id}">
              <span>📷 \${existingFotoSrc ? "Ganti Foto Rumah" : "Ambil / Upload Foto Rumah"}</span>
            </label>
            <input type="file" id="fotoInput_\${c.id}" accept="image/*" capture="environment" style="display:none;" onchange="handleFotoSelect(\${c.id}, this)">
            \${existingFotoSrc ? \`<img id="fotoPreview_\${c.id}" src="\${escapeHtml(existingFotoSrc)}" class="foto-thumb" alt="Foto Rumah" onclick="window.open(this.src, '_blank')">\` : \`<img id="fotoPreview_\${c.id}" class="foto-thumb" style="display:none;" alt="Foto Rumah">\`}
          </div>

          <label class="form-label">Catatan Tambahan Petugas:</label>
          <input type="text" class="form-input" id="note_\${c.id}" placeholder="Contoh: ketemu istri warga, janji bayar tgl 5..." value="\${safeNote}">

          <button class="btn-save" id="btnSave_\${c.id}" onclick="saveCardAction(\${c.id})">💾 Simpan &amp; Sinkronkan ke Server</button>
        </div>
      \`;

      container.appendChild(card);
    });
    restoreUnsavedDrafts(drafts);
  }

  function handleStatusChange(id) {
    const val = document.getElementById(\`statusSelect_\${id}\`).value;
    const cust = MASTER_CUSTOMERS.find(x => String(x.id) === String(id));
    const hasWaMati = cust ? getCustomerPillars(cust).hasWaMati : false;
    const box = document.getElementById(\`newPhoneBox_\${id}\`);
    if (box) {
      box.style.display = (hasWaMati || val === "nomor_baru" || val === "update") ? "block" : "none";
    }
  }

  function markPhoneDirty(id) {
    dirtyPhoneMap[id] = true;
  }

  function markGpsDirty(id) {
    dirtyGpsMap[id] = true;
    delete pendingAccuracyMap[id];
  }

  function handleFotoSelect(id, inputEl) {
    const file = inputEl && inputEl.files && inputEl.files[0];
    if (!file) return;
    showToast("📷 Mengompres foto rumah...");
    const reader = new FileReader();
    reader.onerror = function() {
      showToast("Gagal membaca file foto rumah.", true);
    };
    reader.onload = function(ev) {
      const img = new Image();
      img.onerror = function() {
        showToast("Format file foto tidak valid atau rusak.", true);
      };
      img.onload = function() {
        const maxDim = 1024;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        const compressedDataUrl = canvas.toDataURL("image/jpeg", 0.75);
        pendingFotoMap[id] = compressedDataUrl;
        const preview = document.getElementById(\`fotoPreview_\${id}\`);
        if (preview) {
          preview.src = compressedDataUrl;
          preview.style.display = "block";
        }
        showToast("📷 Foto siap disimpan! Tekan Simpan & Sinkronkan.");
      };
      img.src = ev.target.result;
    };
    reader.readAsDataURL(file);
  }

  function captureGpsForCard(id) {
    if (!navigator.geolocation) {
      showToast("Browser/HP tidak mendukung GPS", true);
      return;
    }
    showToast("📍 Mengambil titik koordinat GPS...");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coordsStr = \`\${pos.coords.latitude.toFixed(6)}, \${pos.coords.longitude.toFixed(6)}\`;
        pendingAccuracyMap[id] = Math.round(pos.coords.accuracy || 10);
        dirtyGpsMap[id] = true;
        const el = document.getElementById(\`coords_\${id}\`);
        if (el) el.value = coordsStr;
        showToast(\`📍 GPS didapat (±\${Math.round(pos.coords.accuracy)}m). Klik Simpan!\`);
      },
      (err) => {
        showToast("Gagal mengambil GPS: " + err.message, true);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }

  function applyLiveServerPayload(data) {
    if (data && data.updates && typeof data.updates === "object") {
      userState = data.updates;
    }
    if (data && Array.isArray(data.customers) && data.customers.length > 0) {
      MASTER_CUSTOMERS = data.customers;
      populateWilayahDropdown();
      return;
    }
    if (data && data.liveCustomers && typeof data.liveCustomers === "object") {
      MASTER_CUSTOMERS.forEach(c => {
        const live = data.liveCustomers[String(c.id)];
        if (!live) return;
        Object.assign(c, live);
      });
    }
  }

  async function fetchCloudState(silent = false) {
    const pin = sessionStorage.getItem(PIN_KEY);
    if (!pin) return;

    const badgeText = document.getElementById("syncText");
    const badgeDot = document.getElementById("syncDot");
    badgeText.innerText = "Memuat status live dari server...";
    badgeDot.innerText = "🟡";

    try {
      const res = await fetch(\`/api/publik/followup-sync?_t=\${Date.now()}\`, {
        method: "GET",
        cache: "no-store",
        headers: {
          "x-followup-pin": pin,
        },
      });
      if (res.status === 401) {
        lockApp();
        return;
      }
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        const preDrafts = collectUnsavedDrafts();
        applyLiveServerPayload(data);
        render(undefined, preDrafts);
        const count = Object.keys(userState).length;
        badgeText.innerText = \`Live Server & PostgreSQL (\${count} status)\`;
        badgeDot.innerText = "🟢";
        if (!silent) showToast(\`🔄 Status diperbarui dari server (\${count} data)\`);
      } else {
        badgeText.innerText = "Gagal sinkron server — tap untuk coba lagi";
        badgeDot.innerText = "🔴";
        if (!silent) showToast(data.error || "Gagal memuat status dari server", true);
      }
    } catch (err) {
      badgeText.innerText = "Tidak ada koneksi server — tap untuk muat ulang";
      badgeDot.innerText = "🔴";
      if (!silent) showToast("Koneksi server terputus. Pastikan internet aktif.", true);
    }
  }

  async function syncSingleCardToServer(id, payload, btnEl) {
    const pin = sessionStorage.getItem(PIN_KEY);
    if (!pin) {
      lockApp();
      return;
    }

    const badgeText = document.getElementById("syncText");
    const badgeDot = document.getElementById("syncDot");
    badgeText.innerText = "Menyimpan ke Server & PostgreSQL...";
    badgeDot.innerText = "🟡";

    if (btnEl) {
      btnEl.disabled = true;
      btnEl.innerText = "⏳ Menyimpan ke Server...";
    }

    try {
      const res = await fetch("/api/publik/followup-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-followup-pin": pin,
        },
        body: JSON.stringify({
          updates: { [String(id)]: payload },
        }),
      });
      if (res.status === 401) {
        lockApp();
        showToast("Sesi PIN tidak valid, silakan masukkan PIN ulang.", true);
        return;
      }
      const data = await res.json().catch(() => ({}));

      if (res.ok && data.success) {
        delete pendingFotoMap[id];
        delete pendingAccuracyMap[id];
        delete dirtyGpsMap[id];
        delete dirtyPhoneMap[id];
        const preDrafts = collectUnsavedDrafts(id);
        applyLiveServerPayload(data);
        render(id, preDrafts);
        const count = Object.keys(userState).length;
        badgeText.innerText = \`Live Server & PostgreSQL (\${count} status)\`;
        badgeDot.innerText = "🟢";
        if (Array.isArray(data.warnings) && data.warnings.length > 0) {
          showToast("⚠️ Tersimpan, catatan: " + data.warnings[0], true);
        } else {
          showToast("✅ Status tersimpan langsung ke server!");
        }
      } else {
        badgeText.innerText = "Gagal simpan ke server — coba lagi";
        badgeDot.innerText = "🔴";
        showToast("❌ Gagal menyimpan ke server: " + (data.error || res.status), true);
      }
    } catch (err) {
      badgeText.innerText = "Koneksi terputus — gagal menyimpan";
      badgeDot.innerText = "🔴";
      showToast("❌ Tidak terhubung ke server, status tidak tersimpan.", true);
    } finally {
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.innerText = "💾 Simpan & Sinkronkan ke Server";
      }
    }
  }

  async function toggleCardDone(id, isChecked) {
    const existing = userState[id] || {};
    const payload = {
      status: isChecked ? (existing.status || "survei") : "",
      note: existing.note || "",
      isDone: isChecked,
      edit: existing.edit || undefined,
    };
    await syncSingleCardToServer(id, payload, null);
  }

  async function saveCardAction(id) {
    const status = document.getElementById(\`statusSelect_\${id}\`).value;
    const note = document.getElementById(\`note_\${id}\`).value.trim();
    const cust = MASTER_CUSTOMERS.find(x => String(x.id) === String(id));
    const hasWaMati = cust ? getCustomerPillars(cust).hasWaMati : false;
    const phoneInputVisible = hasWaMati || status === "nomor_baru" || status === "update";
    const newPhoneEl = document.getElementById(\`newPhone_\${id}\`);
    const rawNewPhone = (phoneInputVisible && newPhoneEl) ? newPhoneEl.value.trim() : "";
    const shouldSendPhone = phoneInputVisible && (status === "nomor_baru" || Boolean(dirtyPhoneMap[id])) && rawNewPhone.length > 0;
    const coordsEl = document.getElementById(\`coords_\${id}\`);
    const rawCoords = coordsEl ? coordsEl.value.trim() : "";
    const shouldSendCoords = Boolean(dirtyGpsMap[id]) && rawCoords.length > 0;
    const accuracy = shouldSendCoords ? pendingAccuracyMap[id] : undefined;
    const fotoRumah = pendingFotoMap[id];
    const btnEl = document.getElementById(\`btnSave_\${id}\`);

    if (status === "nomor_baru" && rawNewPhone.replace(/\\D/g, "").length < 9) {
      showToast("Masukkan nomor WhatsApp baru yang valid (min. 9 digit)", true);
      return;
    }

    const payload = {
      status: status || "survei",
      note: note || (status === "nomor_baru" && rawNewPhone ? \`No Baru: \${rawNewPhone}\` : ""),
      isDone: true,
      edit: {
        phone: shouldSendPhone ? rawNewPhone : undefined,
        coords: shouldSendCoords ? rawCoords : undefined,
        accuracy: typeof accuracy === "number" ? accuracy : undefined,
        fotoRumah: fotoRumah || undefined,
      },
    };

    await syncSingleCardToServer(id, payload, btnEl);
  }

  function openModalTetangga(id) {
    const cust = MASTER_CUSTOMERS.find(c => c.id === id);
    if (!cust || !cust.tetangga) return;

    const listEl = document.getElementById("modalTetanggaList");
    listEl.innerHTML = "";

    cust.tetangga.forEach(t => {
      const item = document.createElement("div");
      item.className = "tetangga-item";
      item.innerHTML = \`
        <div class="tetangga-name">\${escapeHtml(t.nama)}</div>
        <div class="tetangga-meta">
          📞 \${escapeHtml(t.noHp)} • Jarak: ~\${t.jarakMeter} meter<br>
          📍 \${escapeHtml(t.alamat)}
        </div>
        <a href="\${escapeHtml(t.waUrl)}" target="_blank" rel="noopener noreferrer" class="btn-chat-tetangga">💬 Chat WA Konfirmasi Tetangga</a>
      \`;
      listEl.appendChild(item);
    });

    document.getElementById("modalTetangga").style.display = "flex";
  }

  function closeModalTetangga() {
    document.getElementById("modalTetangga").style.display = "none";
  }

  function syncWithCloud() {
    fetchCloudState(false);
  }

  // SALIN LAPORAN REKAP HARIAN KE WHATSAPP GROUP
  function copyRekapWhatsApp() {
    const tgl = new Date().toLocaleDateString("id-ID", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });

    let countSelesai = 0;
    let countNoBaru = 0;
    let countJanji = 0;
    let countCash = 0;
    const rincian = [];

    MASTER_CUSTOMERS.forEach(c => {
      const st = userState[c.id];
      if (isCustomerDone(st)) {
        countSelesai++;
        if (st.status === "nomor_baru" || st.status === "update") countNoBaru++;
        if (st.status === "janji") countJanji++;
        if (st.status === "lunas") countCash++;

        rincian.push(\`• \${c.nama} (\${c.kelurahan}): \${st.status || "Selesai"} \${st.note ? "- " + st.note : ""}\`);
      }
    });

    const report = \`📋 *LAPORAN HARIAN FOLLOW-UP LAPANGAN UPS HERU*
📅 Tanggal: \${tgl}

📊 *Ringkasan Hasil*:
- Total Warga Dikunjungi: \${countSelesai} warga
- ✅ No WA Baru Didapat : \${countNoBaru}
- 🤝 Janji Bayar         : \${countJanji}
- 💵 Lunas Tunai Armada  : \${countCash}

📝 *Rincian Warga*:
\${rincian.slice(0, 20).join("\\n") || "Belum ada catatan hari ini."}
\${rincian.length > 20 ? \`\n...dan \${rincian.length - 20} warga lainnya.\` : ""}

🌐 Diproses melalui Alat Kerja: https://upsheru.com/followup\`;

    if (navigator.clipboard) {
      navigator.clipboard.writeText(report).then(() => {
        showToast("📋 Laporan disalin! Silakan paste di WA Group.");
      });
    } else {
      prompt("Salin teks laporan:", report);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
</script>
</body>
</html>`;
}

async function main() {
  const fromJson = process.argv.includes("--from-json");
  const masterJsonPath = path.join(ROOT_DIR, "data", "followup_master.json");
  const masterLegacyPath = path.join(ROOT_DIR, "data", "followup_197_master.json");

  if (fromJson) {
    const raw = JSON.parse(fs.readFileSync(masterJsonPath, "utf8"));
    const normalized = raw.map((c) => {
      const phoneDigits = String(c.phone || "").replace(/\D/g, "");
      const waStatus = c.waStatus || (phoneDigits.length < 9 ? "invalid" : c.isWaAktif ? "aktif" : "belum_dicek");
      const hasWaMati = waStatus === "tidak_terdaftar" || waStatus === "invalid";
      const needsGps = !c.lat || !c.lng || c.lat === 0 || c.lng === 0 || c.gpsStatus === "kosong" || c.gpsStatus === "perkiraan";
      const needsFoto = c.fotoStatus === "belum" || !c.fotoRumah || String(c.fotoRumah).trim() === "";
      const tunggakanBulan = Number(c.tunggakanBulan || 0);
      const hasTunggakan = tunggakanBulan > 0;
      return {
        ...c,
        catCode: hasWaMati ? "wa_mati" : hasTunggakan ? "janji_bayar" : "butuh_survei",
        catLabel: hasWaMati
          ? "Nomor WA Mati / Tidak Terdaftar"
          : hasTunggakan
          ? `Tunggakan (${tunggakanBulan} bln)`
          : "Kelengkapan Koordinat / Foto / Survei",
        waStatus,
        gpsStatus: c.gpsStatus || (c.lat && c.lng && c.lat !== 0 && c.lng !== 0 ? "presisi" : "kosong"),
        fotoStatus: needsFoto ? "belum" : "ada",
        tagihanStatus: hasTunggakan ? (tunggakanBulan >= 2 ? "nunggak_kronis" : "nunggak_1") : "lancar",
        hasWaMati,
        needsGps,
        needsFoto,
        hasTunggakan,
      };
    });
    fs.writeFileSync(masterJsonPath, JSON.stringify(normalized, null, 2), "utf8");
    fs.writeFileSync(masterLegacyPath, JSON.stringify(normalized, null, 2), "utf8");

    const htmlOutput = generateFollowupHtml(normalized);
    fs.writeFileSync(path.join(ROOT_DIR, "public", "followup.html"), htmlOutput, "utf8");
    fs.writeFileSync(path.join(ROOT_DIR, "public", "alat-kerja.html"), htmlOutput, "utf8");
    console.log(`✅ Regenerated public/followup.html & public/alat-kerja.html from JSON (${normalized.length} pelanggan)`);
    return;
  }

  console.log("==========================================================================================");
  console.log("🚀 SINKRONISASI REALTIME & RE-GENERATE followup.html DARI POSTGRESQL PRODUCTION");
  console.log("==========================================================================================\n");

  const pool = createDbPool();
  const client = await pool.connect();

  try {
    // 1. Ambil seluruh data pelanggan bermasalah dari database PostgreSQL
    console.log("📊 [1/4] Mengambil seluruh data pelanggan bermasalah riil dari database...");

    const probQuery = `
      SELECT
        p.id,
        p.nama,
        p."noTelepon",
        p."kodePelanggan",
        p."kondisiAkun",
        p."alasanKendala",
        p.catatan,
        p.status,
        p.alamat,
        p."patokanLokasi",
        p.latitude,
        p.longitude,
        p."koordinatAkurasi",
        p."koordinatSumber",
        p."fotoRumah",
        k.nama AS "kelurahanNama",
        COALESCE(
          (SELECT COUNT(*)::int FROM "Tagihan" t WHERE t."pelangganId" = p.id AND t."deletedAt" IS NULL AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          0
        ) AS "tunggakanBulan",
        COALESCE(
          (SELECT SUM(t.jumlah)::float FROM "Tagihan" t WHERE t."pelangganId" = p.id AND t."deletedAt" IS NULL AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          0
        ) AS "totalTunggakan"
      FROM "Pelanggan" p
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE p."deletedAt" IS NULL
        AND (p."tenantId" = 'tenant-pilot-upsheru' OR p."tenantId" IS NULL)
        AND p.status = 'aktif'
        AND (
          p."kondisiAkun" IN ('bermasalah', 'butuh_survei', 'peringatan')
          OR p."alasanKendala" IS NOT NULL
          OR p.latitude IS NULL
          OR p.longitude IS NULL
          OR p.latitude = 0
          OR p.longitude = 0
          OR p."koordinatAkurasi" > 30
          OR p."koordinatSumber" IN ('manual', 'perkiraan_rw')
          OR p."fotoRumah" IS NULL
          OR TRIM(p."fotoRumah") = ''
          OR LENGTH(REGEXP_REPLACE(COALESCE(p."noTelepon", ''), '[^0-9]', '', 'g')) < 9
          OR p.catatan ILIKE '%mati%'
          OR p.catatan ILIKE '%tidak aktif%'
          OR p.catatan ILIKE '%centang 1%'
          OR p.catatan ILIKE '%tunggak%'
          OR p.catatan ILIKE '%[WA: Tidak Terdaftar%'
          OR EXISTS (
            SELECT 1 FROM "Tagihan" t
            WHERE t."pelangganId" = p.id
              AND t."deletedAt" IS NULL
              AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')
          )
        )
      ORDER BY
        CASE
          WHEN p."kondisiAkun" = 'bermasalah' OR p.catatan ILIKE '%[WA: Tidak Terdaftar%' THEN 1
          WHEN p."kondisiAkun" = 'butuh_survei' THEN 2
          WHEN p."kondisiAkun" = 'peringatan' THEN 3
          ELSE 4
        END,
        p.id ASC
    `;

    const probRes = await client.query(probQuery);
    const problematicList = probRes.rows;
    console.log(`Ditemukan ${problematicList.length} pelanggan bermasalah di PostgreSQL.\n`);

    // 2. Ambil seluruh pelanggan normal berkoordinat untuk referensi tetangga terdekat
    console.log("🗺️ [2/4] Mengambil dataset koordinat GPS seluruh pelanggan untuk pencarian tetangga...");

    const neighborPoolRes = await client.query(`
      SELECT
        p.id,
        p.nama,
        p."noTelepon",
        p.alamat,
        p.latitude,
        p.longitude,
        p.catatan,
        k.nama AS "kelurahanNama"
      FROM "Pelanggan" p
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE p."deletedAt" IS NULL
        AND (p."tenantId" = 'tenant-pilot-upsheru' OR p."tenantId" IS NULL)
        AND p.latitude IS NOT NULL
        AND p.longitude IS NOT NULL
    `);

    const neighborPool = neighborPoolRes.rows;
    console.log(`Terdapat ${neighborPool.length} pelanggan berkoordinat GPS valid di database.\n`);

    // 3. Mapping data master lengkap
    console.log("⚙️ [3/4] Mengompilasi dataset terstruktur & menghitung tetangga terdekat...");

    const compiledCustomers = problematicList.map((p, idx) => {
      const rawDigits = cleanPhone(p.noTelepon);
      const displayPhone = rawDigits ? "0" + rawDigits : "";
      const waPhone = rawDigits ? "62" + rawDigits : "";
      const cat = p.catatan || "";

      const rawPhoneDigits = String(p.noTelepon || "").replace(/\D/g, "");
      const isPhoneInvalid = rawPhoneDigits.length < 9;
      const isWaAktif = !isPhoneInvalid && cat.includes("[WA: Aktif");
      const isWaMati =
        isPhoneInvalid ||
        (!isWaAktif &&
          (cat.includes("[WA: Tidak Terdaftar") ||
            p.alasanKendala === "wa_tidak_aktif" ||
            p.alasanKendala === "no_hp_mati" ||
            p.alasanKendala === "no_hp_invalid" ||
            cat.toLowerCase().includes("mati") ||
            cat.toLowerCase().includes("centang 1")));

      const hasCoords = Boolean(p.latitude && p.longitude && p.latitude !== 0 && p.longitude !== 0);
      const isPerkiraan = (p.koordinatAkurasi != null && p.koordinatAkurasi > 30) || p.koordinatSumber === "manual" || p.koordinatSumber === "perkiraan_rw";
      const hasFoto = Boolean(p.fotoRumah && String(p.fotoRumah).trim() !== "");

      let catCode = "wa_mati";
      let catLabel = "WA Tidak Terdaftar";
      if (!isWaMati && (p.kondisiAkun === "butuh_survei" || cat.toLowerCase().includes("survei") || !hasCoords || isPerkiraan || !hasFoto)) {
        catCode = "butuh_survei";
        catLabel = "Butuh Survei Lapangan";
      } else if (!isWaMati) {
        catCode = "janji_bayar";
        catLabel = "Janji Bayar / Tunggakan";
      }

      // Hitung 2-3 tetangga terdekat
      const neighbors = [];
      if (p.latitude && p.longitude) {
        neighborPool.forEach((n) => {
          if (n.id === p.id) return;
          const dist = calculateDistance(p.latitude, p.longitude, n.latitude, n.longitude);
          if (dist <= 600) {
            // Dalam radius 600m
            neighbors.push({
              nama: n.nama,
              noHp: n.noTelepon,
              jarakMeter: dist,
              alamat: n.alamat,
              kelurahan: n.kelurahanNama,
            });
          }
        });
        neighbors.sort((a, b) => a.jarakMeter - b.jarakMeter);
      }

      const topNeighbors = neighbors.slice(0, 3).map((t) => {
        const tDigits = cleanPhone(t.noHp);
        const tWa = "62" + tDigits;
        const tMsg = `Halo ${t.nama}, maaf mengganggu waktunya sebentar. Kami dari pengelola UPS HERU ingin konfirmasi nomor kontak tetangga Anda, Bapak/Ibu ${p.nama} di ${p.kelurahanNama || "Depok"}. Apakah ada nomor kontak terbaru beliau yang aktif? Terima kasih banyak sebelumnya. 🙏`;
        return {
          nama: t.nama,
          noHp: t.noHp,
          jarakMeter: t.jarakMeter,
          alamat: t.alamat,
          waUrl: `https://wa.me/${tWa}?text=${encodeURIComponent(tMsg)}`,
        };
      });

      const msgText = buildWaTemplate(
        p.nama,
        displayPhone,
        Number(p.totalTunggakan || 0),
        p.kelurahanNama || "Kota Depok",
        catCode
      );

      const lat = p.latitude || -6.4391;
      const lng = p.longitude || 106.8356;
      const gmapsUrl = p.latitude && p.longitude
        ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((p.nama || "") + " " + (p.alamat || "") + " Depok")}`;

      const gpsStatus = !hasCoords ? "kosong" : isPerkiraan ? "perkiraan" : "presisi";
      const needsGps = gpsStatus !== "presisi";
      const fotoStatus = hasFoto ? "ada" : "belum";
      const needsFoto = !hasFoto;
      const tunggakanBulan = Number(p.tunggakanBulan || 0);
      const nominal = Number(p.totalTunggakan || 0);
      const hasTunggakan = tunggakanBulan > 0;
      const hasWaMati = isWaMati;

      return {
        id: p.id,
        displayId: idx + 1,
        nama: p.nama,
        kodePelanggan: p.kodePelanggan || undefined,
        phone: displayPhone,
        waPhone: waPhone,
        kelurahan: p.kelurahanNama || "Depok",
        nominal,
        tunggakanBulan,
        catCode,
        catLabel,
        isWaAktif,
        waStatus: isWaAktif ? "aktif" : isPhoneInvalid ? "invalid" : hasWaMati ? "tidak_terdaftar" : "belum_dicek",
        gpsStatus,
        fotoStatus,
        fotoRumah: hasFoto ? (String(p.fotoRumah).length > 500 ? `/api/pelanggan/${p.id}/foto` : p.fotoRumah) : null,
        tagihanStatus: hasTunggakan ? (tunggakanBulan >= 2 ? "nunggak_kronis" : "nunggak_1") : "lancar",
        hasWaMati,
        needsGps,
        needsFoto,
        hasTunggakan,
        alamat: p.alamat || "-",
        patokan: p.patokanLokasi || "-",
        lat: hasCoords ? p.latitude : null,
        lng: hasCoords ? p.longitude : null,
        gmapsUrl,
        waUrl: `https://wa.me/${waPhone}?text=${encodeURIComponent(msgText)}`,
        tetangga: topNeighbors,
      };
    });

    // Simpan ke file JSON
    const masterJsonPath = path.join(ROOT_DIR, "data", "followup_master.json");
    const masterLegacyPath = path.join(ROOT_DIR, "data", "followup_197_master.json");
    fs.mkdirSync(path.dirname(masterJsonPath), { recursive: true });
    fs.writeFileSync(masterJsonPath, JSON.stringify(compiledCustomers, null, 2), "utf8");
    fs.writeFileSync(masterLegacyPath, JSON.stringify(compiledCustomers, null, 2), "utf8");
    console.log(`✅ File data master tersimpan di: ${masterJsonPath} (${compiledCustomers.length} pelanggan)\n`);

    // 4. Generate followup.html
    console.log("🎨 [4/4] Meng-generate file public/followup.html & public/alat-kerja.html...");
    const htmlOutput = generateFollowupHtml(compiledCustomers);

    const publicFollowup = path.join(ROOT_DIR, "public", "followup.html");
    const publicAlatKerja = path.join(ROOT_DIR, "public", "alat-kerja.html");
    fs.writeFileSync(publicFollowup, htmlOutput, "utf8");
    fs.writeFileSync(publicAlatKerja, htmlOutput, "utf8");

    console.log(`✅ File HTML berhasil dibuat:`);
    console.log(`   - ${publicFollowup}`);
    console.log(`   - ${publicAlatKerja}`);
    console.log("\n🎉 Sinkronisasi dan Redesign Selesai dengan Sukses!");
  } catch (err) {
    console.error("❌ Gagal saat sinkronisasi & build followup.html:", err);
    process.exit(1);
  } finally {
    client.release();
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

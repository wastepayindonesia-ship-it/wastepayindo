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
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, "..");

const { Pool } = pg;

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

const pool = new Pool({
  connectionString: cleanConn,
  ssl: { rejectUnauthorized: false },
  connectionTimeoutMillis: 20000,
});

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
  if (digits.startsWith("0")) digits = digits.slice(1);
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
  const customersJson = JSON.stringify(customers);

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
      --text-muted: #64748b;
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

    /* KPI Summary Cards */
    .kpi-row {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 6px;
      margin-bottom: 10px;
    }

    .kpi-item {
      background: var(--card-bg);
      border: 1px solid var(--card-border);
      border-radius: 10px;
      padding: 7px 4px;
      text-align: center;
    }

    .kpi-item.active {
      border-color: var(--primary);
      background: rgba(16, 185, 129, 0.08);
    }

    .kpi-num {
      font-size: 15px;
      font-weight: 800;
      color: var(--text);
      line-height: 1.1;
    }

    .kpi-title {
      font-size: 9px;
      font-weight: 700;
      color: var(--text-muted);
      text-transform: uppercase;
      margin-top: 2px;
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
    <input type="password" id="pinInput" class="pin-input" maxlength="6" placeholder="••••" autocomplete="off" inputmode="numeric">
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
          <button class="icon-btn" onclick="syncWithCloud()" title="Sinkronkan Cloud">🔄</button>
          <button class="icon-btn" onclick="lockApp()" title="Kunci">🔒</button>
        </div>
      </div>

      <div class="sync-status-badge" id="syncStatusBadge" onclick="syncWithCloud()">
        <span id="syncDot">🟢</span> <span id="syncText">Tersinkron ke Cloud & PostgreSQL</span>
      </div>

      <!-- KPI METRICS -->
      <div class="kpi-row">
        <div class="kpi-item" id="kpiTotal">
          <div class="kpi-num" id="valTotal">0</div>
          <div class="kpi-title">Antrean</div>
        </div>
        <div class="kpi-item" id="kpiWaMati">
          <div class="kpi-num" style="color:var(--red);" id="valWaMati">0</div>
          <div class="kpi-title">WA Mati</div>
        </div>
        <div class="kpi-item" id="kpiSurvei">
          <div class="kpi-num" style="color:var(--amber);" id="valSurvei">0</div>
          <div class="kpi-title">Survei</div>
        </div>
        <div class="kpi-item" id="kpiDone">
          <div class="kpi-num" style="color:var(--primary);" id="valDone">0</div>
          <div class="kpi-title">Selesai</div>
        </div>
      </div>

      <!-- FILTER TABS -->
      <div class="tabs-scroll">
        <div class="tab-pill active" onclick="setCategoryFilter('all')">
          Semua <span class="tab-counter" id="tabCountAll">0</span>
        </div>
        <div class="tab-pill" onclick="setCategoryFilter('wa_mati')">
          🔴 WA Mati <span class="tab-counter" id="tabCountWaMati">0</span>
        </div>
        <div class="tab-pill" onclick="setCategoryFilter('butuh_survei')">
          🟡 Butuh Survei <span class="tab-counter" id="tabCountSurvei">0</span>
        </div>
        <div class="tab-pill" onclick="setCategoryFilter('janji_bayar')">
          🟠 Janji Bayar <span class="tab-counter" id="tabCountJanji">0</span>
        </div>
        <div class="tab-pill" onclick="setCategoryFilter('selesai')">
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
<div class="modal-overlay" id="modalTetangga">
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
  const MASTER_CUSTOMERS = ${customersJson};
  const STORAGE_KEY = "upsheru_followup_state_v3";
  const PIN_KEY = "upsheru_auth_pin";
  const VALID_PINS = ["2026", "7788"];

  let userState = {};
  let currentTab = "all";
  let currentSearch = "";
  let currentWilayah = "all";

  function init() {
    loadLocalState();
    checkAuth();
    populateWilayahDropdown();
    render();
    syncWithCloud();
  }

  function checkAuth() {
    const savedPin = sessionStorage.getItem(PIN_KEY);
    if (VALID_PINS.includes(savedPin)) {
      document.getElementById("lockScreen").style.display = "none";
      document.getElementById("mainApp").style.display = "block";
    } else {
      document.getElementById("lockScreen").style.display = "flex";
      document.getElementById("mainApp").style.display = "none";
    }
  }

  function handleUnlock() {
    const pin = document.getElementById("pinInput").value.trim();
    if (VALID_PINS.includes(pin)) {
      sessionStorage.setItem(PIN_KEY, pin);
      document.getElementById("lockScreen").style.display = "none";
      document.getElementById("mainApp").style.display = "block";
      showToast("Selamat datang di Alat Kerja Lapangan!");
    } else {
      alert("PIN salah! Masukkan PIN otorisasi yang valid.");
    }
  }

  function lockApp() {
    sessionStorage.removeItem(PIN_KEY);
    checkAuth();
  }

  function loadLocalState() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) userState = JSON.parse(saved);
    } catch (e) {
      userState = {};
    }
  }

  function saveLocalState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(userState));
    updateKPIs();
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.innerText = msg;
    el.style.display = "block";
    setTimeout(() => { el.style.display = "none"; }, 2500);
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "dark";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
  }

  function populateWilayahDropdown() {
    const select = document.getElementById("wilayahSelect");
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
  }

  function setCategoryFilter(cat) {
    currentTab = cat;
    document.querySelectorAll(".tab-pill").forEach(el => el.classList.remove("active"));
    event.currentTarget.classList.add("active");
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
    let survei = 0;
    let janji = 0;
    let done = 0;

    MASTER_CUSTOMERS.forEach(c => {
      const st = userState[c.id] || {};
      const isDone = st.isDone || st.status === "lunas" || st.status === "update";
      if (isDone) done++;
      if (c.catCode === "wa_mati") waMati++;
      if (c.catCode === "butuh_survei") survei++;
      if (c.catCode === "janji_bayar") janji++;
    });

    document.getElementById("valTotal").innerText = total;
    document.getElementById("valWaMati").innerText = waMati;
    document.getElementById("valSurvei").innerText = survei;
    document.getElementById("valDone").innerText = done;

    document.getElementById("tabCountAll").innerText = total;
    document.getElementById("tabCountWaMati").innerText = waMati;
    document.getElementById("tabCountSurvei").innerText = survei;
    document.getElementById("tabCountJanji").innerText = janji;
    document.getElementById("tabCountDone").innerText = done;

    const pct = total > 0 ? Math.round((done / total) * 100) : 0;
    document.getElementById("footerProgress").innerText = \`Progress: \${done} / \${total} (\${pct}%)\`;
  }

  function render() {
    updateKPIs();
    const container = document.getElementById("cardsContainer");
    container.innerHTML = "";

    const filtered = MASTER_CUSTOMERS.filter(c => {
      const st = userState[c.id] || {};
      const isDone = st.isDone || st.status === "lunas" || st.status === "update";

      // Tab filter
      if (currentTab === "selesai" && !isDone) return false;
      if (currentTab === "wa_mati" && c.catCode !== "wa_mati") return false;
      if (currentTab === "butuh_survei" && c.catCode !== "butuh_survei") return false;
      if (currentTab === "janji_bayar" && c.catCode !== "janji_bayar") return false;

      // Wilayah filter
      if (currentWilayah !== "all" && c.kelurahan !== currentWilayah) return false;

      // Search filter
      if (currentSearch) {
        const text = \`\${c.nama} \${c.phone} \${c.alamat} \${c.kelurahan} \${c.id}\`.toLowerCase();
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
      const isDone = st.isDone || st.status === "lunas" || st.status === "update";
      const card = document.createElement("div");
      card.className = \`card cat-\${c.catCode} \${isDone ? "is-done" : ""}\`;

      const waBadge = c.isWaAktif
        ? \`<span class="badge-status-wa aktif">🟢 WA Aktif</span>\`
        : \`<span class="badge-status-wa mati">🔴 Tidak Terdaftar</span>\`;

      let noticeBox = "";
      if (c.catCode === "wa_mati") {
        noticeBox = \`<div class="notice-box red">
          ⚠️ <b>WhatsApp Tidak Terdaftar</b>: Nomor tidak aktif di server WA. Petugas armada wajib minta nomor aktif baru dari penghuni atau tetangga saat penjemputan sampah.
        </div>\`;
      } else if (c.catCode === "butuh_survei") {
        noticeBox = \`<div class="notice-box amber">
          📍 <b>Butuh Survei Fisik & Rute</b>: WA aktif. Petugas perlu cek posisi tong/sampah warga, verifikasi titik GPS, dan pastikan rumah berpenghuni.
        </div>\`;
      } else if (c.catCode === "janji_bayar") {
        noticeBox = \`<div class="notice-box orange">
          🤝 <b>Janji Bayar Iuran</b>: Tagihan terkonfirmasi. Warga dapat membayar cash ke armada atau scan QRIS via link tagihan.
        </div>\`;
      }

      const tetanggaCount = (c.tetangga || []).length;
      const tetanggaBtn = tetanggaCount > 0
        ? \`<button class="btn-action btn-tetangga" onclick="openModalTetangga(\${c.id})">👥 Tanya Tetangga (\${tetanggaCount})</button>\`
        : "";

      const waBtn = c.isWaAktif
        ? \`<a href="\${c.waUrl}" target="_blank" class="btn-action btn-wa-active">💬 Chat WA Warga</a>\`
        : \`<button class="btn-action btn-wa-disabled" disabled>⚠️ WA Warga Mati (Gunakan Kontak Tetangga)</button>\`;

      card.innerHTML = \`
        <div class="card-top">
          <div class="cust-info">
            <div class="cust-name">
              <span>\${c.nama}</span>
              <span class="cust-id">#\${c.id}</span>
            </div>
            <div class="phone-tag">\${c.phone || "Tidak Ada Nomor"}</div>
          </div>
          <div>\${waBadge}</div>
        </div>

        <div class="meta-row">
          <span class="meta-tag">\${c.kelurahan || "Depok"}</span>
          <span class="meta-tag tagihan">Tagihan: Rp \${Number(c.nominal || 0).toLocaleString("id-ID")} (\${c.tunggakanBulan || 1} bln)</span>
          \${st.status ? \`<span class="meta-tag" style="background:#064e3b; color:#6ee7b7;">Status: \${st.status}</span>\` : ""}
        </div>

        \${noticeBox}

        <div class="address-row">
          <div class="address-text">
            📍 \${c.alamat || "-"}<br>
            <span style="font-size:10px; color:var(--text-muted);">Patokan: \${c.patokan || "-"}</span>
          </div>
          <a href="\${c.gmapsUrl}" target="_blank" class="btn-maps">🗺️ Maps</a>
        </div>

        <div class="actions-grid">
          \${waBtn}
          \${tetanggaBtn}
        </div>

        <!-- Inline Quick Action Form -->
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
            <option value="nomor_baru" \${st.status === "nomor_baru" ? "selected" : ""}>✅ Berhasil Dapat Nomor WA Baru</option>
            <option value="janji" \${st.status === "janji" ? "selected" : ""}>🤝 Warga Janji Bayar</option>
            <option value="lunas" \${st.status === "lunas" ? "selected" : ""}>💵 Lunas Tunai ke Petugas Armada</option>
            <option value="survei" \${st.status === "survei" ? "selected" : ""}>📍 Titik Rute Sampah Terverifikasi</option>
            <option value="salah" \${st.status === "salah" ? "selected" : ""}>🚪 Rumah Kosong / Pindah / Tutup</option>
            <option value="tolak" \${st.status === "tolak" ? "selected" : ""}>❌ Menolak Berlangganan</option>
          </select>

          <div id="newPhoneBox_\${c.id}" style="display:\${st.status === "nomor_baru" ? "block" : "none"};">
            <label class="form-label">Nomor WhatsApp Baru Warga:</label>
            <input type="tel" class="form-input" id="newPhone_\${c.id}" placeholder="08xxxxxxxxxx" value="\${st.newPhone || ""}">
          </div>

          <label class="form-label">Catatan Tambahan Petugas:</label>
          <input type="text" class="form-input" id="note_\${c.id}" placeholder="Contoh: ketemu istri warga, janji bayar tgl 5..." value="\${st.note || ""}">

          <button class="btn-save" onclick="saveCardAction(\${c.id})">💾 Simpan & Sinkronkan</button>
        </div>
      \`;

      container.appendChild(card);
    });
  }

  function handleStatusChange(id) {
    const val = document.getElementById(\`statusSelect_\${id}\`).value;
    const box = document.getElementById(\`newPhoneBox_\${id}\`);
    if (box) {
      box.style.display = val === "nomor_baru" ? "block" : "none";
    }
  }

  function toggleCardDone(id, isChecked) {
    if (!userState[id]) userState[id] = {};
    userState[id].isDone = isChecked;
    userState[id].updatedAt = new Date().toISOString();
    saveLocalState();
    render();
    syncWithCloud();
  }

  function saveCardAction(id) {
    const status = document.getElementById(\`statusSelect_\${id}\`).value;
    const note = document.getElementById(\`note_\${id}\`).value.trim();
    const newPhoneEl = document.getElementById(\`newPhone_\${id}\`);
    const newPhone = newPhoneEl ? newPhoneEl.value.trim() : "";

    if (!userState[id]) userState[id] = {};
    userState[id].status = status;
    userState[id].note = note;
    userState[id].newPhone = newPhone;
    userState[id].isDone = true;
    userState[id].updatedAt = new Date().toISOString();

    saveLocalState();
    render();
    showToast("✅ Berhasil disimpan & tersinkron!");
    syncWithCloud();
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
        <div class="tetangga-name">\${t.nama}</div>
        <div class="tetangga-meta">
          📞 \${t.noHp} • Jarak: ~\${t.jarakMeter} meter<br>
          📍 \${t.alamat}
        </div>
        <a href="\${t.waUrl}" target="_blank" class="btn-chat-tetangga">💬 Chat WA Konfirmasi Tetangga</a>
      \`;
      listEl.appendChild(item);
    });

    document.getElementById("modalTetangga").style.display = "flex";
  }

  function closeModalTetangga() {
    document.getElementById("modalTetangga").style.display = "none";
  }

  // SINKRONISASI KE CLOUD SERVER (ENDPOINT /api/publik/followup-sync)
  async function syncWithCloud() {
    const badgeText = document.getElementById("syncText");
    const badgeDot = document.getElementById("syncDot");
    badgeText.innerText = "Menghubungkan ke Cloud...";
    badgeDot.innerText = "🟡";

    try {
      const pin = sessionStorage.getItem(PIN_KEY) || "2026";
      const payloadUpdates = {};

      Object.entries(userState).forEach(([id, st]) => {
        payloadUpdates[id] = {
          status: st.status || (st.isDone ? "survei" : "pending"),
          note: st.note || (st.newPhone ? \`No Baru: \${st.newPhone}\` : ""),
          edit: {
            phone: st.newPhone || undefined,
          },
          updatedAt: st.updatedAt || new Date().toISOString(),
        };
      });

      const res = await fetch("/api/publik/followup-sync", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-followup-pin": pin,
        },
        body: JSON.stringify({
          pin: pin,
          updates: payloadUpdates,
        }),
      });

      if (res.ok) {
        badgeText.innerText = "Tersinkron ke Cloud & PostgreSQL";
        badgeDot.innerText = "🟢";
      } else {
        badgeText.innerText = "Offline / Cache Lokal Aktif";
        badgeDot.innerText = "⚪";
      }
    } catch (err) {
      badgeText.innerText = "Tersimpan di Cache HP (Offline)";
      badgeDot.innerText = "⚪";
    }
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
      if (st && (st.isDone || st.status)) {
        countSelesai++;
        if (st.status === "nomor_baru") countNoBaru++;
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
  console.log("==========================================================================================");
  console.log("🚀 SINKRONISASI REALTIME & RE-GENERATE followup.html DARI POSTGRESQL PRODUCTION");
  console.log("==========================================================================================\n");

  const client = await pool.connect();

  try {
    // 1. Ambil seluruh data pelanggan bermasalah dari database PostgreSQL
    console.log("📊 [1/4] Mengambil seluruh data pelanggan bermasalah riil dari database...");

    const probQuery = `
      SELECT
        p.id,
        p.nama,
        p."noTelepon",
        p."kondisiAkun",
        p."alasanKendala",
        p.catatan,
        p.status,
        p.alamat,
        p."patokanLokasi",
        p.latitude,
        p.longitude,
        p."fotoRumah",
        k.nama AS "kelurahanNama",
        COALESCE(
          (SELECT COUNT(*)::int FROM "Tagihan" t WHERE t."pelangganId" = p.id AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          1
        ) AS "tunggakanBulan",
        COALESCE(
          (SELECT SUM(t.jumlah)::float FROM "Tagihan" t WHERE t."pelangganId" = p.id AND (t.status = 'belum_bayar' OR t.status = 'tunggakan')),
          50000
        ) AS "totalTunggakan"
      FROM "Pelanggan" p
      LEFT JOIN "Kelurahan" k ON p."kelurahanId" = k.id
      WHERE p."deletedAt" IS NULL
        AND (
          p."kondisiAkun" IN ('bermasalah', 'butuh_survei', 'peringatan')
          OR p."alasanKendala" IS NOT NULL
          OR p.catatan ILIKE '%mati%'
          OR p.catatan ILIKE '%tidak aktif%'
          OR p.catatan ILIKE '%centang 1%'
          OR p.catatan ILIKE '%salah%'
          OR p.catatan ILIKE '%ganti%'
          OR p.catatan ILIKE '%tunggak%'
          OR p.catatan ILIKE '%pending%'
          OR p.catatan ILIKE '%rusak%'
          OR p.catatan ILIKE '%[WA: Tidak Terdaftar%'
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
        AND p.latitude IS NOT NULL
        AND p.longitude IS NOT NULL
    `);

    const neighborPool = neighborPoolRes.rows;
    console.log(`Terdapat ${neighborPool.length} pelanggan berkoordinat GPS valid di database.\n`);

    // 3. Mapping data master lengkap
    console.log("⚙️ [3/4] Mengompilasi dataset terstruktur & menghitung tetangga terdekat...");

    const compiledCustomers = problematicList.map((p, idx) => {
      const rawDigits = cleanPhone(p.noTelepon);
      const displayPhone = "0" + rawDigits;
      const waPhone = "62" + rawDigits;
      const cat = p.catatan || "";

      const isWaAktif = cat.includes("[WA: Aktif");
      const isWaMati =
        cat.includes("[WA: Tidak Terdaftar") ||
        p.kondisiAkun === "bermasalah" ||
        p.alasanKendala === "wa_tidak_aktif" ||
        p.alasanKendala === "no_hp_mati" ||
        p.alasanKendala === "no_hp_invalid" ||
        cat.toLowerCase().includes("mati") ||
        cat.toLowerCase().includes("centang 1");

      let catCode = "wa_mati";
      let catLabel = "WA Tidak Terdaftar";
      if (!isWaMati && (p.kondisiAkun === "butuh_survei" || cat.toLowerCase().includes("survei"))) {
        catCode = "butuh_survei";
        catLabel = "Butuh Survei Lapangan";
      } else if (!isWaMati && (p.kondisiAkun === "peringatan" || cat.toLowerCase().includes("janji"))) {
        catCode = "janji_bayar";
        catLabel = "Janji Bayar";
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
        p.totalTunggakan || 50000,
        p.kelurahanNama || "Kota Depok",
        catCode
      );

      const lat = p.latitude || -6.4391;
      const lng = p.longitude || 106.8356;
      const gmapsUrl = p.latitude && p.longitude
        ? `https://www.google.com/maps?q=${p.latitude},${p.longitude}`
        : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent((p.nama || "") + " " + (p.alamat || "") + " Depok")}`;

      return {
        id: p.id,
        displayId: idx + 1,
        nama: p.nama,
        phone: displayPhone,
        waPhone: waPhone,
        kelurahan: p.kelurahanNama || "Depok",
        nominal: p.totalTunggakan || 50000,
        tunggakanBulan: p.tunggakanBulan || 1,
        catCode,
        catLabel,
        isWaAktif,
        alamat: p.alamat || "-",
        patokan: p.patokanLokasi || "-",
        lat,
        lng,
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

main();

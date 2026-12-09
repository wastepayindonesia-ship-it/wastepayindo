import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck, Lock, MapPin, Camera, Trash2, ArrowLeft } from "lucide-react";
import { getBrandConfig } from "@/lib/brand";

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: `Kebijakan Privasi | ${brand.name}`,
    description: `Kebijakan Privasi & Perlindungan Data Pribadi pengguna layanan retribusi dan pengangkutan sampah ${brand.name}.`,
    alternates: { canonical: "/privasi" },
  };
}

export default function PrivasiPage() {
  const brand = getBrandConfig();

  return (
    <div className="max-w-3xl mx-auto py-8 sm:py-12 space-y-8">
      <div className="space-y-3">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-zinc-400 hover:text-slate-900 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          Kembali ke Beranda
        </Link>
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#131211] text-white text-xs font-bold">
          <ShieldCheck className="w-3.5 h-3.5 text-[#ff5b1f]" />
          <span>Kepatuhan Perlindungan Data Pribadi (UU PDP)</span>
        </div>
        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 dark:text-zinc-100">
          Kebijakan Privasi {brand.name}
        </h1>
        <p className="text-xs sm:text-sm text-slate-600 dark:text-zinc-400">
          Diperbarui terakhir: 7 Desember 2026 • Berlaku untuk portal web dan aplikasi mobile {brand.name}.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 rounded-3xl p-6 sm:p-8 space-y-6 text-sm text-slate-700 dark:text-zinc-300 leading-relaxed shadow-sm">
        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Lock className="w-4 h-4 text-[#ff5b1f]" />
            1. Data yang Kami Kumpulkan
          </h2>
          <p>
            Untuk menyelenggarakan layanan pengangkutan sampah rutin, penjemputan on-demand, serta penagihan retribusi digital QRIS secara transparan, {brand.name} mengumpulkan informasi berikut:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
            <li><strong>Identitas & Kontak:</strong> Nama lengkap / nama usaha, nomor WhatsApp/telepon, email opsional, serta alamat domisili atau titik jemput.</li>
            <li><strong>Data Transaksi Pembayaran:</strong> Nomor tagihan, riwayat pembayaran, metode pembayaran (QRIS / Virtual Account / Transfer), tanpa menyimpan kredensial kartu atau PIN pengguna.</li>
            <li><strong>Data Pengaduan & Layanan:</strong> Foto dokumentasi aduan kebersihan atau muatan sampah insidental yang diunggah secara sukarela oleh pengguna.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#ff5b1f]" />
            2. Penggunaan Izin Lokasi & GPS Latar Belakang
          </h2>
          <p>
            Pada portal warga, izin lokasi bersifat <strong>opsional</strong> dan hanya digunakan ketika Anda menekan tombol penentuan titik jemput di peta.
          </p>
          <p>
            Pada aplikasi khusus petugas lapangan/armada (<em>Field App</em>), izin lokasi presisi (Foreground &amp; Background Location) digunakan selama shift aktif untuk:
          </p>
          <ul className="list-disc pl-5 space-y-1 text-xs sm:text-sm">
            <li>Menghitung jarak validasi check-in penjemputan rumah warga.</li>
            <li>Menampilkan posisi armada secara langsung (ETA) di halaman pelacakan warga.</li>
            <li>Aplikasi menampilkan notifikasi permanen di panel status Android selama pelacakan rute berlangsung dan berhenti mengirim lokasi setelah shift ditutup.</li>
          </ul>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Camera className="w-4 h-4 text-[#ff5b1f]" />
            3. Penggunaan Izin Kamera & Notifikasi
          </h2>
          <p>
            Kamera digunakan untuk memindai kode QR tagihan/pelanggan serta mengambil bukti foto pengangkutan atau survei lapangan. Izin notifikasi digunakan untuk pengingat jadwal rute, absen shift petugas, serta pembaruan status pembayaran.
          </p>
        </section>

        <section className="space-y-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
            4. Isolasi Multi-Tenant & Pihak Ketiga
          </h2>
          <p>
            Data warga dan operasional setiap mitra TPS 3R / Bank Sampah / Pemda diisolasi secara ketat pada tingkat database dan tidak dijual atau dibagikan untuk keperluan iklan pihak ketiga. Pemrosesan pembayaran QRIS/VA diteruskan secara aman melalui mitra gateway berizin Bank Indonesia (Duitku) dan pengiriman tagihan melalui layanan pesan WhatsApp resmi mitra.
          </p>
        </section>

        <section className="p-4 rounded-2xl bg-slate-50 dark:bg-zinc-800/70 border border-slate-200 dark:border-zinc-700 space-y-2">
          <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Trash2 className="w-4 h-4 text-rose-600" />
            5. Hak Akses, Koreksi & Penghapusan Data
          </h2>
          <p className="text-xs sm:text-sm">
            Anda berhak meminta koreksi atau penghapusan permanen data akun dan riwayat pribadi kapan saja melalui formulir resmi kami atau menghubungi{" "}
            <a href={`mailto:${brand.email}`} className="font-bold underline">
              {brand.email}
            </a>.
          </p>
          <div className="pt-1">
            <Link
              href="/hapus-akun"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#131211] hover:bg-zinc-800 text-white text-xs font-bold"
            >
              Ajukan Penghapusan Akun & Data →
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}

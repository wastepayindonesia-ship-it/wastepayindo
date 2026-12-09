import EmbrixRedirectNotice from "@/components/admin/EmbrixRedirectNotice";

export default function TransitRedirectPage() {
  return (
    <EmbrixRedirectNotice
      to="/kendaraan?tab=transit"
      icon="📍"
      stage="Tahap 03 · Armada & Fasilitas"
      title="Memindahkan ke Armada & Fasilitas"
      description="Manajemen Titik Transit (TPST) kini telah disatukan di halaman Armada, Transit & TPA agar navigasi lebih ringkas."
      ctaLabel="Buka Titik Transit"
    />
  );
}

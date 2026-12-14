import EmbrixRedirectNotice from "@/components/admin/EmbrixRedirectNotice";

export default function TpaRedirectPage() {
  return (
    <EmbrixRedirectNotice
      to="/kendaraan?tab=tpa"
      icon="🏛️"
      stage="Tahap 03 · Armada & Fasilitas"
      title="Memindahkan ke Armada & Fasilitas"
      description="Manajemen Tempat Pembuangan Akhir (TPA) kini telah disatukan di halaman Armada, Transit & TPA."
      ctaLabel="Buka Data TPA"
    />
  );
}

import EmbrixRedirectNotice from "@/components/admin/EmbrixRedirectNotice";

export default function PengumumanRedirectPage() {
  return (
    <EmbrixRedirectNotice
      to="/notifikasi?tab=pengumuman"
      icon="📢"
      stage="Tahap 05 · Komunikasi & Sistem"
      title="Memindahkan ke Broadcast & Pengumuman"
      description="Manajemen papan pengumuman kini telah disatukan dengan Broadcast & Pengumuman agar alur komunikasi lebih terpadu."
      ctaLabel="Buka Broadcast & Pengumuman"
    />
  );
}

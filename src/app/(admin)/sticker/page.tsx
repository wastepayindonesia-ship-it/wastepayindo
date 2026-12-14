import EmbrixRedirectNotice from "@/components/admin/EmbrixRedirectNotice";

export default function StickerRedirectPage() {
  return (
    <EmbrixRedirectNotice
      to="/pelanggan?tab=sticker"
      icon="🏷️"
      stage="Tahap 02 · Warga & Wilayah"
      title="Memindahkan ke Cetak Stiker Pelanggan"
      description="Fitur cetak stiker QR pelanggan kini telah disatukan langsung di halaman Pelanggan, Survei & Stiker."
      ctaLabel="Buka Cetak Stiker Pelanggan"
    />
  );
}

import type { Metadata } from "next";
import { getBrandConfig } from "@/lib/brand";

export function generateMetadata(): Metadata {
  const brand = getBrandConfig();
  return {
    title: "Cek Tagihan & Bayar Retribusi Sampah",
    description: `Cek tagihan iuran sampah bulanan warga dan tempat usaha ${brand.city} secara online. Bayar mudah lewat transfer bank, QRIS, dan e-wallet.`,
    alternates: {
      canonical: "/bayar",
    },
    openGraph: {
      title: `Cek Tagihan & Bayar Retribusi Sampah | ${brand.shortName}`,
      description:
        "Cek status tagihan sampah Anda dan bayar langsung secara online dengan berbagai metode pembayaran digital.",
    },
  };
}

export default function BayarLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <>{children}</>;
}

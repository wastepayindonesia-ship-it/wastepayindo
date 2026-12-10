import { NextResponse } from "next/server";
import { updateTunggakan } from "@/lib/tagihan";
import { requireTenantContext } from "@/lib/tenant";

/** Trigger manual: tandai tagihan lewat jatuh tempo sebagai tunggakan + denda */
export async function POST(request: Request) {
  const ctxResult = await requireTenantContext(request, "admin");
  if (!ctxResult.success) return ctxResult.response;
  if (ctxResult.context.isCore) {
    return NextResponse.json({ error: "Portal pusat tidak memproses tunggakan mitra." }, { status: 403 });
  }

  try {
    const jumlah = await updateTunggakan({ force: true });
    return NextResponse.json({
      message: `${jumlah} tagihan ditandai tunggakan`,
      updated: jumlah,
    });
  } catch {
    return NextResponse.json(
      { error: "Gagal memperbarui status tunggakan" },
      { status: 500 }
    );
  }
}

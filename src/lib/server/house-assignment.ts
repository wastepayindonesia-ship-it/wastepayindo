import type { Prisma } from "@prisma/client";

export class HouseAssignmentError extends Error {
  public readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HouseAssignmentError";
    this.status = status;
  }
}

export function parseHouseIdInput(raw: unknown): number | null | undefined {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  if (typeof raw !== "number" && typeof raw !== "string") {
    throw new HouseAssignmentError(400, "houseId tidak valid");
  }
  const num = Number(raw);
  if (!Number.isSafeInteger(num) || num <= 0) {
    throw new HouseAssignmentError(400, "houseId harus berupa bilangan bulat positif");
  }
  return num;
}

export interface ValidatedHouseTarget {
  id: number;
  estateId: number;
  kode: string;
}

type DbLike = Pick<Prisma.TransactionClient, "house" | "pelanggan" | "occupancy"> & {
  $queryRaw?: Prisma.TransactionClient["$queryRaw"];
};

export async function validateHouseForTenant(
  db: DbLike,
  opts: {
    tenantId: string;
    houseId: number;
    excludeCustomerId?: number;
  }
): Promise<ValidatedHouseTarget> {
  if (typeof db.$queryRaw === "function") {
    await db.$queryRaw`SELECT id FROM "House" WHERE id = ${opts.houseId} AND "tenantId" = ${opts.tenantId} FOR UPDATE`;
  }
  const house = await db.house.findUnique({
    where: { id: opts.houseId },
    select: {
      id: true,
      tenantId: true,
      estateId: true,
      kode: true,
      status: true,
      estate: {
        select: {
          id: true,
          tenantId: true,
          status: true,
        },
      },
    },
  });

  if (!house) {
    throw new HouseAssignmentError(404, "Unit rumah tidak ditemukan");
  }

  if (house.tenantId !== opts.tenantId || !house.estate || house.estate.tenantId !== opts.tenantId) {
    throw new HouseAssignmentError(403, "Unit rumah bukan milik tenant Anda");
  }

  if (house.estate.status !== "aktif" || house.status?.toLowerCase() === "nonaktif") {
    throw new HouseAssignmentError(400, "Unit rumah atau perumahan sedang tidak aktif");
  }

  const [existingCustomer, existingOccupancy] = await Promise.all([
    db.pelanggan.findFirst({
      where: {
        tenantId: opts.tenantId,
        houseId: house.id,
        deletedAt: null,
        ...(opts.excludeCustomerId !== undefined ? { id: { not: opts.excludeCustomerId } } : {}),
      },
      select: { id: true },
    }),
    db.occupancy.findFirst({
      where: {
        tenantId: opts.tenantId,
        houseId: house.id,
        status: "aktif",
        ...(opts.excludeCustomerId !== undefined ? { pelangganId: { not: opts.excludeCustomerId } } : {}),
      },
      select: { id: true },
    }),
  ]);

  if (existingCustomer || existingOccupancy) {
    throw new HouseAssignmentError(409, "Unit rumah sudah ditempati oleh pelanggan lain");
  }

  return {
    id: house.id,
    estateId: house.estateId,
    kode: house.kode,
  };
}

export async function syncCustomerOccupancy(
  db: Pick<Prisma.TransactionClient, "occupancy">,
  opts: {
    tenantId: string;
    customerId: number;
    nextHouseId: number | null;
    estateId: number | null;
  }
): Promise<void> {
  await db.occupancy.updateMany({
    where: {
      tenantId: opts.tenantId,
      pelangganId: opts.customerId,
      status: "aktif",
    },
    data: {
      status: "selesai",
      selesai: new Date(),
    },
  });

  if (opts.nextHouseId !== null && opts.estateId !== null) {
    await db.occupancy.create({
      data: {
        tenantId: opts.tenantId,
        houseId: opts.nextHouseId,
        estateId: opts.estateId,
        pelangganId: opts.customerId,
        status: "aktif",
      },
    });
  }
}

import { desc, eq } from "drizzle-orm";
import { db } from "@/infrastructure/db/client";
import { bookings } from "@/infrastructure/db/schema";
import { toBookingResponse } from "@/modules/api/projections";
import { handleApi, json } from "../../_lib/http";
import { requireApiUser } from "../../_lib/auth";

export const GET = handleApi(async (request) => {
  const user = await requireApiUser(request);

  const rows = await db
    .select()
    .from(bookings)
    .where(eq(bookings.userId, user.id))
    .orderBy(desc(bookings.scheduledStartAt));

  return json({
    data: rows.map(toBookingResponse),
    meta: { count: rows.length },
  });
});

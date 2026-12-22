import { imports } from "@beacon/db-postgres";
import { ORPCError } from "@orpc/server";
import { eq } from "drizzle-orm";
import { requireWebsite } from "./website-access";

/** The import, for someone who can manage its website; anyone else gets "not found". */
export async function requireImport(
  ctx: Parameters<typeof requireWebsite>[0],
  importId: string,
) {
  const [row] = await ctx.db
    .select({ id: imports.id, websiteId: imports.websiteId })
    .from(imports)
    .where(eq(imports.id, importId));

  if (!row) {
    throw new ORPCError("NOT_FOUND", { message: "Import not found" });
  }

  await requireWebsite(ctx, row.websiteId, "manage");

  return row;
}

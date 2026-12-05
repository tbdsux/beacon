import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, resolve, sep } from "node:path";
import { Readable } from "node:stream";
import { ORPCError } from "@orpc/server";
import { createFileRoute } from "@tanstack/react-router";
import { resolveSession, toSafeUser } from "@/server/auth/session";
import { requireWebsite } from "@/server/auth/website-access";
import { exportsDir } from "@/server/exports-dir";
import { getServices } from "@/server/services";

/** Streams a finished export to the user who requested it, while they can still view the site. */
export const Route = createFileRoute("/api/exports/$jobId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const { db, queues } = getServices();
        const auth = await resolveSession(db, request);
        const job = auth
          ? await queues.exports.getJob(params.jobId)
          : undefined;
        const file = (job?.returnvalue as { file?: string } | undefined)?.file;
        const data = job?.data as
          | { userId?: string; websiteId?: string }
          | undefined;
        // resolveSession may have just extended the session; every answer carries its new cookie.
        const reply = (body: BodyInit, status: number, init?: HeadersInit) => {
          const headers = new Headers(init);

          if (auth?.setCookie) {
            headers.append("set-cookie", auth.setCookie);
          }

          return new Response(body, { status, headers });
        };

        const notFound = () => reply("Not found", 404);

        if (
          !auth ||
          data?.userId !== auth.user.id ||
          !data.websiteId ||
          !file ||
          !resolve(file).startsWith(resolve(exportsDir()) + sep)
        ) {
          return notFound();
        }

        try {
          await requireWebsite(
            { db, user: toSafeUser(auth.user) },
            data.websiteId,
            "view",
          );
        } catch (error) {
          if (error instanceof ORPCError) {
            return notFound();
          }

          throw error;
        }

        const info = await stat(file).catch(() => null);

        if (!info?.isFile()) {
          return reply("Export expired", 410);
        }

        return reply(
          Readable.toWeb(createReadStream(file)) as ReadableStream,
          200,
          {
            "content-type": file.endsWith(".csv")
              ? "text/csv; charset=utf-8"
              : "application/x-ndjson",
            "content-length": String(info.size),
            "content-disposition": `attachment; filename="beacon-${basename(file)}"`,
            "x-content-type-options": "nosniff",
          },
        );
      },
    },
  },
});

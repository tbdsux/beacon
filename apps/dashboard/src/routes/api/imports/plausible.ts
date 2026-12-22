import { randomUUID } from "node:crypto";
import { createWriteStream } from "node:fs";
import { mkdir, rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import { ORPCError } from "@orpc/server";
import { createFileRoute } from "@tanstack/react-router";
import { verifyOrigin } from "@tbdhdev/auth-csrf";
import { z } from "zod";
import { MAX_UPLOAD_BYTES } from "@/lib/schemas/imports";
import { isRateLimited } from "@/server/auth/rate-limit";
import { resolveSession, toSafeUser } from "@/server/auth/session";
import { requireWebsite } from "@/server/auth/website-access";
import { exportsDir } from "@/server/exports-dir";
import { IMPORTS_PER_HOUR, startImport } from "@/server/imports";
import { getServices } from "@/server/services";

class TooLargeError extends Error {}

async function* capped(source: AsyncIterable<Buffer>) {
  let bytes = 0;

  for await (const chunk of source) {
    bytes += chunk.length;

    if (bytes > MAX_UPLOAD_BYTES) {
      throw new TooLargeError();
    }

    yield chunk;
  }
}

/** Only shown in the list of imports; the file on disk is named after the import's id. */
const label = (name: string | null) =>
  (name ?? "").split(/[/\\]/).at(-1)?.slice(0, 200) || "Plausible export";

/** Takes a Plausible export as the raw request body and streams it to the volume the worker reads. */
export const Route = createFileRoute("/api/imports/plausible")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        if (!verifyOrigin(request)) {
          return new Response("Cross-origin request blocked", { status: 403 });
        }

        const services = getServices();
        const params = new URL(request.url).searchParams;
        const auth = await resolveSession(services.db, request);
        // Errors have oRPC's shape, so the client shows them like any other.
        const reply = (body: object, status = 200) => {
          const headers = new Headers();

          if (auth?.setCookie) {
            headers.append("set-cookie", auth.setCookie);
          }

          return Response.json(body, { status, headers });
        };

        const tooLarge = () =>
          reply(
            {
              message: `The file is larger than ${MAX_UPLOAD_BYTES / 1024 ** 2} MB`,
            },
            413,
          );

        if (!auth) {
          return reply({ message: "Sign in again" }, 401);
        }

        const websiteId = z.uuid().safeParse(params.get("websiteId"));

        if (!websiteId.success || !request.body) {
          return reply({ message: "Choose a file" }, 400);
        }

        if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES) {
          return tooLarge();
        }

        const id = randomUUID();
        const dir = join(exportsDir(), "imports");
        const file = join(dir, `${id}.zip`);
        const part = `${file}.part`;

        try {
          await requireWebsite(
            { db: services.db, user: toSafeUser(auth.user) },
            websiteId.data,
            "manage",
          );

          if (
            await isRateLimited(
              services.redis,
              `import:${auth.user.id}`,
              IMPORTS_PER_HOUR,
              3600,
            )
          ) {
            return reply(
              { message: "Too many imports. Try again later." },
              429,
            );
          }

          await mkdir(dir, { recursive: true });
          await pipeline(
            Readable.fromWeb(request.body as NodeReadableStream),
            capped,
            createWriteStream(part, { mode: 0o600 }),
          );
          await rename(part, file);

          return reply(
            await startImport(services, {
              id,
              websiteId: websiteId.data,
              source: "plausible",
              label: label(params.get("name")),
              createdBy: auth.user.id,
            }),
          );
        } catch (error) {
          await rm(part, { force: true });
          await rm(file, { force: true });

          if (error instanceof TooLargeError) {
            return tooLarge();
          }

          if (error instanceof ORPCError) {
            return reply(
              { message: error.message },
              error.code === "NOT_FOUND" ? 404 : 409,
            );
          }

          throw error;
        }
      },
    },
  },
});

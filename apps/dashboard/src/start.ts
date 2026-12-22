import {
  createCsrfMiddleware,
  createMiddleware,
  createStart,
} from "@tanstack/react-start";
import { framePolicyFor } from "@/lib/frame-policy";

const framePolicy = createMiddleware().server(async ({ next, request }) => {
  const result = await next();
  const { headers } = result.response;

  // The badge has a stricter policy of its own.
  if (!headers.has("content-security-policy")) {
    headers.set("content-security-policy", framePolicyFor(request.url));
  }

  return result;
});

// Start adds this one by itself only while there is no start.ts.
const csrf = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  requestMiddleware: [framePolicy, csrf],
}));

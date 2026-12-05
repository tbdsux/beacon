import { isDefinedError, ORPCError } from "@orpc/client";

export function errorMessage(error: unknown): string {
  if (error instanceof ORPCError || isDefinedError(error)) {
    return error.message;
  }

  return error instanceof Error ? error.message : "Something went wrong";
}

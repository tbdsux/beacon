import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Browsers offer passkeys only on HTTPS pages and localhost; the server renders without them. */
export function useSupportsPasskeys(): boolean {
  return useSyncExternalStore(
    subscribe,
    () =>
      "PublicKeyCredential" in window &&
      typeof PublicKeyCredential.parseCreationOptionsFromJSON === "function",
    () => false,
  );
}

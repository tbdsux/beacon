/** Per-request context passed by the /api/rpc handler. Services and auth are added by middleware. */
export interface RequestContext {
  request: Request;
  /** Headers (e.g. Set-Cookie) merged into the oRPC response. */
  resHeaders: Headers;
}

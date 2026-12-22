/**
 * The Content-Security-Policy that says who may show a page in a frame: any site for a share link
 * with `?embed=true` (and the redirect that fills in its other search params), nobody for the rest.
 * The app sends it itself, so it holds behind any proxy, and browsers follow it over
 * X-Frame-Options. The bundled Nginx looks for `frame-ancestors *` to drop that header.
 */
export function framePolicyFor(url: string): string {
  const { pathname, searchParams } = new URL(url);
  const embed =
    /^\/share\/[^/]+\/?$/.test(pathname) &&
    searchParams.get("embed") === "true";

  return embed ? "frame-ancestors *" : "frame-ancestors 'none'";
}

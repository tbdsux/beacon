/** Search Console's own names for its two kinds of property. */
export const propertyLabel = (siteUrl: string): string =>
  siteUrl.startsWith("sc-domain:")
    ? `${siteUrl.slice("sc-domain:".length)} (domain)`
    : siteUrl;

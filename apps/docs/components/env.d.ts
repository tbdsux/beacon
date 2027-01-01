interface ImportMeta {
  readonly env: { readonly BASE_URL: string };
}

declare module "virtual:docpine/site" {
  import type { NavItem, Page } from "@docpine/kit";

  export const navs: Record<string, NavItem[]>;
  export const pages: { page: Page }[];
}

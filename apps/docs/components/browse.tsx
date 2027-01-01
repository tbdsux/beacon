// shortcut: Docpine's internal module, move to a documented way to read the sidebar once it has one.
import { navs, pages } from "virtual:docpine/site";

/** Every page with its description, in the sidebar's order. */
export function Browse() {
  return (
    <div className="not-prose mt-8 columns-[3_15rem] gap-12">
      {navs.default?.map(
        (group) =>
          "items" in group && (
            <section
              key={group.title}
              className="mb-10 break-inside-avoid border-t pt-4"
            >
              <h3 className="font-semibold">{group.title}</h3>
              <ul className="mt-3.5 grid gap-3.5">
                {group.items.map(
                  (item) =>
                    "url" in item && (
                      <li key={item.url}>
                        <a
                          href={import.meta.env.BASE_URL + item.url.slice(1)}
                          className="font-medium underline-offset-4 hover:underline"
                        >
                          {item.title}
                        </a>
                        <p className="text-sm text-muted-foreground">
                          {
                            pages.find(({ page }) => page.url === item.url)
                              ?.page.description
                          }
                        </p>
                      </li>
                    ),
                )}
              </ul>
            </section>
          ),
      )}
    </div>
  );
}

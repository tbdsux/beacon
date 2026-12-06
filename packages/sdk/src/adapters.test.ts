import type { JSX } from "@solidjs/web";
import type { HookParameters } from "astro";
import { beforeEach, describe, expect, it, vi } from "vitest";

type AstroSetupOptions = HookParameters<"astro:config:setup">;

const post = vi.fn((_url: string, _body: string) => undefined);
const pageviews = () =>
  post.mock.calls
    .map(([, body]) => JSON.parse(body) as Record<string, unknown>)
    .filter((p) => p.type === "pageview")
    .map((p) => [
      new URL(p.url as string).pathname + new URL(p.url as string).search,
      p.title,
    ]);
const config = { websiteId: "site-1" };
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

// The SvelteKit adapter imports this virtual module; record the callbacks it registers.
const afterNavigate = vi.hoisted(() => [] as (() => void)[]);

vi.mock("$app/navigation", () => ({
  afterNavigate: (callback: () => void) => afterNavigate.push(callback),
}));

beforeEach(() => {
  // Every test loads a fresh SDK singleton.
  vi.resetModules();
  post.mockClear();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    post(url, init.body as string);

    return Promise.resolve(new Response(null, { status: 202 }));
  });
  history.replaceState({}, "", "/");
  document.title = "Home";
});

describe("vue", () => {
  it("records the initial route and each navigation after its title is set", async () => {
    const { createApp } = await import("vue");
    const { createRouter, createWebHistory } = await import("vue-router");
    const { beacon } = await import("./vue.js");
    const component = { render: () => null };
    const router = createRouter({
      history: createWebHistory(),
      routes: [
        { path: "/", component, meta: { title: "Home" } },
        { path: "/pricing", component, meta: { title: "Pricing" } },
      ],
    });

    const app = createApp(component)
      .use(router)
      .use(beacon, { ...config, router });
    // Registered after the plugin's hook, like an app's own title hook.
    router.afterEach((to) => {
      document.title = String(to.meta.title);
    });
    await router.isReady();
    await router.push("/pricing?plan=pro");
    await router.push("/pricing?plan=pro");
    await tick();
    // Unmounting the app removes the router hook.
    app.mount(document.createElement("div"));
    app.unmount();
    await router.push("/");
    await tick();

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/pricing?plan=pro", "Pricing"],
    ]);
  });

  it("skips a back/forward navigation that a guard aborted", async () => {
    const { createApp } = await import("vue");
    const { beacon } = await import("./vue.js");
    const hooks: ((to: unknown, from: unknown, failure?: unknown) => void)[] =
      [];
    const router = {
      afterEach: (hook: (typeof hooks)[number]) => {
        hooks.push(hook);

        return () => undefined;
      },
      isReady: () => Promise.resolve(),
    };

    createApp({ render: () => null }).use(beacon, { ...config, router });
    await tick();
    // The browser has already moved to the refused URL; the router undoes it later.
    history.pushState({}, "", "/editor");
    hooks[0]?.({}, {}, new Error("aborted"));
    await tick();

    expect(pageviews()).toEqual([["/", "Home"]]);
  });
});

describe("nuxt", () => {
  it("adds a client plugin that records each page once Nuxt has set its title", async () => {
    const templates: { mode?: string; getContents: () => string }[] = [];

    vi.doMock("nuxt/kit", () => ({
      defineNuxtModule: (definition: unknown) => definition,
      addPluginTemplate: (template: (typeof templates)[number]) =>
        templates.push(template),
      addImports: () => undefined,
    }));

    const { default: beaconModule } = await import("./nuxt.js");
    const sdk = await import("./index.js");

    // The app's own runtime config wins over the module options.
    const runtimeConfig = {
      public: { beacon: { outbound: true } } as Record<string, unknown>,
    };

    (
      beaconModule as unknown as {
        setup: (o: typeof config, nuxt: unknown) => void;
      }
    ).setup({ ...config, outbound: false } as typeof config, {
      options: { runtimeConfig },
    });
    expect(templates[0]?.mode).toBe("client");
    expect(runtimeConfig.public.beacon).toEqual({ ...config, outbound: true });

    // Run the generated plugin with the real SDK and a fake Nuxt app.
    const body = (templates[0]?.getContents() ?? "")
      .replace(/^import .*$/gm, "")
      .replace("export default", "return");
    // eslint-disable-next-line @typescript-eslint/no-implied-eval -- executes the generated plugin under test
    const plugin = new Function(
      "defineNuxtPlugin",
      "useRuntimeConfig",
      "init",
      "page",
      body,
    ) as (...args: unknown[]) => (app: unknown) => void;
    const hooks = new Map<string, () => void>();

    plugin(
      (setup: unknown) => setup,
      () => runtimeConfig,
      sdk.init,
      sdk.page,
    )({
      hook: (name: string, callback: () => void) => hooks.set(name, callback),
    });
    // A first load that shows error.vue fires only app:suspense:resolve.
    hooks.get("app:suspense:resolve")!();
    await tick();
    expect(pageviews()).toEqual([["/", "Home"]]);

    // A normal first load fires page:loading:end too (no second pageview).
    hooks.get("page:loading:end")!();
    await tick();
    history.pushState({}, "", "/about?tab=1");
    hooks.get("page:loading:end")!();
    // Nuxt writes the useHead() title in a microtask after the hook.
    queueMicrotask(() => (document.title = "About"));
    await tick();

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/about?tab=1", "About"],
    ]);
  });
});

describe("sveltekit", () => {
  it("records a pageview after every navigation", async () => {
    const { initBeacon } = await import("./sveltekit.js");

    afterNavigate.length = 0;
    initBeacon(config);
    expect(post).not.toHaveBeenCalled();

    afterNavigate[0]?.();
    history.pushState({}, "", "/about?tab=1");
    document.title = "About";
    afterNavigate[0]?.();
    afterNavigate[0]?.();

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/about?tab=1", "About"],
    ]);
  });
});

describe("tanstack router", () => {
  it("records a pageview each time the router renders", async () => {
    const { initBeacon } = await import("./tanstack-router.js");
    const listeners: (() => void)[] = [];
    const router = {
      subscribe: (_event: "onRendered", listener: () => void) =>
        listeners.push(listener),
    };

    initBeacon(router, config);
    expect(post).not.toHaveBeenCalled();

    listeners[0]?.();
    history.pushState({}, "", "/posts?page=2");
    document.title = "Posts";
    listeners[0]?.();
    listeners[0]?.();

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/posts?page=2", "Posts"],
    ]);
  });
});

// Solid 1 (what SolidStart runs on) and Solid 2 schedule effects differently: test both.
interface SolidModule {
  createRoot<T>(fn: () => T): T;
  createSignal<T>(value: T): [() => T, (value: T) => void];
  flush?: () => void;
}

describe.each([
  ["Solid 2", () => import("solid-js")],
  ["Solid 1", () => import("solid-js-1")],
])("solid (%s)", (_version, load) => {
  // A fake Solid Router: its location and routing state, on the Solid version under test.
  const mount = async (initial: { path: string; routing: boolean }) => {
    const solid = (await load()) as unknown as SolidModule;
    const [path, setPath] = solid.createSignal(initial.path);
    const [routing, setRouting] = solid.createSignal(initial.routing);

    // A real module reads a missing export (Solid 1 has no onSettled) as undefined; a Vitest mock
    // throws instead.
    vi.doMock("solid-js", () => ({ onSettled: undefined, ...solid }));
    vi.doMock("@solidjs/router", () => ({
      useIsRouting: () => routing,
      useLocation: () => ({
        get pathname() {
          return path().split("?")[0];
        },
        get search() {
          return path().includes("?") ? `?${path().split("?")[1]}` : "";
        },
      }),
    }));

    const { Beacon } = await import("./solid.js");
    // Solid 2 queues effects until flush(); Solid 1 runs them right away.
    const flush = () => solid.flush?.();

    solid.createRoot(() => Beacon(config));
    flush();
    await tick();

    // Commits a navigation the way the router does: URL, then location and routing state, then
    // the new <Title> in a microtask after the effects ran.
    return async (next: string, title: string) => {
      history.pushState({}, "", next);
      setPath(next);
      setRouting(false);
      flush();
      queueMicrotask(() => (document.title = title));
      await tick();
    };
  };

  it("records a pageview per router location change", async () => {
    const navigate = await mount({ path: "/", routing: false });

    await navigate("/docs?q=1", "Docs");
    await navigate("/docs?q=2", "Docs 2");

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/docs?q=1", "Docs"],
      ["/docs?q=2", "Docs 2"],
    ]);
  });

  it("waits for a navigation in flight before recording the first page", async () => {
    // Mounted by a layout while the router still loads /app/stats: the URL is still the old page.
    const navigate = await mount({ path: "/app/stats", routing: true });

    expect(pageviews()).toEqual([]);

    await navigate("/app/stats", "Stats");

    expect(pageviews()).toEqual([["/app/stats", "Stats"]]);
  });
});

describe("solid 2 with a root <Loading>", () => {
  it("waits for the first route to load before recording the first page", async () => {
    vi.doUnmock("solid-js");
    vi.doUnmock("@solidjs/router");
    const { createMemo, Loading } = await import("solid-js");
    const { createComponent, render } = await import("@solidjs/web");
    const { createRouter } = await import("@solidjs/router");
    const { Beacon } = await import("./solid.js");

    // An async first route: its title is set once its data has loaded, as <Title> would be.
    function Slow() {
      const data = createMemo(async () => {
        await new Promise((resolve) => setTimeout(resolve, 30));
        document.title = "Slow";

        return "data";
      });

      return (() => data()) as unknown as JSX.Element;
    }

    history.replaceState({}, "", "/slow");
    const Router = createRouter({
      routes: [{ path: "/slow", component: Slow }],
    });
    const dispose = render(
      () =>
        createComponent(Router, {
          children: (props: { children?: unknown }) =>
            createComponent(Loading, {
              get children() {
                return [createComponent(Beacon, config), props.children];
              },
            }),
        }),
      document.body,
    );

    try {
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(pageviews()).toEqual([["/slow", "Slow"]]);
    } finally {
      dispose();
    }
  });
});

describe("astro", () => {
  it("injects the client script, which records page loads and view transitions", async () => {
    const { default: beacon, start } = await import("./astro.js");
    const injectScript = vi.fn();
    const setup = beacon(config).hooks["astro:config:setup"] as unknown as (
      options: Pick<AstroSetupOptions, "injectScript">,
    ) => void;

    setup({ injectScript });
    expect(injectScript).toHaveBeenCalledWith(
      "page",
      'import { start } from "@tbdhdev/beacon-sdk/astro"; start({"websiteId":"site-1"});',
    );

    start(config);
    document.dispatchEvent(new Event("astro:page-load"));
    history.pushState({}, "", "/blog?tag=a");
    document.title = "Blog";
    document.dispatchEvent(new Event("astro:page-load"));

    expect(pageviews()).toEqual([
      ["/", "Home"],
      ["/blog?tag=a", "Blog"],
    ]);
  });
});

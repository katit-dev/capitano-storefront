import assert from "node:assert/strict";
import { test } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createServer } from "vite";

const fixture = price => ({
  announcement: null, header: null, menu: [], newsletter: null,
  productTypes: [{ id: "toothpaste", code: "toothpaste", name: "Kem đánh răng" }],
  products: [{ id: "CAP001", code: "CAP001", slug: "cap001", name: "Capitano Junior", imageUrl: "https://images.test/cap001.png", categoryId: "toothpaste",
    variants: [{ id: "sku001", sku: "CAP001", name: "75ml", sellingPrice: price, listPrice: 162000 }] }],
});

async function setup(t, api = "https://cms.test") {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", { value: { location: { search: "" } }, configurable: true });
  t.after(() => previous ? Object.defineProperty(globalThis, "window", previous) : delete globalThis.window);
  const server = await createServer({ appType: "custom", mode: "test", server: { middlewareMode: true, hmr: false }, optimizeDeps: { noDiscovery: true, include: [] }, define: {
    "import.meta.env.VITE_CMS_API_URL": JSON.stringify(api),
    "import.meta.env.VITE_CMS_SITE_CODE": JSON.stringify("capitano"),
    "import.meta.env.DEV": "false",
  } });
  t.after(() => server.close());
  const [service, hooks, card] = await Promise.all([server.ssrLoadModule("/src/apis/product.service.ts"), server.ssrLoadModule("/src/hooks/data/useProductHooks.ts"), server.ssrLoadModule("/src/components/ProductCard.tsx")]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, retryOnMount: false, gcTime: Infinity } } });
  t.after(() => client.clear());
  const key = ["cms", api, "capitano", "shop"];
  function render(probe) {
    let value;
    function Probe() { value = probe(); return null; }
    renderToStaticMarkup(createElement(QueryClientProvider, { client }, createElement(Probe)));
    return value;
  }
  return { service, hooks, render, card: card.default, fetch: () => client.fetchQuery({ ...client.getQueryCache().find({ queryKey: key }).options }) };
}

test("missing and invalid prices stay unavailable instead of becoming a free product", async t => {
  const h = await setup(t);
  for (const value of [null, undefined, "", " ", "invalid", -1]) {
    const [product] = h.service.catalogProducts(fixture(value));
    assert.equal(product.priceAvailable, false);
    assert.equal(product.compareAtPrice, undefined);
    const html = renderToStaticMarkup(createElement(MemoryRouter, null, createElement(h.card, { product })));
    assert.match(html, /Giá đang cập nhật/);
    assert.match(html, /disabled=""/);
    assert.equal(h.service.filterProducts(fixture(value), { minPrice: 1 }).length, 0);
  }
  assert.equal(h.service.catalogProducts(fixture(0))[0].priceAvailable, true);
  assert.equal(h.service.catalogProducts(fixture("130000"))[0].price, 130000);
});

test("a CMS failure reports an error and a successful retry restores the real catalog", async t => {
  let offline = true;
  const fetch = t.mock.method(globalThis, "fetch", async () => {
    if (offline) throw Error("offline");
    return new Response(JSON.stringify({ success: true, data: { content: fixture(130000) } }));
  });
  const h = await setup(t);
  h.render(() => h.hooks.useProducts());
  await assert.rejects(h.fetch(), /offline/);
  const failed = h.render(() => h.hooks.useProducts());
  assert.equal(failed.isError, true);
  assert.equal(failed.isLocal, false);
  assert.equal(failed.data, undefined);
  offline = false;
  await h.fetch();
  assert.equal(h.render(() => h.hooks.useProduct("cap001")).data.price, 130000);
  assert.equal(fetch.mock.callCount(), 2);
  offline = true;
  await assert.rejects(h.fetch(), /offline/);
  assert.equal(h.render(() => h.hooks.useProduct("cap001")).data.price, 130000);
});

test("a successful empty CMS catalog stays empty", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ success: true, data: { content: { ...fixture(130000), products: [] } } })));
  const h = await setup(t);
  h.render(() => h.hooks.useProducts());
  await h.fetch();
  assert.deepEqual(h.render(() => h.hooks.useProducts()).data, []);
});

test("local preview works without a CMS connection or network requests", async t => {
  const fetch = t.mock.method(globalThis, "fetch", () => { throw Error("Local preview must not call CMS"); });
  const h = await setup(t, "");
  const local = h.render(() => h.hooks.useProducts());
  assert.equal(local.isLocal, true);
  assert.equal(local.data.length, 17);
  assert.equal(fetch.mock.callCount(), 0);
});

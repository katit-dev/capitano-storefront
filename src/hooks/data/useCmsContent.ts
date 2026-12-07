import { useQuery } from "@tanstack/react-query";
import { atom, useAtomValue, useSetAtom } from "jotai";
import { useEffect, useReducer } from "react";
import { capitanoContent } from "@/data/capitano-catalog";
import { readLocalFlashSaleStart, saveLocalFlashSaleStart, withLocalFlashSale } from "@/data/local-flash-sale";
import type { PageContent } from "@/types/Page";
import type { NavigationItem } from "@/config/routes.config";
import { getNextFlashPriceChange } from "@/utils/flash-sale";
import { previewEnabled, usePreviewSnapshot } from "./cmsPreview";
export type CmsItem = {
  id: string; isActive: boolean; sortOrder?: number; parentId?: string | null; productLineId?: string | null; products?: CatalogProduct[];
  message?: string | null; partnerLabel?: string | null; partnerLogoUrl?: string | null; partnerLogoAlt?: string | null; partnerLinkUrl?: string | null;
  logoUrl?: string | null; logoAlt?: string | null; logoLinkUrl?: string | null; showCart?: boolean; showHotline?: boolean; hotlineLabel?: string | null; hotlineNumber?: string | null;
  label?: string | null; linkUrl?: string | null; openInNewTab?: boolean;
  imageUrl?: string | null; imageAlt?: string | null; bannerImageUrl?: string | null; bannerImageAlt?: string | null; buttonLabel?: string | null; buttonLinkUrl?: string | null;
  secondaryButtonLabel?: string | null; secondaryButtonLinkUrl?: string | null; secondaryOpenInNewTab?: boolean;
  title?: string | null; subtitle?: string | null; titleLine1?: string | null; titleLine2?: string | null; description?: string | null; linkLabel?: string | null;
  inputPlaceholder?: string | null; successMessage?: string | null; errorMessage?: string | null;
  startsAt?: string; endsAt?: string; showCountdown?: boolean; showAfterEnd?: boolean;
};
export type CatalogType = { id: string; code: string; slug?: string; name: string };
export type CatalogVariant = { id: string; sku: string; name: string; packaging?: string; unitVolume?: number | string | null; volumeUnit?: string | null; listPrice: number | string | null; sellingPrice: number | string | null; flashPrice?: number | string; flashStartsAt?: string; flashEndsAt?: string };
export type CatalogProduct = {
  id: string; code: string; slug: string; name: string; shortName?: string; categoryId?: string;
  productLineId?: string; description?: string; overview?: string; suitableSkinTypes?: string; careNeeds?: string[]; keyIngredients?: string;
  ingredients?: string; benefits?: string; usageInstructions?: string; displayLabel?: string;
  isFeatured?: boolean; isBestSeller?: boolean; publishedAt?: string | null;
  imageUrl: string; catalogImageUrl?: string; variants: CatalogVariant[];
};
export type FooterGroup = { id: string; title: string; links: { id: string; label: string; linkUrl: string; openInNewTab: boolean }[] };
export type CmsPage = { title: string; slug: string; excerpt?: string | null; content: PageContent; publishedAt?: string | null };
export type CmsContent = {
  products?: CatalogProduct[]; productTypes?: CatalogType[]; productLines?: CatalogType[];
  announcement: CmsItem | null; header: CmsItem | null; menu: CmsItem[];
  banners?: CmsItem[]; flashSales?: CmsItem[]; skinNeedSection?: CmsItem | null; skinNeeds?: CmsItem[]; featuredLines?: CmsItem[];
  underBanner?: CmsItem | null; newsletter: CmsItem | null; footer?: CmsItem | null; footerGroups?: FooterGroup[]; shopHero?: CmsItem | null;
};
type Envelope<T> = { success: boolean; data: T; message?: string };
const base = (import.meta.env.VITE_CMS_API_URL || "").replace(/\/$/, "");
const code = import.meta.env.VITE_CMS_SITE_CODE || "capitano";
export const cmsEnabled = Boolean(base);
const endpoint = `${base}/api/public/v1/sites/${encodeURIComponent(code)}`;
export class CmsResponseError extends Error {
  constructor(readonly status: number) {
    super("Không thể tải nội dung. Vui lòng thử lại.");
  }
}

async function request<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${endpoint}/${path}`, options);
  if (!response.ok) throw new CmsResponseError(response.status);
  const result: Envelope<T> = await response.json();
  if (!result.success) throw new Error(result.message || "Yêu cầu chưa thành công.");
  return result.data;
}

export function fetchCmsPage(slug: string, signal?: AbortSignal) {
  return request<CmsPage>("pages/" + encodeURIComponent(slug), { signal });
}

const localFlashSaleEnabled = import.meta.env.DEV && !cmsEnabled && import.meta.env.VITE_LOCAL_FLASH_SALE === "1";
const localFlashSaleStartAtom = atom(import.meta.env.DEV && localFlashSaleEnabled ? readLocalFlashSaleStart() : null);
const localDataAtom = atom(get => {
  if (import.meta.env.DEV && localFlashSaleEnabled) {
    const start = get(localFlashSaleStartAtom);
    if (start !== null) return { content: withLocalFlashSale(capitanoContent, start) };
  }
  return { content: capitanoContent };
});

export function useRestartLocalFlashSale() {
  const setStart = useSetAtom(localFlashSaleStartAtom);
  if (!import.meta.env.DEV || !localFlashSaleEnabled || previewEnabled) return undefined;

  return () => {
    const start = Date.now();
    saveLocalFlashSaleStart(start);
    setStart(start);
  };
}

function useFlashPriceUpdates(products?: CatalogProduct[]) {
  const [, refresh] = useReducer(value => value + 1, 0);
  useEffect(() => {
    if (!products?.some(product => product.variants[0]?.flashPrice != null)) return;
    let timer: number | undefined;
    function schedule() {
      const now = Date.now();
      const next = getNextFlashPriceChange(products, now);
      if (next === undefined) return;
      timer = window.setTimeout(update, Math.min(next - now, 2_147_483_647));
    }
    function update() {
      window.clearTimeout(timer);
      refresh();
      schedule();
    }
    schedule();
    window.addEventListener("focus", update);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", update);
    };
  }, [products]);
}

export function useCmsContent(page: "home" | "shop") {
  const localData = useAtomValue(localDataAtom);
  const preview = usePreviewSnapshot();
  const query = useQuery({
    queryKey: ["cms", base, code, page],
    queryFn: ({ signal }) => request<{ content: CmsContent }>(page, { signal }),
    enabled: !previewEnabled && cmsEnabled && typeof window !== "undefined",
    staleTime: 0,
    retry: false,
    refetchInterval: cmsEnabled && !previewEnabled ? 30_000 : false,
    refetchOnWindowFocus: true,
  });

  const isLocal = !previewEnabled && !cmsEnabled;
  useFlashPriceUpdates(previewEnabled ? undefined : (isLocal ? localData : query.data)?.content.products);

  if (previewEnabled) {
    return preview
      ? { ...query, data: { content: preview.content }, isPending: false, isLoading: false, isError: false, isLocal: false }
      : { ...query, data: undefined, isPending: true, isLoading: true, isError: false, isLocal: false };
  }
  if (isLocal) {
    return { ...query, data: localData, isPending: false, isLoading: false, isError: false, isLocal: true };
  }
  return { ...query, isError: query.isError && !query.data, isLocal: false };
}
export function subscribeNewsletter(email: string, privacyConsent: boolean) {
  if (privacyConsent !== true) return Promise.reject(new Error("Vui lòng đồng ý nhận tin và chính sách bảo mật."));
  if (previewEnabled) return Promise.reject(new Error("Form đăng ký chỉ hoạt động trên website thật."));
  if (!cmsEnabled) return Promise.reject(new Error("Đăng ký nhận tin chưa sẵn sàng."));
  return request<{ message: string }>("newsletter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, privacyConsent }) });
}
export function menuTree(rows: CmsItem[], parentId: string | null = null): NavigationItem[] {
  return rows.filter(row => (row.parentId || null) === parentId).map(row => ({ id: row.id, label: row.label || "", to: row.linkUrl || "#", openInNewTab: row.openInNewTab, children: menuTree(rows, row.id) }));
}

export function recordSiteVisit(id: string) {
  if (!cmsEnabled || previewEnabled || window.self !== window.top) return Promise.resolve();
  return request<{ recorded: boolean }>("visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }), keepalive: true });
}

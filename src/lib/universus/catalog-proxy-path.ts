/** Shared by Edge middleware and the browser. Keep decompression in the browser loader. */
export function catalogProxyPath(catalogUrl: string): string | null {
  try {
    const { pathname } = new URL(catalogUrl);
    return pathname.startsWith("/catalog/") ? `/catalog-proxy/${pathname.slice("/catalog/".length)}` : null;
  } catch {
    return null;
  }
}

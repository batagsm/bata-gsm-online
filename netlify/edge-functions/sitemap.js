const FIRESTORE_COLLECTION = "https://firestore.googleapis.com/v1/projects/bata-gsm-online/databases/(default)/documents/artifacts/bata-gsm-online/public/data/products";
const SITE_URL = "https://batagsm.com.ng";

function productSlug(name) {
  return name.toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^\-+/, "")
    .replace(/\-+$/, "");
}

function xmlEscape(value) {
  return String(value).replace(/[<>&"']/g, (char) => ({
    "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;", "'": "&apos;"
  })[char]);
}

export default async () => {
  try {
    const urls = new Set([SITE_URL + "/"]);
    let pageToken = "";
    for (let page = 0; page < 100; page++) {
      const endpoint = new URL(FIRESTORE_COLLECTION);
      endpoint.searchParams.set("pageSize", "1000");
      if (pageToken) endpoint.searchParams.set("pageToken", pageToken);
      const response = await fetch(endpoint.toString(), { headers: { Accept: "application/json" } });
      if (!response.ok) {
        return new Response("Unable to load product sitemap.", {
          status: 503,
          headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
        });
      }
      const data = await response.json();
      for (const document of data.documents || []) {
        const name = document?.fields?.name?.stringValue;
        if (typeof name !== "string" || !name.trim()) continue;
        const slug = productSlug(name.trim());
        if (slug) urls.add(SITE_URL + "/product/" + encodeURIComponent(slug));
      }
      pageToken = data.nextPageToken || "";
      if (!pageToken) break;
    }
    const entries = Array.from(urls)
      .map((loc) => "  <url><loc>" + xmlEscape(loc) + "</loc></url>")
      .join("\n");
    const xml = '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      entries + "\n</urlset>\n";
    return new Response(xml, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=300, s-maxage=300",
        "x-content-type-options": "nosniff"
      }
    });
  } catch {
    return new Response("Unable to generate product sitemap.", {
      status: 503,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" }
    });
  }
};

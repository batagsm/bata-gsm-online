// Dynamically generate a sitemap from the public Firestore product catalogue.
// This keeps newly added and removed products in sync without manual sitemap edits.
const SITE_ORIGIN = "https://batagsm.com.ng";
const FIRESTORE_COLLECTION =
  "https://firestore.googleapis.com/v1/projects/bata-gsm-online/databases/(default)/documents/artifacts/bata-gsm-online/public/data/products";

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function xmlEscape(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export default async () => {
  try {
    const urls = new Map();
    urls.set(SITE_ORIGIN + "/", null);

    let pageToken = "";
    do {
      const endpoint = new URL(FIRESTORE_COLLECTION);
      endpoint.searchParams.set("pageSize", "1000");
      if (pageToken) endpoint.searchParams.set("pageToken", pageToken);

      const response = await fetch(endpoint.toString(), {
        headers: { Accept: "application/json" }
      });
      if (!response.ok) {
        return new Response("Unable to read the public product catalogue.", {
          status: 503,
          headers: {
            "content-type": "text/plain; charset=UTF-8",
            "cache-control": "no-store",
            "retry-after": "300"
          }
        });
      }

      const data = await response.json();
      for (const document of data.documents || []) {
        const fields = document.fields || {};
        const name = fields.name && fields.name.stringValue;
        const slug = slugify(name);
        if (!slug) continue;

        const loc = SITE_ORIGIN + "/product/" + encodeURIComponent(slug);
        const modified = document.updateTime || document.createTime || null;
        if (!urls.has(loc) || modified) urls.set(loc, modified);
      }
      pageToken = data.nextPageToken || "";
    } while (pageToken);

    const entries = Array.from(urls.entries()).map(([loc, modified]) => {
      const lastmod = modified
        ? "<lastmod>" + xmlEscape(new Date(modified).toISOString()) + "</lastmod>"
        : "";
      return "<url><loc>" + xmlEscape(loc) + "</loc>" + lastmod + "</url>";
    });

    const xml =
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
      entries.join("") +
      "</urlset>";

    return new Response(xml, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=UTF-8",
        "cache-control": "public, max-age=300, s-maxage=300",
        "x-content-type-options": "nosniff"
      }
    });
  } catch {
    return new Response("Unable to generate sitemap.", {
      status: 503,
      headers: {
        "content-type": "text/plain; charset=UTF-8",
        "cache-control": "no-store",
        "retry-after": "300"
      }
    });
  }
};

// Server-render product metadata for crawlers and social previews.
const SITE_ORIGIN = "https://batagsm.com.ng";
const FIRESTORE_COLLECTION =
  "https://firestore.googleapis.com/v1/projects/bata-gsm-online/databases/(default)/documents/artifacts/bata-gsm-online/public/data/products";
const FALLBACK_IMAGE = "https://placehold.co/512x512/16a34a/ffffff?text=B";

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function htmlEscape(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fieldValue(fields, key, fallback = "") {
  const field = fields[key];
  if (!field) return fallback;
  return field.stringValue ?? field.integerValue ?? field.doubleValue ?? field.booleanValue ?? fallback;
}

function numericPrice(fields) {
  const field = fields.price || {};
  const value = field.integerValue ?? field.doubleValue ?? field.stringValue ?? 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

async function findProduct(slug) {
  let pageToken = "";
  do {
    const endpoint = new URL(FIRESTORE_COLLECTION);
    endpoint.searchParams.set("pageSize", "1000");
    if (pageToken) endpoint.searchParams.set("pageToken", pageToken);
    const response = await fetch(endpoint.toString(), {
      headers: { Accept: "application/json" }
    });
    if (!response.ok) throw new Error("Firestore product lookup failed");
    const data = await response.json();
    for (const document of data.documents || []) {
      const fields = document.fields || {};
      const name = fieldValue(fields, "name");
      if (name && slugify(name) === slug) {
        return {
          name: String(name),
          description: String(fieldValue(fields, "description", "Bata GSM Online Marketplace")),
          image: String(fieldValue(fields, "imageLink", FALLBACK_IMAGE)),
          price: numericPrice(fields),
          id: String(fieldValue(fields, "id", document.name.split("/").pop())),
          sellerName: String(fieldValue(fields, "sellerName", "Bata GSM Online"))
        };
      }
    }
    pageToken = data.nextPageToken || "";
  } while (pageToken);
  return null;
}

export default async (request, context) => {
  try {
    const url = new URL(request.url);
    const pathParts = url.pathname.split("/").filter(Boolean);
    const slug = pathParts[pathParts.length - 1] || "";
    const response = await context.next();
    let html = await response.text();

    const matchedProduct = await findProduct(decodeURIComponent(slug));
    if (!matchedProduct) {
      return new Response(html, {
        status: response.status,
        headers: new Headers(response.headers)
      });
    }

    const canonicalUrl = SITE_ORIGIN + "/product/" + encodeURIComponent(slugify(matchedProduct.name));
    const description = matchedProduct.description.slice(0, 300);
    const title = matchedProduct.name + " | Bata GSM Online";
    const productSchema = {
      "@context": "https://schema.org",
      "@type": "Product",
      "name": matchedProduct.name,
      "image": matchedProduct.image,
      "description": description,
      "sku": matchedProduct.id,
      "offers": {
        "@type": "Offer",
        "url": canonicalUrl,
        "priceCurrency": "NGN",
        "price": matchedProduct.price,
        "availability": "https://schema.org/InStock",
        "seller": { "@type": "Organization", "name": matchedProduct.sellerName }
      }
    };

    html = html.replace(/<title>.*?<\/title>/i,
      "<title>" + htmlEscape(title) + "</title>");
    html = html.replace(/<link\s+rel=["']canonical["'][^>]*>/i,
      '<link rel="canonical" href="' + htmlEscape(canonicalUrl) + '" id="canonical-url">');

    const meta = [
      [/(<meta\s+name=["']description["']\s+content=["'])[^"']*(["'][^>]*>)/i, description],
      [/(<meta\s+property=["']og:title["']\s+content=["'])[^"']*(["'][^>]*>)/i, title],
      [/(<meta\s+property=["']og:description["']\s+content=["'])[^"']*(["'][^>]*>)/i, description],
      [/(<meta\s+property=["']og:image["']\s+content=["'])[^"']*(["'][^>]*>)/i, matchedProduct.image],
      [/(<meta\s+property=["']og:url["']\s+content=["'])[^"']*(["'][^>]*>)/i, canonicalUrl],
      [/(<meta\s+name=["']twitter:title["']\s+content=["'])[^"']*(["'][^>]*>)/i, title],
      [/(<meta\s+name=["']twitter:description["']\s+content=["'])[^"']*(["'][^>]*>)/i, description],
      [/(<meta\s+name=["']twitter:image["']\s+content=["'])[^"']*(["'][^>]*>)/i, matchedProduct.image]
    ];
    for (const [pattern, value] of meta) {
      html = html.replace(pattern, (_, before, after) => before + htmlEscape(value) + after);
    }

    const schemaTag = '<script type="application/ld+json" id="product-schema">' +
      JSON.stringify(productSchema).replace(/</g, "\\u003c") +
      "</script>";
    const schemaPattern = /<script\s+type=["']application\/ld\+json["']\s+id=["']product-schema["'][^>]*>.*?<\/script>/is;
    if (schemaPattern.test(html)) {
      html = html.replace(schemaPattern, schemaTag);
    } else {
      html = html.replace("</head>", schemaTag + "</head>");
    }

    const headers = new Headers(response.headers);
    headers.delete("content-length");
    headers.delete("content-encoding");
    headers.set("content-type", "text/html; charset=UTF-8");

    return new Response(html, {
      status: response.status,
      headers
    });
  } catch {
    return context.next();
  }
};

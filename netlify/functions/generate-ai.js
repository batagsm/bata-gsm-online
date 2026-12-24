// Netlify serverless function: Gemini API key must be set as GEMINI_API_KEY
// in Netlify site environment variables. Never commit the key to Git.
exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  };

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers: { ...headers, Allow: "POST" }, body: JSON.stringify({ error: "Method not allowed." }) };
  }

  if (!process.env.GEMINI_API_KEY) {
    return { statusCode: 503, headers, body: JSON.stringify({ error: "AI service is not configured yet. Add GEMINI_API_KEY in Netlify environment variables." }) };
  }

  let input;
  try {
    input = JSON.parse(event.body || "{}");
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid request body." }) };
  }

  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  const type = input.type;
  if (!prompt || prompt.length > 4000 || !["desc", "ad"].includes(type)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: "Invalid AI request." }) };
  }

  try {
    const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
    const url = "https://generativelanguage.googleapis.com/v1beta/models/" +
      encodeURIComponent(model) + ":generateContent";
    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": process.env.GEMINI_API_KEY
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { maxOutputTokens: 600, temperature: 0.7 }
      })
    });

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      const status = response.status === 429 ? 429 : 502;
      return { statusCode: status, headers, body: JSON.stringify({ error: status === 429 ? "AI request limit reached. Please try again later." : "Gemini could not complete the request. Check the API key and model settings." }) };
    }

    const text = result?.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("")
      .trim();
    if (!text) {
      return { statusCode: 502, headers, body: JSON.stringify({ error: "Gemini returned an empty response." }) };
    }

    return { statusCode: 200, headers, body: JSON.stringify({ text }) };
  } catch {
    return { statusCode: 502, headers, body: JSON.stringify({ error: "AI service connection failed. Please try again." }) };
  }
};

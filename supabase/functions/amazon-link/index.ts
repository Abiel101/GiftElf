import { resolveAmazonShortUrl } from "../../../src/lib/product-links.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (request.method !== "POST")
    return json({ error: "Method not allowed." }, 405)

  try {
    const body = await request.json()
    const input = typeof body.url === "string" ? body.url : ""
    const url = await resolveAmazonShortUrl(input, async (currentUrl) => {
      const response = await fetch(currentUrl, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(8000),
      })
      if (![301, 302, 303, 307, 308].includes(response.status)) {
        await response.body?.cancel()
        return null
      }
      const location = response.headers.get("location")
      await response.body?.cancel()
      return location
    })
    // The resolver returns as soon as the destination is not a short domain.
    return json({ url })
  } catch {
    return json({ error: "Could not resolve this Amazon short link." }, 422)
  }
})

import { createClient } from "npm:@supabase/supabase-js@2"
import {
  isBlockedHostname,
  isBlockedIpAddress,
  MAX_IMAGE_BYTES,
  secureImageUrl,
  validateImageMetadata,
} from "../../../src/lib/image-validation.ts"

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
}
const bucket = "gift-images"

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  })
}

async function publicHost(url: URL) {
  const host = url.hostname.replace(/^\[|\]$/g, "")
  if (isBlockedHostname(host)) return false
  if (host.includes(":") || /^\d+(?:\.|$)/.test(host)) {
    return !isBlockedIpAddress(host)
  }

  const results = await Promise.allSettled([
    Deno.resolveDns(host, "A"),
    Deno.resolveDns(host, "AAAA"),
  ])
  const addresses = results.flatMap((result) =>
    result.status === "fulfilled" ? result.value : []
  )
  return (
    addresses.length > 0 &&
    addresses.every((address) => !isBlockedIpAddress(address))
  )
}

async function fetchBoundedImage(input: string) {
  const signal = AbortSignal.timeout(8000)
  let current = new URL(input)

  for (let redirects = 0; redirects <= 5; redirects += 1) {
    if (!(await publicHost(current))) {
      return { rejected: "Image links to a private or unavailable host." }
    }
    const response = await fetch(current, {
      redirect: "manual",
      signal,
      headers: { Accept: "image/*" },
    })

    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.get("location")
      await response.body?.cancel()
      if (!location || redirects === 5) {
        return { rejected: "The image link redirected too many times." }
      }
      const next = new URL(location, current)
      const httpsUrl = secureImageUrl(next.toString())
      if (!httpsUrl) return { rejected: "The image link is not valid." }
      current = new URL(httpsUrl)
      continue
    }

    const contentType =
      response.headers.get("content-type")?.split(";")[0].trim() ?? null
    const contentLengthHeader = response.headers.get("content-length")
    const contentLength =
      contentLengthHeader && /^\d+$/.test(contentLengthHeader)
        ? Number(contentLengthHeader)
        : null
    const metadata = validateImageMetadata(contentType, contentLength)
    if (!metadata.valid || !contentType) {
      await response.body?.cancel()
      return {
        rejected: metadata.error ?? "The image link must point to an image.",
      }
    }
    if (!response.ok) {
      await response.body?.cancel()
      return { rejected: "The image could not be downloaded." }
    }
    if (!response.body) {
      return { rejected: "The image response was empty." }
    }

    const reader = response.body.getReader()
    const chunks: Uint8Array[] = []
    let size = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        size += value.byteLength
        if (size >= MAX_IMAGE_BYTES) {
          await reader.cancel()
          return { rejected: "Images must be smaller than 10 MB." }
        }
        chunks.push(value)
      }
    } finally {
      reader.releaseLock()
    }
    if (size === 0) return { rejected: "The image response was empty." }
    const bytes = new ArrayBuffer(size)
    const imageBytes = new Uint8Array(bytes)
    let offset = 0
    for (const chunk of chunks) {
      imageBytes.set(chunk, offset)
      offset += chunk.byteLength
    }
    return { blob: new Blob([bytes], { type: contentType }), contentType }
  }

  return { rejected: "The image link redirected too many times." }
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders })
  }
  if (request.method !== "POST")
    return json({ error: "Method not allowed." }, 405)

  const authorization = request.headers.get("authorization") ?? ""
  const token = authorization.replace(/^Bearer\s+/i, "")
  const supabaseUrl = Deno.env.get("SUPABASE_URL")
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")
  if (!token || !supabaseUrl || !anonKey || !serviceKey) {
    return json({ error: "Sign in before saving an image." }, 401)
  }

  try {
    const authClient = createClient(supabaseUrl, anonKey)
    const { data: authData, error: authError } =
      await authClient.auth.getUser(token)
    if (authError || !authData.user) {
      return json({ error: "Sign in before saving an image." }, 401)
    }
    const body = await request.json()
    const inputUrl = typeof body.url === "string" ? body.url : ""
    const originalImageUrl =
      typeof body.originalImageUrl === "string"
        ? body.originalImageUrl
        : inputUrl
    if (inputUrl.length > 2048 || originalImageUrl.length > 2048) {
      return json({
        rejected: true,
        error: "Image links must be 2,048 characters or fewer.",
      })
    }
    const secureUrl = secureImageUrl(inputUrl)
    const secureOriginalUrl = secureImageUrl(originalImageUrl)
    if (!secureUrl || !secureOriginalUrl) {
      return json({ rejected: true, error: "Use a valid HTTPS image link." })
    }

    const result = await fetchBoundedImage(secureUrl)
    if ("rejected" in result)
      return json({ rejected: true, error: result.rejected })
    if ("warning" in result) {
      return json({
        imageUrl: secureOriginalUrl,
        originalImageUrl: secureOriginalUrl,
        warning: result.warning,
      })
    }

    try {
      const admin = createClient(supabaseUrl, serviceKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      })
      const path = `${authData.user.id}/${crypto.randomUUID()}`
      const { error: uploadError } = await admin.storage
        .from(bucket)
        .upload(path, result.blob, {
          contentType: result.contentType,
          upsert: false,
        })
      if (uploadError) throw uploadError
      const { data } = admin.storage.from(bucket).getPublicUrl(path)
      return json({
        imageUrl: data.publicUrl,
        originalImageUrl: secureOriginalUrl,
      })
    } catch {
      return json({
        imageUrl: secureOriginalUrl,
        originalImageUrl: secureOriginalUrl,
        warning:
          "The image was saved as its original link because storage was unavailable.",
      })
    }
  } catch {
    return json(
      {
        imageUrl: null,
        originalImageUrl: null,
        error: "The image could not be processed. Try another image link.",
      },
      500
    )
  }
})

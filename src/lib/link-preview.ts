import type { GiftElfSupabaseClient } from "@/lib/supabase"

export type LinkPreview = {
  title: string | null
  image: string | null
  description: string | null
  price: number | null
}

const emptyPreview: LinkPreview = {
  title: null,
  image: null,
  description: null,
  price: null,
}

function webUrl(value: unknown) {
  if (typeof value !== "string") return null
  try {
    const url = new URL(value.trim())
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null
  } catch {
    return null
  }
}

// Meta tags are read server-side by the `link-preview` edge function because
// browsers can't fetch other sites' HTML. Failures are non-fatal: the gift is
// still saved with whatever the user typed.
export async function fetchLinkPreview(
  client: GiftElfSupabaseClient,
  url: string
): Promise<LinkPreview> {
  try {
    const { data, error } = await client.functions.invoke("link-preview", {
      body: { url },
    })
    if (error || !data) return emptyPreview
    const preview = data as {
      title?: unknown
      image?: unknown
      description?: unknown
      price?: unknown
    }
    const title =
      typeof preview.title === "string"
        ? preview.title.trim().slice(0, 120)
        : ""
    const description =
      typeof preview.description === "string"
        ? preview.description.trim().slice(0, 500)
        : ""
    const price =
      typeof preview.price === "number" &&
      Number.isFinite(preview.price) &&
      preview.price >= 0
        ? preview.price
        : null
    return {
      title: title || null,
      image: webUrl(preview.image),
      description: description || null,
      price,
    }
  } catch {
    return emptyPreview
  }
}

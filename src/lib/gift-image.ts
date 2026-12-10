import type { GiftElfSupabaseClient } from "@/lib/supabase"

export type StoredGiftImage = {
  imageUrl: string | null
  originalImageUrl: string | null
  error?: string
  warning?: string
}

export async function storeGiftImage(
  client: GiftElfSupabaseClient,
  url: string,
  originalImageUrl: string
): Promise<StoredGiftImage> {
  try {
    const { data, error } = await client.functions.invoke("store-gift-image", {
      body: { url, originalImageUrl },
    })
    if (error) {
      return {
        imageUrl: null,
        originalImageUrl: null,
        error: "The image could not be validated or saved. Try again.",
      }
    }

    const result = data as {
      imageUrl?: unknown
      originalImageUrl?: unknown
      error?: unknown
      warning?: unknown
    } | null
    return {
      imageUrl: typeof result?.imageUrl === "string" ? result.imageUrl : null,
      originalImageUrl:
        typeof result?.originalImageUrl === "string"
          ? result.originalImageUrl
          : null,
      error: typeof result?.error === "string" ? result.error : undefined,
      warning: typeof result?.warning === "string" ? result.warning : undefined,
    }
  } catch {
    return {
      imageUrl: null,
      originalImageUrl: null,
      error: "The image could not be validated or saved. Try again.",
    }
  }
}

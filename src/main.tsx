import { StrictMode } from "react"
import { createRoot } from "react-dom/client"

import "./index.css"
import App from "./App.tsx"
import { ThemeProvider } from "@/components/theme-provider.tsx"
import { Toaster } from "@/components/ui/toast.tsx"
import { parseShareTarget, PENDING_GIFT_SHARE_KEY } from "@/lib/product-links"
import { applyCachedThemeToDocument } from "@/lib/theme-cache.ts"

const shareParams = new URLSearchParams(window.location.search)
if (shareParams.get("share") === "gift") {
  const sharedProduct = parseShareTarget({
    title: shareParams.get("title") ?? "",
    text: shareParams.get("text") ?? "",
    url: shareParams.get("url") ?? "",
  })
  let storedShare = !sharedProduct
  if (sharedProduct) {
    try {
      window.sessionStorage.setItem(
        PENDING_GIFT_SHARE_KEY,
        JSON.stringify(sharedProduct)
      )
      storedShare = true
    } catch (error) {
      console.error("Could not store the shared gift link.", error)
    }
  }
  if (storedShare) {
    for (const key of ["share", "title", "text", "url"]) {
      shareParams.delete(key)
    }
    const query = shareParams.toString()
    window.history.replaceState(
      window.history.state,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`
    )
  }
}

applyCachedThemeToDocument()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider>
      <Toaster>
        <App />
      </Toaster>
    </ThemeProvider>
  </StrictMode>
)

if ("serviceWorker" in navigator && import.meta.env.PROD) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js")
  })
}

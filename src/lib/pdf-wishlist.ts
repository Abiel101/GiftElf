import * as pdfjs from "pdfjs-dist"
import pdfWorkerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url"

pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl

export type PdfWishlistItem = {
  title: string
  price: number | null
}

type PositionedText = {
  x: number
  width: number
  text: string
}

type PdfLine = {
  allText: string
  titleText: string
}

function priceFromText(text: string) {
  const match = /(?:\$|USD\s*)\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})?)/i.exec(text)
  if (!match) return null
  const price = Number(match[1].replace(/,/g, ""))
  return Number.isFinite(price) ? price : null
}

function joinParts(parts: PositionedText[]) {
  let value = ""
  let previous: PositionedText | undefined

  for (const part of parts) {
    if (
      previous &&
      part.x - (previous.x + previous.width) > 0.5 &&
      !value.endsWith(" ")
    ) {
      value += " "
    }
    value += part.text
    previous = part
  }
  return value
}

export async function readPdfWishlist(file: File) {
  const loadingTask = pdfjs.getDocument({
    data: await file.arrayBuffer(),
  })
  const document = await loadingTask.promise

  try {
    if (document.numPages > 50) {
      throw new Error("Import a PDF with 50 pages or fewer.")
    }

    const items: PdfWishlistItem[] = []
    const allLines: string[] = []
    let inTable = false
    let titleLines: string[] = []
    let prices: number[] = []

    const finishItem = () => {
      const title = titleLines
        .join(" ")
        .replace(/\s+/g, " ")
        .replace(/\s*[|]\s*$/, "")
        .trim()
      if (title) {
        items.push({ title: title.slice(0, 120), price: prices[0] ?? null })
      }
      titleLines = []
      prices = []
    }

    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber)
      const viewport = page.getViewport({ scale: 1 })
      const content = await page.getTextContent()
      const linesByY = new Map<number, PositionedText[]>()

      for (const item of content.items) {
        if (!("str" in item) || !("transform" in item) || !item.str.trim()) {
          continue
        }
        const x = Number(item.transform[4])
        const y = Number(item.transform[5])
        const width = Number(item.width)
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          !Number.isFinite(width)
        ) {
          continue
        }
        const key = Math.round(y / 2) * 2
        const line = linesByY.get(key) ?? []
        line.push({ x, width, text: item.str.trim() })
        linesByY.set(key, line)
      }

      const lines: PdfLine[] = [...linesByY.entries()]
        .sort(([a], [b]) => b - a)
        .map(([, parts]) => {
          const ordered = parts.sort((a, b) => a.x - b.x)
          return {
            allText: joinParts(ordered),
            titleText: joinParts(
              ordered.filter((part) => part.x < viewport.width * 0.75)
            ),
          }
        })

      for (const line of lines) {
        allLines.push(line.allText)
        if (
          !inTable &&
          /\btitle\b/i.test(line.allText) &&
          /\bprice\b/i.test(line.allText)
        ) {
          inTable = true
          continue
        }
        if (!inTable) continue

        const titleText = line.titleText.trim()
        if (/^by\s+/i.test(titleText)) {
          finishItem()
          continue
        }
        if (
          !titleText ||
          /^(title|comments|price|quantity|has)\b/i.test(titleText)
        ) {
          continue
        }

        const price = priceFromText(line.allText)
        if (price !== null) prices.push(price)

        const titleOnly = titleText.replace(
          /(?:\$|USD\s*)\s*\d{1,3}(?:,\d{3})*(?:\.\d{2})?/gi,
          ""
        )
        if (titleOnly) titleLines.push(titleOnly)
      }
      page.cleanup()
    }

    if (titleLines.length) finishItem()
    return { items, text: allLines.join("\n") }
  } finally {
    await loadingTask.destroy()
  }
}

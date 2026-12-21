import { DBProduct, DBCategory, DBOrder, DBPayment, DBReview, DEFAULT_TAXONOMY } from './supabaseBackend'
import { getProductSizes, LIVE_PRODUCTS } from './catalogData'
import { getProductSelfColor, syncProductColorClusters } from './colorService'

const DB_NAME = 'arovia_fit_idb'
const DB_VERSION = 1
const STORE_PRODUCTS = 'products'
const STORE_CATEGORIES = 'categories'
const STORE_PHOTOS = 'uploaded_photos'
const STORE_ORDERS = 'orders'

// In-memory cache for ultra-fast sync access
let memoryProducts: DBProduct[] | null = null
let memoryCategories: DBCategory[] | null = null

// Initialize or open IndexedDB
function openIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !window.indexedDB) {
    return Promise.resolve(null)
  }
  return new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION)

      request.onupgradeneeded = (event: any) => {
        const db = event.target.result as IDBDatabase
        if (!db.objectStoreNames.contains(STORE_PRODUCTS)) {
          db.createObjectStore(STORE_PRODUCTS, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(STORE_CATEGORIES)) {
          db.createObjectStore(STORE_CATEGORIES, { keyPath: 'name' })
        }
        if (!db.objectStoreNames.contains(STORE_PHOTOS)) {
          db.createObjectStore(STORE_PHOTOS, { keyPath: 'id' })
        }
        if (!db.objectStoreNames.contains(STORE_ORDERS)) {
          db.createObjectStore(STORE_ORDERS, { keyPath: 'id' })
        }
      }

      request.onsuccess = (event: any) => {
        resolve(event.target.result as IDBDatabase)
      }

      request.onerror = (err) => {
        console.warn('IndexedDB open error, falling back to localStorage:', err)
        resolve(null)
      }
    } catch (e) {
      console.warn('IndexedDB exception:', e)
      resolve(null)
    }
  })
}

// ─── Broadcast Channel for Cross-Tab / Cross-Window Live Sync ────────────────
let broadcastChannel: BroadcastChannel | null = null
if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
  try {
    broadcastChannel = new BroadcastChannel('arovia_channel')
  } catch (e) { }
}

export function broadcastEvent(event: string, payload?: any) {
  if (typeof window === 'undefined') return
  try {
    broadcastChannel?.postMessage({ event, payload, timestamp: Date.now() })
    window.dispatchEvent(new CustomEvent(event, { detail: payload }))
  } catch (e) { }
}

export function onBroadcastEvent(event: string, callback: (payload?: any) => void) {
  if (typeof window === 'undefined') return () => { }

  const handleCustom = (e: any) => {
    callback(e.detail)
  }
  window.addEventListener(event, handleCustom)

  const handleChannel = (msg: MessageEvent) => {
    if (msg.data && msg.data.event === event) {
      callback(msg.data.payload)
    }
  }
  broadcastChannel?.addEventListener('message', handleChannel)

  return () => {
    window.removeEventListener(event, handleCustom)
    broadcastChannel?.removeEventListener('message', handleChannel)
  }
}

// Helper to sanitize corrupt/truncated image data and enforce valid size & color matrix
export function sanitizeProduct(p: DBProduct): DBProduct {
  const isCorrupted = (str?: string) => Boolean(str && str.startsWith('data:') && str.length < 200)
  const rawImgs = (Array.isArray(p.images) ? p.images : [p.imgId])
    .filter(u => u && typeof u === 'string' && !isCorrupted(u))
  const validImgs = Array.from(new Set(rawImgs))
  const validImgId = p.imgId && !isCorrupted(p.imgId) ? p.imgId : (validImgs[0] || '')

  const defaultProd = LIVE_PRODUCTS?.find(lp => Number(lp.id) === Number(p.id))
  const hasExplicitVariants = Array.isArray(p.colorVariants)
  const rawColors: string[] = Array.isArray(p.colors) && p.colors.length > 0
    ? p.colors
    : (defaultProd?.colors || ['#111111'])

  let validColorVariants = hasExplicitVariants
    ? (p.colorVariants!.length > 0 ? p.colorVariants : undefined)
    : undefined

  // If colorVariants wasn't stored separately (e.g. fresh from Supabase), only enrich labels/links
  // for colors that actually exist in p.colors — never re-add deleted colors from LIVE_PRODUCTS
  if (!hasExplicitVariants && defaultProd?.colorVariants && defaultProd.colorVariants.length > 0) {
    const colorSet = new Set(rawColors.map((c: string) => c.toLowerCase().trim()))
    const matched = defaultProd.colorVariants.filter((v: { color?: string }) =>
      v.color && colorSet.has(v.color.toLowerCase().trim())
    )
    if (matched.length > 0) {
      validColorVariants = rawColors.map((c: string) => {
        const hit = matched.find((m: { color: string }) => m.color.toLowerCase() === c.toLowerCase())
        return hit || { color: c }
      })
    }
  }

  let resolvedColors: string[] = validColorVariants
    ? validColorVariants.map(v => v.color)
    : rawColors

  const selfColor = getProductSelfColor({ ...p, colorVariants: validColorVariants, colors: resolvedColors })
  const selfIdx = resolvedColors.findIndex((c: string) => c.toLowerCase() === selfColor.toLowerCase())
  if (selfIdx > 0) {
    resolvedColors = [resolvedColors[selfIdx], ...resolvedColors.filter((_: string, i: number) => i !== selfIdx)]
  }

  return {
    ...p,
    imgId: validImgId,
    images: validImgs.length > 0 ? validImgs : (validImgId ? [validImgId] : []),
    sizes: getProductSizes(p),
    colors: resolvedColors,
    colorVariants: validColorVariants
  }
}

// Merge products while guaranteeing that multi-photo galleries are never lost or downgraded
export function mergeProductsPreservingImages(currentList: DBProduct[], incomingList: DBProduct[]): DBProduct[] {
  const currentMap = new Map<number, DBProduct>()
  currentList.forEach(p => currentMap.set(Number(p.id), p))

  return incomingList.map(incoming => {
    const existing = currentMap.get(Number(incoming.id))
    const defaultProd = LIVE_PRODUCTS?.find(lp => Number(lp.id) === Number(incoming.id))
    if (!existing) return sanitizeProduct(incoming)

    const existingImgs = (Array.isArray(existing.images) ? existing.images : [existing.imgId])
      .filter(u => u && typeof u === 'string' && (!u.startsWith('data:') || u.length >= 200))
    const incomingImgs = (Array.isArray(incoming.images) ? incoming.images : [incoming.imgId])
      .filter(u => u && typeof u === 'string' && (!u.startsWith('data:') || u.length >= 200))

    // If incoming has fewer images (e.g. from a quota-limited lightweight sync), retain the richer existing gallery!
    const effectiveImages = incomingImgs.length >= existingImgs.length ? incomingImgs : existingImgs
    const effectiveImgId = incoming.imgId || existing.imgId || effectiveImages[0] || ''
    const effectiveVariants = (incoming.colorVariants && incoming.colorVariants.length > 0)
      ? incoming.colorVariants
      : (existing.colorVariants && existing.colorVariants.length > 0 ? existing.colorVariants : defaultProd?.colorVariants)

    return sanitizeProduct({
      ...existing,
      ...incoming,
      imgId: effectiveImgId,
      images: effectiveImages.length > 0 ? effectiveImages : (effectiveImgId ? [effectiveImgId] : []),
      colorVariants: effectiveVariants
    })
  })
}

// ─── Products Storage ────────────────────────────────────────────────────────
export async function getStoredProducts(): Promise<DBProduct[]> {
  // 1. Try IndexedDB first (source of truth for large data / images, unlimited storage)
  const db = await openIndexedDB()
  if (db) {
    try {
      const prods: DBProduct[] = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_PRODUCTS, 'readonly')
        const store = tx.objectStore(STORE_PRODUCTS)
        const req = store.getAll()
        req.onsuccess = () => resolve(req.result || [])
        req.onerror = () => reject(req.error)
      })
      if (prods && prods.length > 0) {
        const sanitized = prods.map(sanitizeProduct)
        // If memory already has richer data, merge preserving images
        const resolved = memoryProducts && memoryProducts.length > 0
          ? mergeProductsPreservingImages(memoryProducts, sanitized)
          : sanitized
        memoryProducts = resolved
        safeSaveProductsToLocalStorage(resolved)
        return resolved
      }
    } catch (e) {
      console.warn('IndexedDB read products failed:', e)
    }
  }

  // 2. Try in-memory cache
  if (memoryProducts && memoryProducts.length > 0) {
    return memoryProducts.map(sanitizeProduct)
  }

  // 3. Fallback to localStorage
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('arovia_products')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitized = parsed.map(sanitizeProduct)
          memoryProducts = sanitized
          return sanitized
        }
      }
    } catch (e) { }
  }

  return memoryProducts || []
}

export function getSyncStoredProducts(fallback: DBProduct[], allowFallback: boolean = true): DBProduct[] {
  if (memoryProducts && memoryProducts.length > 0) {
    return memoryProducts.map(sanitizeProduct)
  }
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('arovia_products')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          const sanitized = parsed.map(sanitizeProduct)
          memoryProducts = sanitized
          return sanitized
        }
      }
    } catch (e) { }
  }
  if (!allowFallback) {
    return []
  }
  const cleanFallback = fallback.map(sanitizeProduct)
  memoryProducts = cleanFallback
  return cleanFallback
}

export async function saveStoredProducts(products: DBProduct[]): Promise<void> {
  const cleanProducts = products.map(sanitizeProduct)
  memoryProducts = cleanProducts

  // 1. Save to IndexedDB (Supports 100s of MBs, never throws QuotaExceeded)
  const db = await openIndexedDB()
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_PRODUCTS, 'readwrite')
        const store = tx.objectStore(STORE_PRODUCTS)
        store.clear()
        cleanProducts.forEach(p => store.put(p))
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch (e) {
      console.warn('IndexedDB save products error:', e)
    }
  }

  // 2. Safely sync to localStorage (resilient to 5MB quota)
  safeSaveProductsToLocalStorage(cleanProducts)

  // 3. Notify all open tabs & components
  broadcastEvent('arovia_products_updated', cleanProducts)
}

function safeSaveProductsToLocalStorage(products: DBProduct[]) {
  if (typeof window === 'undefined') return
  try {
    localStorage.setItem('arovia_products', JSON.stringify(products))
  } catch (e: any) {
    // If quota exceeded, save a lightweight version with cover image only so localStorage doesn't crash
    try {
      const lightweight = products.map(p => ({
        ...p,
        images: Array.isArray(p.images) && p.images.length > 0 ? p.images.slice(0, 2) : (p.imgId ? [p.imgId] : [])
      }))
      localStorage.setItem('arovia_products', JSON.stringify(lightweight))
    } catch (err) {
      console.warn('localStorage full, IndexedDB retains complete data and multi-photo galleries')
    }
  }
}

// ─── Categories Storage ──────────────────────────────────────────────────────
export async function getStoredCategories(): Promise<DBCategory[]> {
  if (memoryCategories !== null) {
    return memoryCategories
  }

  let hasExplicitSavedFlag = false
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('arovia_categories')
      if (saved !== null) {
        hasExplicitSavedFlag = true
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length > 0) {
          memoryCategories = parsed
        }
      }
    } catch (e) {}
  }

  const db = await openIndexedDB()
  if (db) {
    try {
      const cats: DBCategory[] = await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE_CATEGORIES, 'readonly')
        const store = tx.objectStore(STORE_CATEGORIES)
        const req = store.getAll()
        req.onsuccess = () => resolve(req.result || [])
        req.onerror = () => reject(req.error)
      })
      if (cats && cats.length > 0) {
        memoryCategories = cats
        return cats
      }
    } catch (e) { }
  }

  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('arovia_categories')
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          memoryCategories = parsed
          return parsed
        }
      }
    } catch (e) { }
  }

  if (hasExplicitSavedFlag) {
    memoryCategories = []
    return []
  }

  return DEFAULT_TAXONOMY
}

export function getSyncStoredCategories(): DBCategory[] {
  if (memoryCategories !== null) return memoryCategories
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem('arovia_categories')
      if (saved !== null) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed)) {
          memoryCategories = parsed
          return parsed
        }
      }
    } catch (e) { }
  }
  return DEFAULT_TAXONOMY
}

export async function saveStoredCategories(categories: DBCategory[]): Promise<void> {
  memoryCategories = categories

  const db = await openIndexedDB()
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_CATEGORIES, 'readwrite')
        const store = tx.objectStore(STORE_CATEGORIES)
        store.clear()
        categories.forEach(c => store.put(c))
        tx.oncomplete = () => resolve()
        tx.onerror = () => reject(tx.error)
      })
    } catch (e) { }
  }

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem('arovia_categories', JSON.stringify(categories))
    } catch (e) { }
  }

  broadcastEvent('arovia_categories_updated', categories)
}

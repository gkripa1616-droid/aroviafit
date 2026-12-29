import { useState, useEffect, useMemo, lazy, Suspense } from 'react'
import { useRealtimeBackend } from './hooks/useRealtimeBackend'
import { DBProduct, DBReview, DBOrder, DBPayment, DBCategory } from './services/supabaseBackend'
import { LIVE_PRODUCTS, getProductSizes } from './services/catalogData'
import { getColorName, getProductSelfColor } from './services/colorService'
import type { ColorVariant } from './services/colorService'
import {
  RAZORPAY_KEY_ID,
  loadRazorpayCheckoutScript,
  createRazorpayServerOrder,
  verifyRazorpayServerPayment
} from './services/razorpayService'
import { generateCustomerOrderNumber, getOrderDisplayNumber } from './services/blitzshipService'

const AdminPanel = lazy(() => import('./components/AdminPanel'))
const SizeGuideModal = lazy(() => import('./components/SizeGuideModal'))
const TrackingModal = lazy(() => import('./components/TrackingModal'))
const InfoModal = lazy(() => import('./components/InfoModal'))
const AdminAuthModal = lazy(() => import('./components/AdminAuthModal'))
import type { InfoModalType } from './components/InfoModal'

// ─── Types ──────────────────────────────────────────────────────────────────
type Page = 'home' | 'pdp' | 'collection' | 'cart' | 'admin'

interface Product {
  id: number
  name: string
  price: number
  mrp: number
  rating: number
  reviews: number
  badge: string
  imgId: string
  images?: string[]
  colors: string[]
  colorVariants?: ColorVariant[]
  sizes?: string[]
  category: string
  subCategory?: string
  sub_category?: string
  description?: string
  stock?: number
}

interface CartItem {
  product: Product
  size: string
  color: string
  qty: number
}

// ─── Helpers ─────────────────────────────────────────────────────────────────
const isValidImg = (id: string | undefined | null): boolean => {
  if (!id || typeof id !== 'string') return false
  if (id.startsWith('data:') && id.length < 200) return false
  return true
}

const img = (id: string, _w = 600, _h = 800) => {
  if (!isValidImg(id)) return ''
  return id
}

// ─── Data State (Persistent & Synchronized Catalog) ──────────────────────────
const ALL_PRODUCTS: Product[] = LIVE_PRODUCTS

const REVIEWS: DBReview[] = [
  { name: 'Priya S.', text: 'Absolutely love the fit and comfort. These leggings are worth every rupee! Have ordered 3 pairs already.', rating: 5, product_name: 'Ultimate Leggings' },
  { name: 'Ananya M.', text: 'The quality is outstanding. I wear these to the gym and for everyday errands. Perfect versatility.', rating: 5, product_name: 'AirMelt Flare Pants' },
  { name: 'Rhea K.', text: 'Best sports bra I have ever owned. No bounce, great support, ultra soft. Highly recommend!', rating: 5, product_name: 'Power Up Sports Bra' },
  { name: 'Kavitha R.', text: 'The flare pants are so flattering! I got so many compliments at work. Love the fabric.', rating: 5, product_name: 'Ultimate Flare Pants' },
  { name: 'Sneha T.', text: 'Ordered 3 pairs of Ultimate Straight Pants. They wash so beautifully and stay in shape!', rating: 5, product_name: 'Ultimate Straight Pants' },
  { name: 'Meera V.', text: 'Arovia Fit is my go-to for workwear. The fabric feels premium and lasts forever. Worth every rupee.', rating: 5, product_name: 'Cloud Korean Pants' },
]

const SIZES = ['S', 'M', 'L', 'XL', 'XXL']
const CATEGORIES_TABS = ['Bestsellers', 'New', 'Travel', 'Bottoms', 'Innerwear', 'Swimwear', 'Tops']

// ─── Badge ────────────────────────────────────────────────────────────────────
function Badge({ text }: { text: string }) {
  if (!text) return null
  const cls: Record<string, string> = {
    NEW: 'bg-zinc-950/90 text-white border-zinc-700/60',
    RESTOCKED: 'bg-emerald-950/80 text-emerald-300 border-emerald-500/30',
    BESTSELLER: 'bg-amber-950/80 text-amber-300 border-amber-500/30',
    'NEW COLOURS': 'bg-indigo-950/80 text-indigo-300 border-indigo-500/30',
  }
  return (
    <span className={`absolute top-3 left-3 z-10 text-[9px] font-black tracking-[0.2em] uppercase px-3 py-1 rounded-full backdrop-blur-md shadow-md border ${cls[text] ?? 'bg-zinc-950/90 text-white border-white/20'}`}>
      {text}
    </span>
  )
}

// ─── Stars ────────────────────────────────────────────────────────────────────
function Stars({ rating, sm }: { rating: number; sm?: boolean }) {
  return (
    <span className={`text-amber-400 font-bold tracking-tighter ${sm ? 'text-xs' : 'text-sm'}`}>
      {'★'.repeat(Math.floor(rating))}{'☆'.repeat(5 - Math.floor(rating))}
    </span>
  )
}

// ─── Out of Stock Seal Lock Overlay ──────────────────────────────────────────
function OutOfStockSeal({ compact = false }: { compact?: boolean }) {
  return (
    <div className="absolute inset-0 z-10 bg-zinc-950/45 backdrop-blur-[1.5px] flex flex-col items-center justify-center p-3 select-none pointer-events-none">
      <div
        className={`flex flex-col items-center justify-center rounded-2xl border-2 border-white/80 bg-zinc-950/90 text-white shadow-2xl ${
          compact ? 'px-3.5 py-2.5 gap-1' : 'px-6 py-4 gap-2'
        }`}
      >
        <div
          className={`rounded-full border border-white/30 bg-white/10 flex items-center justify-center ${
            compact ? 'w-8 h-8' : 'w-11 h-11'
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            className={compact ? 'w-4 h-4 text-white' : 'w-5 h-5 text-white'}
          >
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <span
          className={`font-black uppercase tracking-[0.2em] text-white ${
            compact ? 'text-[10px]' : 'text-xs'
          }`}
        >
          OUT OF STOCK
        </span>
      </div>
    </div>
  )
}

// ─── ProductCard ──────────────────────────────────────────────────────────────
function ProductCard({
  p,
  onAdd,
  onBuyNow,
  onView,
  isWishlisted,
  onToggleWishlist
}: {
  p: Product
  onAdd: (p: Product) => void
  onBuyNow?: (p: Product) => void
  onView: (p: Product) => void
  isWishlisted?: boolean
  onToggleWishlist?: (id: number) => void
}) {
  const [localWishlist, setLocalWishlist] = useState(false)
  const wish = isWishlisted !== undefined ? isWishlisted : localWishlist
  const isOutOfStock = (p.stock ?? 100) <= 0

  return (
    <div className="group flex flex-col justify-between">
      <div>
        <div
          className={`relative aspect-[3/4] overflow-hidden rounded-2xl bg-zinc-100 cursor-pointer shadow-xs transition-all duration-500 border border-zinc-200/50 ${
            isOutOfStock ? 'opacity-90' : 'group-hover:shadow-xl'
          }`}
          onClick={() => onView(p)}
        >
          {(() => {
            const displayImg = isValidImg(p.imgId) ? p.imgId : (p.images?.find(isValidImg) || '')
            if (displayImg) {
              return (
                <img
                  src={img(displayImg)}
                  alt={p.name}
                  className={`w-full h-full object-cover transition-transform duration-700 ease-out ${
                    isOutOfStock ? 'grayscale opacity-75' : 'group-hover:scale-[1.06]'
                  }`}
                  onError={(e) => {
                    e.currentTarget.style.display = 'none'
                  }}
                />
              )
            }
            return (
              <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-zinc-900 to-black text-white p-4 text-center">
                <span className="text-xl font-black tracking-widest uppercase font-display">AROVIA</span>
                <span className="text-[10px] text-zinc-400 font-semibold uppercase tracking-wider mt-1">{p.name || p.category || 'ACTIVEWEAR'}</span>
              </div>
            )
          })()}
          {isOutOfStock ? <OutOfStockSeal compact /> : <Badge text={p.badge} />}
          <button
            onClick={e => {
              e.stopPropagation()
              if (onToggleWishlist) {
                onToggleWishlist(p.id)
              } else {
                setLocalWishlist(v => !v)
              }
            }}
            className="absolute top-3 right-3 w-9 h-9 rounded-full flex items-center justify-center bg-white/80 backdrop-blur-md transition-all hover:scale-110 hover:bg-white shadow-sm z-20 border border-white/60"
            aria-label="Wishlist"
          >
            <span className={`text-base leading-none transition-colors ${wish ? 'text-red-500' : 'text-zinc-400 hover:text-zinc-700'}`}>
              {wish ? '♥' : '♡'}
            </span>
          </button>
          {/* Floating Hover Action Drawer */}
          {isOutOfStock ? (
            <div className="absolute inset-x-3 bottom-3 z-20">
              <button
                type="button"
                disabled
                onClick={e => e.stopPropagation()}
                className="w-full bg-zinc-950/90 text-zinc-200 text-[10px] font-black tracking-[0.18em] py-2.5 rounded-xl border border-white/25 cursor-not-allowed flex items-center justify-center gap-1.5 shadow-lg"
              >
                <span>🔒</span>
                <span>OUT OF STOCK</span>
              </button>
            </div>
          ) : (
            <div className="absolute inset-x-3 bottom-3 translate-y-3 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 transition-all duration-300 flex gap-2 z-10">
              <button
                onClick={e => { e.stopPropagation(); onAdd(p) }}
                className="flex-1 bg-black/90 backdrop-blur-md text-white text-[10px] font-bold tracking-[0.15em] py-3 rounded-xl hover:bg-black transition-all shadow-lg active:scale-95"
              >
                + BAG
              </button>
              {onBuyNow && (
                <button
                  onClick={e => { e.stopPropagation(); onBuyNow(p) }}
                  className="flex-1 bg-gradient-to-r from-zinc-900 to-zinc-950 backdrop-blur-md text-white text-[10px] font-bold tracking-[0.15em] py-3 rounded-xl hover:from-black hover:to-black transition-all shadow-lg border border-white/20 active:scale-95"
                >
                  ⚡ BUY
                </button>
              )}
            </div>
          )}
        </div>

        <div className="mt-3.5 space-y-1.5 cursor-pointer px-1" onClick={() => onView(p)}>
          {/* Luxury Category / Subcategory Micro-Breadcrumb */}
          <div className="flex items-center gap-1.5 text-[10px] tracking-[0.18em] uppercase font-bold text-zinc-400">
            <span className="hover:text-zinc-700 transition-colors">{p.category}</span>
            {(p.subCategory || p.sub_category) && (
              <>
                <span className="text-zinc-300">/</span>
                <span className="text-zinc-700 font-extrabold">{p.subCategory || p.sub_category}</span>
              </>
            )}
          </div>

          <h3 className="text-sm font-bold leading-snug text-zinc-900 group-hover:text-black transition-colors capitalize font-display">
            {p.name}
          </h3>

          <div className="flex items-center gap-2">
            <Stars rating={p.rating} sm />
            <span className="text-[11px] font-semibold text-zinc-500">{p.rating} ({p.reviews.toLocaleString()})</span>
          </div>

          <div className="flex items-center gap-2 pt-0.5">
            <span className="font-extrabold text-base text-zinc-900">₹{p.price.toLocaleString()}</span>
            <span className="text-xs text-zinc-400 line-through font-medium">₹{p.mrp.toLocaleString()}</span>
            <span className="text-[10px] font-extrabold text-emerald-700 bg-emerald-50 border border-emerald-200/80 px-2 py-0.5 rounded-full">
              {Math.round((p.mrp - p.price) / p.mrp * 100)}% OFF
            </span>
          </div>

          {isOutOfStock ? (
            <p className="text-[10px] font-black text-red-600 uppercase tracking-wider flex items-center gap-1">
              <span>🔒</span>
              <span>Out of Stock — Restocking Soon</span>
            </p>
          ) : (
            <p className="text-[11px] text-zinc-500 font-medium">
              Best Price <span className="font-bold text-zinc-900">₹{Math.round(p.price * 0.92).toLocaleString()}</span> with <span className="font-semibold text-zinc-700 border-b border-dashed border-zinc-400">AROVIA150</span>
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Search Overlay ───────────────────────────────────────────────────────────
function SearchOverlay({ open, onClose, products, onView, onSearchSubmit }: {
  open: boolean
  onClose: () => void
  products: Product[]
  onView: (p: Product) => void
  onSearchSubmit: (q: string) => void
}) {
  const [q, setQ] = useState('')

  if (!open) return null

  const results = q.trim()
    ? products.filter(p =>
        p.name.toLowerCase().includes(q.toLowerCase()) ||
        p.category.toLowerCase().includes(q.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(q.toLowerCase()))
      )
    : []

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && q.trim()) {
      onSearchSubmit(q.trim())
      onClose()
    }
  }

  const popularSearches = ['Flare Pants', 'Leggings', 'Sports Bra', 'BareButter', 'Travel', 'Swimwear']

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex flex-col justify-start backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white p-6 shadow-xl max-w-3xl w-full mx-auto mt-16 rounded-b-xl max-h-[85vh] flex flex-col">
        <div className="flex items-center border-b border-gray-200 pb-4">
          <svg className="w-5 h-5 text-gray-400 mr-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
          </svg>
          <input
            type="text"
            placeholder="Search activewear, leggings, flared pants, tops..."
            value={q}
            onChange={e => setQ(e.target.value)}
            onKeyDown={handleKeyDown}
            autoFocus
            className="w-full text-base focus:outline-none placeholder-gray-400"
          />
          {q && (
            <button onClick={() => setQ('')} className="text-xs text-gray-400 hover:text-black mr-2">Clear</button>
          )}
          <button onClick={onClose} className="text-gray-400 hover:text-black ml-2 font-bold text-lg">✕</button>
        </div>

        {/* Quick Tag Suggestions */}
        {!q && (
          <div className="py-6">
            <p className="text-xs font-bold text-gray-400 tracking-wider mb-3">POPULAR SEARCHES</p>
            <div className="flex flex-wrap gap-2">
              {popularSearches.map(term => (
                <button
                  key={term}
                  onClick={() => setQ(term)}
                  className="text-xs bg-gray-100 hover:bg-black hover:text-white px-3 py-1.5 rounded-full transition-colors"
                >
                  {term}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Results */}
        {q && (
          <div className="overflow-y-auto flex-1 mt-4 space-y-3 divide-y divide-gray-100">
            {results.length === 0 ? (
              <div className="py-12 text-center text-gray-400 text-sm">
                No products found matching "{q}". Try searching for "Pants", "Bra", or "Leggings".
              </div>
            ) : (
              <>
                <div className="flex justify-between items-center pb-2">
                  <span className="text-xs text-gray-500 font-medium">Found {results.length} results</span>
                  <button
                    onClick={() => { onSearchSubmit(q); onClose() }}
                    className="text-xs font-bold text-blue-600 hover:underline"
                  >
                    View All in Collection →
                  </button>
                </div>
                {results.map(p => (
                  <div
                    key={p.id}
                    onClick={() => { onView(p); onClose() }}
                    className="flex items-center gap-4 pt-3 cursor-pointer hover:bg-gray-50 p-2 rounded-lg transition-colors"
                  >
                    <img src={img(p.imgId, 80, 100)} alt={p.name} className="w-12 h-16 object-cover rounded-xs" />
                    <div className="flex-1">
                      <p className="text-sm font-semibold">{p.name}</p>
                      <p className="text-xs text-gray-500">{p.category} • <span className="text-amber-500">★ {p.rating}</span> ({p.reviews})</p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold">₹{p.price.toLocaleString()}</p>
                      <span className="text-[10px] text-green-700 font-semibold">{Math.round((p.mrp - p.price) / p.mrp * 100)}% OFF</span>
                    </div>
                  </div>
                ))}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ─── Mega Menu ────────────────────────────────────────────────────────────────
function MegaMenu({
  open,
  categories,
  products,
  onCategorySelect
}: {
  open: boolean
  categories?: DBCategory[]
  products?: Product[]
  onCategorySelect: (cat: string) => void
}) {
  if (!open) return null

  const featuredLook1 = products?.[0]
  const featuredLook2 = products?.find(p => p.category?.includes('JUMP') || p.category?.includes('FOREST')) || products?.[1]

  return (
    <div className="absolute top-full left-0 right-0 bg-white/95 backdrop-blur-2xl border-b border-zinc-200/70 shadow-2xl z-40 py-10 animate-in fade-in slide-in-from-top-3 duration-300">
      <div className="max-w-screen-xl mx-auto px-6 grid grid-cols-12 gap-8">
        {/* Categories & Subcategories Grid (6 cols) */}
        <div className="col-span-12 lg:col-span-6">
          <div className="flex items-center justify-between mb-5 border-b border-zinc-100 pb-2">
            <p className="text-[10px] font-black tracking-[0.25em] text-zinc-400 uppercase">EXPLORE REAL CATEGORIES</p>
            <span className="text-[10px] text-zinc-400 font-semibold">{categories?.length || 8} Active Collections</span>
          </div>
          <div className="grid grid-cols-2 gap-x-6 gap-y-5">
            {(categories && categories.length > 0 ? categories : []).map(cat => (
              <div key={cat.name} className="space-y-1">
                <button
                  onClick={() => onCategorySelect(cat.name)}
                  className="font-extrabold text-[13px] text-zinc-900 hover:text-black flex items-center justify-between w-full group text-left transition-colors"
                >
                  <span className="font-display tracking-tight">{cat.name}</span>
                  <span className="text-xs text-zinc-300 group-hover:text-black group-hover:translate-x-1 transition-all">→</span>
                </button>
                {cat.subCategories && cat.subCategories.length > 0 && (
                  <ul className="pl-2 space-y-1 border-l border-zinc-200/60 mt-1">
                    {cat.subCategories.map(sub => (
                      <li key={sub}>
                        <button
                          onClick={() => onCategorySelect(sub)}
                          className="text-[11px] font-medium text-zinc-500 hover:text-black transition-colors text-left flex items-center gap-1.5 py-0.5"
                        >
                          <span className="text-zinc-300 text-[10px]">↳</span>
                          <span>{sub}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Curated Edits (3 cols) */}
        <div className="col-span-6 lg:col-span-3 border-l border-zinc-100 pl-6">
          <p className="text-[10px] font-black tracking-[0.25em] text-zinc-400 mb-5 border-b border-zinc-100 pb-2 uppercase">CURATED EDITS</p>
          <ul className="space-y-3">
            {[
              { label: 'Bestsellers', tag: 'Top Rated' },
              { label: 'New Arrivals', tag: 'Just In' },
              { label: 'GYM TSHIRTS WITH SHORTS', tag: 'Trending' },
              { label: 'JACKETS', tag: 'Outerwear' },
              { label: 'GREEN FOREST COLLECTION', tag: 'Iconic' },
              { label: 'SNOWHITE COLLECTION', tag: 'Signature' },
              { label: 'JUMP SUITS', tag: 'Limited' }
            ].map(item => (
              <li
                key={item.label}
                onClick={() => onCategorySelect(item.label === 'New Arrivals' ? 'New' : item.label)}
                className="group flex items-center justify-between cursor-pointer py-1 text-xs font-bold text-zinc-800 hover:text-black transition-colors"
              >
                <span className="group-hover:translate-x-1 transition-transform font-display">{item.label}</span>
                <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-100 group-hover:bg-black group-hover:text-white transition-colors">
                  {item.tag}
                </span>
              </li>
            ))}
          </ul>
        </div>

        {/* Featured Look Card (3 cols) */}
        <div className="col-span-6 lg:col-span-3">
          <p className="text-[10px] font-black tracking-[0.25em] text-zinc-400 mb-5 border-b border-zinc-100 pb-2 uppercase">FEATURED LOOKBOOK</p>
          {featuredLook1 && (
            <div
              className="relative aspect-[3/4] rounded-2xl overflow-hidden group cursor-pointer shadow-md hover:shadow-xl transition-all duration-500 border border-zinc-200/80"
              onClick={() => onCategorySelect(featuredLook1.category)}
            >
              <img
                src={img(featuredLook1.imgId)}
                alt={featuredLook1.name}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-700"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/20 to-transparent flex flex-col justify-end p-4 text-white">
                <span className="text-[9px] font-black tracking-[0.25em] text-amber-300 uppercase">SIGNATURE SET</span>
                <h4 className="text-sm font-black capitalize font-display leading-snug mt-0.5">{featuredLook1.name}</h4>
                <p className="text-[11px] text-zinc-300 font-medium line-clamp-1 mt-0.5">{featuredLook1.category}</p>
                <span className="mt-2 inline-flex items-center text-[10px] font-extrabold tracking-widest uppercase text-white group-hover:underline">
                  EXPLORE SETS →
                </span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Wishlist Drawer ──────────────────────────────────────────────────────────

// ─── Wishlist Drawer ──────────────────────────────────────────────────────────
function WishlistDrawer({
  open,
  onClose,
  wishlistProducts,
  onRemoveWishlist,
  onAddToCart,
  onViewProduct
}: {
  open: boolean
  onClose: () => void
  wishlistProducts: Product[]
  onRemoveWishlist: (id: number) => void
  onAddToCart: (p: Product, size: string) => void
  onViewProduct: (p: Product) => void
}) {
  const [selectedSizes, setSelectedSizes] = useState<Record<number, string>>({})

  if (!open) return null

  const handleSizeChange = (pId: number, size: string) => {
    setSelectedSizes(prev => ({ ...prev, [pId]: size }))
  }

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="p-6 border-b border-gray-100 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-red-500 text-lg">♥</span>
              <h2 className="text-base font-bold tracking-wider">MY WISHLIST ({wishlistProducts.length})</h2>
            </div>
            <button onClick={onClose} className="text-gray-400 hover:text-black text-xl font-bold">✕</button>
          </div>

          {/* Body */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {wishlistProducts.length === 0 ? (
              <div className="text-center py-16 space-y-4">
                <div className="w-16 h-16 rounded-full bg-gray-100 text-gray-400 flex items-center justify-center mx-auto text-2xl">
                  ♥
                </div>
                <h3 className="font-bold text-gray-900">Your wishlist is empty</h3>
                <p className="text-xs text-gray-500 max-w-xs mx-auto">
                  Save your favourite items here so you can easily review and buy them later.
                </p>
                <button
                  onClick={onClose}
                  className="bg-black text-white text-xs font-bold px-6 py-3 tracking-wider hover:bg-gray-800 transition-colors"
                >
                  START SHOPPING
                </button>
              </div>
            ) : (
              wishlistProducts.map(p => {
                const chosenSize = selectedSizes[p.id] || 'M'
                return (
                  <div key={p.id} className="flex gap-4 border-b border-gray-100 pb-5">
                    <img
                      src={img(p.imgId, 120, 160)}
                      alt={p.name}
                      onClick={() => { onViewProduct(p); onClose() }}
                      className="w-20 h-26 object-cover bg-gray-100 cursor-pointer rounded-xs"
                    />
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start">
                          <h4
                            onClick={() => { onViewProduct(p); onClose() }}
                            className="text-xs font-bold cursor-pointer hover:text-gray-600 line-clamp-1"
                          >
                            {p.name}
                          </h4>
                          <button
                            onClick={() => onRemoveWishlist(p.id)}
                            className="text-gray-400 hover:text-red-500 text-xs ml-2"
                            title="Remove"
                          >
                            ✕
                          </button>
                        </div>
                        <p className="text-[11px] text-gray-400 mt-0.5">{p.category}</p>
                        <div className="flex items-baseline gap-2 mt-1">
                          <span className="font-bold text-xs">₹{p.price.toLocaleString()}</span>
                          <span className="text-[10px] text-gray-400 line-through">₹{p.mrp.toLocaleString()}</span>
                        </div>
                      </div>

                      {/* Size Selector & Action */}
                      <div className="mt-3 space-y-2">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-gray-400 font-medium">Size:</span>
                          <div className="flex gap-1">
                            {getProductSizes(p).slice(0, 5).map(sz => (
                              <button
                                key={sz}
                                onClick={() => handleSizeChange(p.id, sz)}
                                className={`text-[10px] px-1.5 py-0.5 border ${
                                  chosenSize === sz ? 'border-black bg-black text-white font-bold' : 'border-gray-200 text-gray-600'
                                }`}
                              >
                                {sz}
                              </button>
                            ))}
                          </div>
                        </div>
                        {(p.stock ?? 100) <= 0 ? (
                          <div className="w-full bg-zinc-200 text-zinc-500 text-[10px] font-bold tracking-wider py-2 text-center cursor-not-allowed">
                            🔒 OUT OF STOCK
                          </div>
                        ) : (
                          <button
                            onClick={() => {
                              onAddToCart(p, chosenSize)
                              onRemoveWishlist(p.id)
                            }}
                            className="w-full bg-black text-white text-[10px] font-bold tracking-wider py-2 hover:bg-gray-800 transition-colors"
                          >
                            MOVE TO BAG
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer */}
          {wishlistProducts.length > 0 && (
            <div className="p-6 border-t border-gray-100 bg-gray-50">
              <button
                onClick={() => {
                  wishlistProducts.forEach(p => {
                    if ((p.stock ?? 100) <= 0) return
                    const pSizes = getProductSizes(p)
                    const sz = selectedSizes[p.id] || (pSizes.includes('M') ? 'M' : (pSizes[0] || 'M'))
                    onAddToCart(p, sz)
                    onRemoveWishlist(p.id)
                  })
                }}
                className="w-full bg-black text-white text-xs font-bold py-3.5 tracking-wider hover:bg-gray-800 transition-colors"
              >
                MOVE ALL TO BAG
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Navigation ───────────────────────────────────────────────────────────────
function Navigation({
  cartCount,
  wishlistCount,
  onCartOpen,
  onWishlistOpen,
  onSearchOpen,
  onPageChange,
  onCategorySelect,
  categories,
  products,
  isConnected,
  isConfigured,
  lastRealtimeEvent,
  onTrackOpen
}: {
  cartCount: number
  wishlistCount: number
  onCartOpen: () => void
  onWishlistOpen: () => void
  onSearchOpen: () => void
  onPageChange: (p: Page) => void
  onCategorySelect: (cat: string) => void
  categories?: DBCategory[]
  products?: Product[]
  isConnected?: boolean
  isConfigured?: boolean
  lastRealtimeEvent?: string
  onTrackOpen?: () => void
}) {
  const [megaOpen, setMegaOpen] = useState(false)
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(false)

  const navCategories = categories && categories.length > 0
    ? categories.map(c => c.name)
    : ['Bottoms', 'Tops', 'Innerwear', 'Swimwear', 'Travel']

  useEffect(() => {
    const handler = () => setScrolled(window.scrollY > 40)
    window.addEventListener('scroll', handler)
    return () => window.removeEventListener('scroll', handler)
  }, [])

  return (
    <div className={`fixed top-0 left-0 right-0 z-30 transition-all duration-300 print:hidden ${scrolled ? 'shadow-md backdrop-blur-xl bg-white/95' : 'bg-white'}`}>
      {/* Main Nav Bar */}
      <div className="bg-white/90 backdrop-blur-xl border-b border-zinc-200/50 relative" onMouseLeave={() => setMegaOpen(false)}>
        <div className="max-w-screen-xl mx-auto px-4 md:px-6">
          <div className="flex items-center h-16">
            {/* Left Desktop Nav */}
            <nav className="hidden lg:flex items-center gap-7 flex-1">
              <button
                onMouseEnter={() => setMegaOpen(true)}
                onClick={() => setMegaOpen(v => !v)}
                className="text-xs font-extrabold tracking-[0.14em] uppercase text-zinc-800 hover:text-black flex items-center gap-1.5 py-1 transition-colors group"
              >
                <span>Categories</span>
                <span className={`text-[9px] transition-transform duration-200 ${megaOpen ? 'rotate-180' : ''}`}>▾</span>
              </button>
              <button onClick={() => onCategorySelect('ALL')} className="text-xs font-bold tracking-[0.14em] uppercase text-zinc-700 hover:text-black py-1 transition-colors">Shop All</button>
              <button onClick={() => onCategorySelect('Bestsellers')} className="text-xs font-bold tracking-[0.14em] uppercase text-zinc-700 hover:text-black py-1 transition-colors">Bestsellers</button>
              <button onClick={() => onCategorySelect('New')} className="text-xs font-bold tracking-[0.14em] uppercase text-zinc-700 hover:text-black py-1 transition-colors">New</button>
              <button onClick={() => onCategorySelect('JACKETS')} className="text-xs font-bold tracking-[0.14em] uppercase text-zinc-700 hover:text-black py-1 transition-colors">Jackets</button>
            </nav>

            {/* Mobile menu trigger */}
            <button className="lg:hidden p-2 text-zinc-700 hover:text-black transition-colors mr-2 rounded-full hover:bg-zinc-100" onClick={() => setMobileOpen(v => !v)}>
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.8} d={mobileOpen ? 'M6 18L18 6M6 6l12 12' : 'M4 6h16M4 12h16M4 18h16'} />
              </svg>
            </button>

            {/* Center Brand Logo */}
            <div className="flex-1 lg:flex-none flex justify-center lg:justify-center lg:absolute lg:left-1/2 lg:-translate-x-1/2">
              <button onClick={() => onPageChange('home')} className="flex items-center gap-2 group py-1" aria-label="Arovia Fit Home">
                <img
                  src="/arovia-logo.png"
                  alt="Arovia Fit"
                  className="h-10 md:h-12 w-auto object-contain transition-transform duration-300 group-hover:scale-105"
                />
              </button>
            </div>

            {/* Right Icons */}
            <div className="flex items-center gap-0.5 sm:gap-2 ml-auto">
              <button
                onClick={onTrackOpen}
                className="hidden md:flex items-center gap-1.5 text-xs font-bold text-zinc-800 hover:text-white hover:bg-black px-4 py-1.5 rounded-full border border-zinc-200/80 bg-zinc-50/80 transition-all shadow-2xs active:scale-95"
                title="Track your shipment in realtime with BlitzShipz"
              >
                <span className="text-emerald-500">⚡</span>
                <span>Track Order</span>
              </button>
              <button onClick={onSearchOpen} className="p-2 sm:p-2.5 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-all" aria-label="Search">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
                </svg>
              </button>
              <button onClick={() => onPageChange('admin')} className="hidden sm:block p-2.5 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-all" aria-label="Admin Portal" title="Admin & Backend Control">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                </svg>
              </button>
              <button onClick={onWishlistOpen} className="p-2 sm:p-2.5 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-all relative" aria-label="Wishlist">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                </svg>
                {wishlistCount > 0 && (
                  <span className="absolute top-0.5 right-0.5 w-4 h-4 bg-red-500 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                    {wishlistCount}
                  </span>
                )}
              </button>
              <button onClick={onCartOpen} className="p-2 sm:p-2.5 text-zinc-700 hover:text-black hover:bg-zinc-100 rounded-full transition-all relative" aria-label="Shopping Bag">
                <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4zM3 6h18M16 10a4 4 0 0 1-8 0" />
                </svg>
                {cartCount > 0 && (
                  <span className="absolute 1.5 -top-0.5 -right-0.5 w-4 h-4 bg-zinc-950 text-white text-[9px] font-black rounded-full flex items-center justify-center shadow-xs">
                    {cartCount}
                  </span>
                )}
              </button>
            </div>
          </div>
        </div>

        <MegaMenu open={megaOpen} categories={categories} products={products} onCategorySelect={(c) => { onCategorySelect(c); setMegaOpen(false) }} />
      </div>

      {/* Mobile Drawer Nav */}
      {mobileOpen && (
        <div className="lg:hidden bg-white/98 backdrop-blur-xl border-b border-zinc-200 px-5 py-5 space-y-4 shadow-xl animate-in slide-in-from-top-2 duration-150">
          <p className="text-[10px] font-black text-zinc-400 tracking-[0.2em] uppercase">SHOP BY CATEGORY</p>
          <div className="grid grid-cols-2 gap-2">
            {navCategories.map(c => (
              <button
                key={c}
                onClick={() => { onCategorySelect(c); setMobileOpen(false) }}
                className="text-left text-xs font-bold px-3.5 py-2.5 rounded-xl bg-zinc-50 hover:bg-zinc-100 border border-zinc-200/80 text-zinc-800 truncate"
              >
                {c}
              </button>
            ))}
          </div>
          <div className="pt-3 border-t border-zinc-100 flex flex-col gap-2.5">
            {onTrackOpen && (
              <button
                onClick={() => { onTrackOpen(); setMobileOpen(false) }}
                className="w-full text-center bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold py-2.5 rounded-xl flex items-center justify-center gap-1.5"
              >
                <span>⚡</span> Live Track Order (BlitzShipz)
              </button>
            )}
            <div className="flex gap-2.5">
              <button
                onClick={() => { onWishlistOpen(); setMobileOpen(false) }}
                className="flex-1 text-center bg-zinc-100 text-zinc-900 text-xs font-bold py-2.5 rounded-xl"
              >
                ♥ Wishlist ({wishlistCount})
              </button>
              <button
                onClick={() => { onPageChange('admin'); setMobileOpen(false) }}
                className="flex-1 text-center bg-zinc-950 text-white text-xs font-bold py-2.5 rounded-xl"
              >
                ⚙ Admin Panel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Cart Drawer ──────────────────────────────────────────────────────────────
function CartDrawer({ open, onClose, cart, onRemove, onQtyChange, onCheckout }: {
  open: boolean
  onClose: () => void
  cart: CartItem[]
  onRemove: (id: number, size: string) => void
  onQtyChange: (id: number, size: string, qty: number) => void
  onCheckout: () => void
}) {
  if (!open) return null

  const subtotal = cart.reduce((s, i) => s + i.product.price * i.qty, 0)
  const hasOutOfStockItem = cart.some(i => (i.product.stock ?? 100) <= 0)

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div className="absolute inset-0 bg-black/50 backdrop-blur-xs transition-opacity" onClick={onClose} />
      <div className="fixed inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          {/* Header */}
          <div className="p-6 border-b border-gray-100 flex items-center justify-between">
            <h2 className="text-base font-bold tracking-wider">SHOPPING BAG ({cart.reduce((a, b) => a + b.qty, 0)})</h2>
            <button onClick={onClose} className="text-gray-400 hover:text-black text-xl font-bold cursor-pointer">✕</button>
          </div>

          {/* Free Shipping & Gift Progress */}
          <div className="bg-gray-50 px-6 py-3.5 border-b border-gray-100">
            <div className="flex justify-between items-center text-xs mb-1.5 font-bold">
              <span>
                {subtotal >= 1999 ? (
                  <span className="text-emerald-700 font-black">🎉 UNLOCKED: Free Shipping + Free Luxury Gift!</span>
                ) : subtotal >= 999 ? (
                  <span className="text-emerald-700">✓ Free Delivery Unlocked! Add ₹{(1999 - subtotal).toLocaleString()} for Free Gift</span>
                ) : (
                  <span>Add <strong className="text-black">₹{(999 - subtotal).toLocaleString()}</strong> for <strong>FREE Express Shipping</strong></span>
                )}
              </span>
              <span className="text-[10px] text-gray-400 font-mono">{Math.round(Math.min(100, (subtotal / 1999) * 100))}%</span>
            </div>
            <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden relative">
              <div
                className="bg-gradient-to-r from-gray-900 via-black to-emerald-600 h-full transition-all duration-500 rounded-full"
                style={{ width: `${Math.min(100, (subtotal / 1999) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[9px] font-bold text-gray-400 mt-1 uppercase tracking-wider">
              <span>₹0</span>
              <span className={subtotal >= 999 ? 'text-emerald-700 font-black' : ''}>₹999 Free Ship</span>
              <span className={subtotal >= 1999 ? 'text-emerald-700 font-black' : ''}>₹1,999 Free Gift</span>
            </div>
          </div>

          {/* Items */}
          <div className="flex-1 overflow-y-auto p-6 space-y-6">
            {cart.length === 0 ? (
              <div className="text-center py-20 text-gray-400 text-sm">
                Your bag is currently empty.
              </div>
            ) : (
              cart.map((item, idx) => {
                const maxStock = item.product.stock ?? 100
                const itemOos = maxStock <= 0
                return (
                  <div key={`${item.product.id}-${item.size}-${idx}`} className="flex gap-4 border-b border-gray-100 pb-5">
                    <img src={img(item.product.imgId, 100, 140)} alt={item.product.name} className={`w-16 h-22 object-cover bg-gray-100 rounded-xs ${itemOos ? 'grayscale opacity-60' : ''}`} />
                    <div className="flex-1 flex flex-col justify-between">
                      <div>
                        <div className="flex justify-between items-start">
                          <h4 className="text-xs font-bold leading-tight">{item.product.name}</h4>
                          <button onClick={() => onRemove(item.product.id, item.size)} className="text-gray-400 hover:text-black text-xs ml-2 cursor-pointer">✕</button>
                        </div>
                        <p className="text-[11px] text-gray-500 mt-0.5">Size: {item.size} • Color: <span className="inline-block w-2.5 h-2.5 rounded-full border border-gray-300 align-middle ml-1" style={{ backgroundColor: item.color }} /></p>
                        <p className="font-bold text-xs mt-1">₹{item.product.price.toLocaleString()}</p>
                        {itemOos && (
                          <p className="text-[10px] text-red-600 font-bold mt-1">🔒 Out of Stock — Remove to continue</p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 mt-2">
                        <div className="flex items-center border border-gray-200">
                          <button onClick={() => onQtyChange(item.product.id, item.size, item.qty - 1)} className="px-2 py-0.5 text-xs hover:bg-gray-100 cursor-pointer">-</button>
                          <span className="px-2 text-xs font-medium">{item.qty}</span>
                          <button
                            disabled={itemOos || item.qty >= maxStock}
                            onClick={() => onQtyChange(item.product.id, item.size, Math.min(maxStock, item.qty + 1))}
                            className="px-2 py-0.5 text-xs hover:bg-gray-100 disabled:opacity-40 cursor-pointer"
                          >
                            +
                          </button>
                        </div>
                        {!itemOos && maxStock <= 10 && (
                          <span className="text-[10px] text-amber-700 font-medium">Only {maxStock} left</span>
                        )}
                      </div>
                    </div>
                  </div>
                )
              })
            )}
          </div>

          {/* Footer */}
          {cart.length > 0 && (
            <div className="p-6 border-t border-gray-100 space-y-4">
              <div className="flex justify-between text-sm font-bold">
                <span>Subtotal</span>
                <span>₹{subtotal.toLocaleString()}</span>
              </div>
              {hasOutOfStockItem && (
                <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded p-2 font-semibold">
                  🔒 Please remove Out of Stock item(s) before proceeding to checkout.
                </p>
              )}
              <p className="text-[10px] text-gray-400">Shipping, taxes, and discounts calculated at checkout.</p>
              <button
                disabled={hasOutOfStockItem}
                onClick={() => { onClose(); onCheckout() }}
                className="w-full bg-black text-white text-xs font-bold tracking-[0.15em] py-4 hover:bg-gray-800 transition-colors disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed cursor-pointer"
              >
                {hasOutOfStockItem ? 'REMOVE OUT OF STOCK ITEMS' : 'PROCEED TO CHECKOUT'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Razorpay Payment Modal ──────────────────────────────────────────────────
function RazorpayModal({
  open,
  onClose,
  amount,
  orderId,
  customerName,
  customerEmail,
  customerPhone,
  onPaymentSuccess
}: {
  open: boolean
  onClose: () => void
  amount: number
  orderId: string
  customerName: string
  customerEmail: string
  customerPhone?: string
  onPaymentSuccess: (method: string) => void
}) {
  const [method, setMethod] = useState<'upi' | 'card' | 'netbanking' | 'cod'>('upi')
  const [vpa, setVpa] = useState('customer@upi')
  const [cardNumber, setCardNumber] = useState('4532 8910 2341 9901')
  const [cardExpiry, setCardExpiry] = useState('08/29')
  const [cardCvv, setCardCvv] = useState('892')
  const [selectedBank, setSelectedBank] = useState('HDFC')
  const [step, setStep] = useState<'select' | 'processing' | 'success'>('select')

  useEffect(() => {
    if (open) {
      setStep('select')
    }
  }, [open])

  if (!open) return null

  const handlePay = () => {
    setStep('processing')
    setTimeout(() => {
      setStep('success')
      setTimeout(() => {
        onPaymentSuccess(method)
      }, 900)
    }, 1100)
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-2xl max-w-md w-full overflow-hidden border border-gray-100 animate-in zoom-in-95 duration-200">
        {/* Razorpay Brand Header */}
        <div className="bg-[#0c2340] text-white px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-full bg-blue-500 flex items-center justify-center font-bold text-sm">₹</div>
            <div>
              <p className="text-xs font-bold tracking-wider uppercase text-blue-200">Arovia Fit Checkout</p>
              <p className="text-sm font-semibold">Order #{orderId.substring(0, 8)}</p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-[10px] text-blue-200">AMOUNT TO PAY</p>
            <p className="text-lg font-black text-emerald-400">₹{amount.toLocaleString()}</p>
          </div>
        </div>

        {step === 'select' && (
          <div className="p-6 space-y-5">
            <div className="flex border-b border-gray-100 pb-3 text-xs gap-4 font-semibold">
              <button
                onClick={() => setMethod('upi')}
                className={`pb-1 transition-colors ${method === 'upi' ? 'border-b-2 border-blue-600 text-blue-600 font-bold' : 'text-gray-500'}`}
              >
                UPI / QR
              </button>
              <button
                onClick={() => setMethod('card')}
                className={`pb-1 transition-colors ${method === 'card' ? 'border-b-2 border-blue-600 text-blue-600 font-bold' : 'text-gray-500'}`}
              >
                Cards
              </button>
              <button
                onClick={() => setMethod('netbanking')}
                className={`pb-1 transition-colors ${method === 'netbanking' ? 'border-b-2 border-blue-600 text-blue-600 font-bold' : 'text-gray-500'}`}
              >
                Netbanking
              </button>
              <button
                onClick={() => setMethod('cod')}
                className={`pb-1 transition-colors ${method === 'cod' ? 'border-b-2 border-blue-600 text-blue-600 font-bold' : 'text-gray-500'}`}
              >
                Cash on Delivery
              </button>
            </div>

            {method === 'upi' && (
              <div className="space-y-4">
                <div className="border border-gray-200 rounded-lg p-3 bg-gray-50 text-center">
                  <div className="w-32 h-32 bg-white border border-gray-200 mx-auto flex items-center justify-center p-2 rounded-md shadow-xs">
                    <div className="w-full h-full bg-repeating-conic from-gray-900 to-gray-900 via-transparent flex flex-col items-center justify-center text-center">
                      <span className="text-2xl">📱</span>
                      <span className="text-[9px] font-bold text-gray-600 mt-1">Scan with Any UPI App</span>
                    </div>
                  </div>
                  <p className="text-[11px] text-gray-500 mt-2">GPay • PhonePe • Paytm • BHIM</p>
                </div>
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Or Enter UPI ID / VPA</label>
                  <input
                    type="text"
                    value={vpa}
                    onChange={e => setVpa(e.target.value)}
                    className="w-full text-xs border border-gray-300 rounded px-3 py-2 focus:outline-none focus:border-blue-600"
                    placeholder="name@okaxis"
                  />
                </div>
              </div>
            )}

            {method === 'card' && (
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-medium text-gray-600 block mb-1">Card Number</label>
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={e => setCardNumber(e.target.value)}
                    className="w-full text-xs border border-gray-300 rounded px-3 py-2 focus:outline-none focus:border-blue-600 font-mono"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-medium text-gray-600 block mb-1">Expiry (MM/YY)</label>
                    <input
                      type="text"
                      value={cardExpiry}
                      onChange={e => setCardExpiry(e.target.value)}
                      className="w-full text-xs border border-gray-300 rounded px-3 py-2 font-mono"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-gray-600 block mb-1">CVV</label>
                    <input
                      type="password"
                      maxLength={4}
                      value={cardCvv}
                      onChange={e => setCardCvv(e.target.value)}
                      className="w-full text-xs border border-gray-300 rounded px-3 py-2 font-mono"
                    />
                  </div>
                </div>
              </div>
            )}

            {method === 'netbanking' && (
              <div className="space-y-3">
                <label className="text-xs font-medium text-gray-600 block">Select Your Bank</label>
                <div className="grid grid-cols-2 gap-2">
                  {['HDFC', 'ICICI', 'SBI', 'Axis Bank', 'Kotak', 'Others'].map(bank => (
                    <button
                      key={bank}
                      onClick={() => setSelectedBank(bank)}
                      className={`text-xs p-2.5 rounded border text-left font-medium transition-colors ${
                        selectedBank === bank ? 'border-blue-600 bg-blue-50 text-blue-700 font-bold' : 'border-gray-200 hover:border-gray-300'
                      }`}
                    >
                      {bank}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {method === 'cod' && (
              <div className="p-4 bg-amber-50 rounded-lg border border-amber-200 text-xs text-amber-800 space-y-1">
                <p className="font-bold">Cash on Delivery (COD)</p>
                <p>Pay cash when the order is delivered to your doorstep. ₹0 additional fee.</p>
              </div>
            )}

            <div className="pt-2">
              <button
                onClick={handlePay}
                className="w-full bg-[#0c2340] hover:bg-[#07192e] text-white text-xs font-bold tracking-wider py-3.5 rounded transition-colors shadow-md flex items-center justify-center gap-2"
              >
                <span>PAY ₹{amount.toLocaleString()}</span>
                <span>🔒</span>
              </button>
              <button
                onClick={onClose}
                className="w-full text-center text-xs text-gray-400 hover:text-black mt-3"
              >
                Cancel and return to store
              </button>
            </div>
          </div>
        )}

        {step === 'processing' && (
          <div className="p-10 text-center space-y-4">
            <div className="w-12 h-12 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
            <h4 className="font-bold text-sm">Processing Payment...</h4>
            <p className="text-xs text-gray-400">Communicating with Razorpay gateway & Supabase DB.</p>
          </div>
        )}

        {step === 'success' && (
          <div className="p-10 text-center space-y-4">
            <div className="w-14 h-14 bg-green-100 text-green-600 rounded-full flex items-center justify-center text-2xl mx-auto">
              ✓
            </div>
            <h4 className="font-bold text-base text-green-700">Payment Successful!</h4>
            <p className="text-xs text-gray-500">Redirecting to your order confirmation...</p>
          </div>
        )}

        <div className="bg-gray-50 px-6 py-2 border-t border-gray-100 flex items-center justify-between text-[10px] text-gray-400">
          <span>Secured by Razorpay • 256-bit SSL</span>
          <span>Arovia Fit Direct Checkout</span>
        </div>
      </div>
    </div>
  )
}

// ─── Order Invoice Receipt ────────────────────────────────────────────────────
function OrderInvoiceReceipt({
  order,
  onContinueShopping,
  onTrackOrder
}: {
  order: DBOrder
  onContinueShopping: () => void
  onTrackOrder?: (order: DBOrder) => void
}) {
  return (
    <div className="max-w-2xl mx-auto my-12 p-8 bg-white border border-gray-200 shadow-sm rounded-lg print:my-0 print:border-0 print:shadow-none">
      <div className="flex justify-between items-start border-b border-gray-100 pb-6">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <img src="/arovia-logo.png" alt="Arovia Fit" className="h-9 w-auto object-contain" />
          </div>
          <p className="text-[11px] text-gray-400">Direct-To-Consumer Activewear India</p>
        </div>
        <div className="text-right">
          <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded uppercase">
            {order.payment_status || 'PAID'}
          </span>
          <p className="text-xs font-bold mt-1">Order #{getOrderDisplayNumber(order)}</p>
          <p className="text-[10px] text-gray-400">{new Date(order.created_at || Date.now()).toLocaleDateString()}</p>
        </div>
      </div>

      <div className="py-6 border-b border-gray-100 grid grid-cols-2 gap-4 text-xs">
        <div>
          <p className="font-bold text-gray-400 text-[10px] tracking-wider uppercase mb-1">SHIPPING ADDRESS</p>
          <p className="font-semibold text-gray-900">{order.customer_name}</p>
          <p className="text-gray-600">{order.shipping_address}</p>
          {order.city && <p className="text-gray-600">{order.city}, {order.state} - {order.postal_code}</p>}
          {order.customer_phone && <p className="text-gray-500 mt-1">Phone: {order.customer_phone}</p>}
        </div>
        <div>
          <p className="font-bold text-gray-400 text-[10px] tracking-wider uppercase mb-1">ORDER & TRACKING</p>
          <p className="font-semibold text-gray-900">Status: <span className="text-blue-600">{order.status || 'Processing'}</span></p>
          <p className="text-gray-500">Payment ID: <span className="font-mono text-[10px]">{order.payment_id || 'pay_live'}</span></p>
          <p className="text-gray-500">
            Tracking #: <span className="font-mono font-bold text-zinc-900 text-[10px]">{order.tracking_number || 'BLZ-ARV9821'}</span>
          </p>
          <p className="text-[10px] font-semibold text-emerald-600 mt-0.5">⚡ BlitzShipz Realtime Logistics</p>
        </div>
      </div>

      {/* Live Stepper */}
      <div className="py-6 border-b border-gray-100">
        <p className="text-[10px] font-bold text-gray-400 tracking-wider uppercase mb-3">DELIVERY TIMELINE</p>
        <div className="grid grid-cols-4 gap-2 text-center text-[10px]">
          <div className="space-y-1">
            <div className="w-5 h-5 rounded-full bg-black text-white mx-auto flex items-center justify-center font-bold">✓</div>
            <p className="font-bold text-gray-900">Confirmed</p>
          </div>
          <div className="space-y-1">
            <div className={`w-5 h-5 rounded-full mx-auto flex items-center justify-center font-bold ${
              order.status === 'Shipped' || order.status === 'In Transit' || order.status === 'Delivered'
                ? 'bg-black text-white' : 'bg-gray-200 text-gray-500'
            }`}>
              {order.status === 'Shipped' || order.status === 'In Transit' || order.status === 'Delivered' ? '✓' : '2'}
            </div>
            <p className="font-medium text-gray-600">Shipped</p>
          </div>
          <div className="space-y-1">
            <div className={`w-5 h-5 rounded-full mx-auto flex items-center justify-center font-bold ${
              order.status === 'In Transit' || order.status === 'Delivered'
                ? 'bg-black text-white' : 'bg-gray-200 text-gray-500'
            }`}>
              {order.status === 'In Transit' || order.status === 'Delivered' ? '✓' : '3'}
            </div>
            <p className="font-medium text-gray-600">In Transit</p>
          </div>
          <div className="space-y-1">
            <div className={`w-5 h-5 rounded-full mx-auto flex items-center justify-center font-bold ${
              order.status === 'Delivered' ? 'bg-emerald-600 text-white' : 'bg-gray-200 text-gray-500'
            }`}>
              {order.status === 'Delivered' ? '✓' : '4'}
            </div>
            <p className="font-medium text-gray-600">Delivered</p>
          </div>
        </div>
      </div>

      <div className="py-6 border-b border-gray-100 space-y-3">
        <p className="font-bold text-gray-400 text-[10px] tracking-wider uppercase">ORDERED ITEMS</p>
        {(order.items || []).map((item: any, i: number) => {
          const prod = item.product || item
          return (
            <div key={i} className="flex justify-between items-center text-xs">
              <div className="flex items-center gap-3">
                <span className="font-medium">{prod.name || 'Product'}</span>
                <span className="text-gray-400">({item.size || 'M'}) × {item.qty || 1}</span>
              </div>
              <span className="font-bold">₹{((prod.price || 0) * (item.qty || 1)).toLocaleString()}</span>
            </div>
          )
        })}
      </div>

      <div className="pt-6 space-y-1.5 text-xs">
        <div className="flex justify-between text-gray-500">
          <span>Subtotal</span>
          <span>₹{order.subtotal?.toLocaleString()}</span>
        </div>
        {order.discount ? (
          <div className="flex justify-between text-green-700">
            <span>Discount</span>
            <span>-₹{order.discount?.toLocaleString()}</span>
          </div>
        ) : null}
        <div className="flex justify-between text-gray-500">
          <span>Shipping</span>
          <span>{order.shipping ? `₹${order.shipping}` : 'FREE'}</span>
        </div>
        <div className="flex justify-between text-sm font-black border-t border-gray-200 pt-2 mt-2">
          <span>Total Paid</span>
          <span className="text-black">₹{order.total?.toLocaleString()}</span>
        </div>
      </div>

      <div className="mt-8 pt-4 border-t border-gray-100 flex flex-col sm:flex-row gap-3 print:hidden">
        {onTrackOrder && (
          <button
            onClick={() => onTrackOrder(order)}
            className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold py-3 px-4 rounded flex items-center justify-center gap-1.5 shadow-xs transition-colors"
          >
            <span>⚡</span> LIVE TRACK SHIPMENT
          </button>
        )}
        <button
          onClick={() => window.print()}
          className="flex-1 border border-gray-300 text-xs font-bold py-3 px-4 hover:bg-gray-50 rounded"
        >
          🖨 PRINT INVOICE
        </button>
        <button
          onClick={onContinueShopping}
          className="flex-1 bg-black text-white text-xs font-bold py-3 px-4 hover:bg-gray-800 rounded"
        >
          CONTINUE SHOPPING
        </button>
      </div>
    </div>
  )
}

// ─── Admin Panel is now located in src/components/AdminPanel.tsx ────────────────


// ─── Home Page ────────────────────────────────────────────────────────────────
function HomePage({
  products,
  categories,
  reviews,
  onAdd,
  onBuyNow,
  onView,
  wishlistIds,
  onToggleWishlist,
  onCategorySelect,
  onAddReview
}: {
  products: Product[]
  categories?: DBCategory[]
  reviews: DBReview[]
  onAdd: (p: Product) => void
  onBuyNow: (p: Product) => void
  onView: (p: Product) => void
  wishlistIds: number[]
  onToggleWishlist: (id: number) => void
  onCategorySelect: (cat: string) => void
  onAddReview: (prodName: string, name: string, text: string, rating: number, prodId?: number) => void
}) {
  const homeCategoryTabs = useMemo(() => {
    const dyn = (categories || []).map(c => c.name).filter(Boolean)
    const set = new Set(['ALL', 'Bestsellers', 'New', ...dyn])
    // Also add categories from loaded products
    products.forEach(p => {
      if (p.category) set.add(p.category)
    })
    return Array.from(set)
  }, [categories, products])

  const [activeTab, setActiveTab] = useState('ALL')
  const [slide, setSlide] = useState(0)

  // Review submission inline form state
  const [showReviewForm, setShowReviewForm] = useState(false)
  const [revName, setRevName] = useState('')
  const [revProd, setRevProd] = useState('Ultimate Leggings')
  const [revText, setRevText] = useState('')
  const [revRating, setRevRating] = useState(5)
  const [submittedMessage, setSubmittedMessage] = useState('')

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!revName.trim() || !revText.trim()) return
    const matched = products.find(p => p.name === revProd)
    onAddReview(revProd, revName.trim(), revText.trim(), revRating, matched?.id)
    setSubmittedMessage('Thank you! Your verified customer review is published.')
    setRevName('')
    setRevText('')
    setTimeout(() => {
      setShowReviewForm(false)
      setSubmittedMessage('')
    }, 2000)
  }

  const filtered = products.filter(p => {
    const tabUpper = activeTab.toUpperCase()
    const badgeUpper = (p.badge || '').toUpperCase()
    const prodCat = (p.category || '').toLowerCase()
    const prodSubCat = (p.subCategory || p.sub_category || '').toLowerCase()
    const tabLower = activeTab.toLowerCase()

    if (tabUpper === 'ALL') return true
    if (tabUpper === 'BESTSELLERS') {
      return badgeUpper.includes('BESTSELLER') || badgeUpper === 'BESTSELLER' || p.rating >= 4.7
    }
    if (tabUpper === 'NEW' || tabUpper === 'NEW ARRIVALS') {
      return badgeUpper.includes('NEW') || badgeUpper === 'NEW' || badgeUpper === 'NEW COLOURS' || badgeUpper === 'NEW ARRIVAL'
    }
    return (
      prodCat === tabLower ||
      prodSubCat === tabLower ||
      prodCat.includes(tabLower) ||
      tabLower.includes(prodCat)
    )
  })

  // If a specific filter returns 0 products, show all products so the screen is never blank
  const displayProducts = filtered.length > 0 ? filtered : products

  const heroSlides = useMemo(() => [
    {
      img: '/hero/forest-green.png',
      badge: 'Green Forest Collection',
      alt: "Aroviafit Green Forest Collection"
    },
    {
      img: '/hero/snowhite.png',
      badge: 'Snowhite Collection',
      alt: "Aroviafit Snowhite Collection"
    },
    {
      img: '/hero/zipper-bra.png',
      badge: 'Crop Top Zipper Bra Campaign',
      alt: "Aroviafit Crop Top Zipper Bra Campaign"
    }
  ], [])

  // Auto-slideshow: Non-stop every 2 seconds
  useEffect(() => {
    const timer = setInterval(() => {
      setSlide((prev) => (prev + 1) % heroSlides.length)
    }, 2000)
    return () => clearInterval(timer)
  }, [heroSlides.length])

  const nextSlide = () => setSlide((prev) => (prev + 1) % heroSlides.length)
  const prevSlide = () => setSlide((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)

  return (
    <div>
      {/* Hero Carousel - Clean frame on mobile without cluttered overlapping pills/arrows */}
      <div
        className="relative w-full bg-zinc-950 text-white overflow-hidden select-none"
        style={{ aspectRatio: '1672 / 941' }}
      >
        {heroSlides.map((s, idx) => (
          <div
            key={idx}
            className={`absolute inset-0 transition-opacity duration-700 ease-in-out ${slide === idx ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'}`}
          >
            <img
              src={s.img}
              alt={s.alt}
              className="w-full h-full object-contain"
            />
            <div className="hidden sm:block absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent pointer-events-none" />

            {/* Desktop Overlay Actions (sm+ only so mobile campaign image stays 100% unobstructed) */}
            <div className="hidden sm:flex absolute inset-x-0 bottom-0 max-w-screen-xl mx-auto px-6 pb-6 md:pb-8 z-10 flex-row items-end justify-between gap-3 pointer-events-none">
              <div className="pointer-events-auto">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/45 backdrop-blur-md border border-white/20 text-white/95 text-[11px] font-semibold tracking-wider uppercase mb-2.5 shadow-md">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  {s.badge}
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    onClick={() => onCategorySelect('ALL')}
                    className="bg-white text-zinc-950 text-xs font-bold tracking-[0.14em] px-7 py-3.5 rounded-full hover:bg-zinc-100 hover:scale-105 active:scale-95 transition-all duration-300 shadow-2xl flex items-center gap-2 group cursor-pointer"
                  >
                    <span>SHOP COLLECTION</span>
                    <span className="inline-block transition-transform duration-300 group-hover:translate-x-1">→</span>
                  </button>
                  <button
                    onClick={() => onCategorySelect('Bestsellers')}
                    className="bg-black/50 hover:bg-black/70 border border-white/30 text-white text-xs font-bold tracking-[0.14em] px-7 py-3.5 rounded-full backdrop-blur-md transition-all duration-300 hover:scale-105 active:scale-95 cursor-pointer shadow-lg"
                  >
                    EXPLORE BESTSELLERS
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}

        {/* Desktop Previous / Next Arrow Controls */}
        <button
          onClick={(e) => { e.stopPropagation(); prevSlide() }}
          aria-label="Previous slide"
          className="hidden sm:flex absolute left-3 md:left-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 md:w-12 md:h-12 rounded-full bg-black/35 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white text-xl items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer shadow-lg"
        >
          ‹
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); nextSlide() }}
          aria-label="Next slide"
          className="hidden sm:flex absolute right-3 md:right-6 top-1/2 -translate-y-1/2 z-20 w-10 h-10 md:w-12 md:h-12 rounded-full bg-black/35 hover:bg-black/65 backdrop-blur-md border border-white/20 text-white text-xl items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer shadow-lg"
        >
          ›
        </button>

        {/* Desktop Carousel indicators */}
        <div className="hidden sm:flex absolute bottom-6 right-6 md:bottom-10 md:right-8 z-20 items-center gap-2 bg-black/40 backdrop-blur-md px-3.5 py-2 rounded-full border border-white/15 shadow-lg">
          {heroSlides.map((_, i) => (
            <button
              key={i}
              onClick={() => setSlide(i)}
              aria-label={`Slide ${i + 1}`}
              className={`h-1.5 rounded-full transition-all duration-500 cursor-pointer ${
                slide === i ? 'bg-white w-8 shadow-sm shadow-white' : 'bg-white/40 w-2 hover:bg-white/70'
              }`}
            />
          ))}
        </div>
      </div>

      {/* Dedicated Mobile Hero Action Bar (Clean, zero image overlap) */}
      <div className="sm:hidden bg-zinc-950 text-white px-4 pt-3 pb-4 border-b border-zinc-800/80 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white text-[10px] font-bold tracking-wider uppercase truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0" />
            <span className="truncate">{heroSlides[slide]?.badge}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              onClick={prevSlide}
              aria-label="Previous slide"
              className="w-6 h-6 rounded-full bg-white/10 text-white text-xs flex items-center justify-center active:scale-90"
            >
              ‹
            </button>
            <div className="flex items-center gap-1 px-1">
              {heroSlides.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setSlide(i)}
                  aria-label={`Slide ${i + 1}`}
                  className={`h-1 rounded-full transition-all ${slide === i ? 'bg-white w-4' : 'bg-white/35 w-1.5'}`}
                />
              ))}
            </div>
            <button
              onClick={nextSlide}
              aria-label="Next slide"
              className="w-6 h-6 rounded-full bg-white/10 text-white text-xs flex items-center justify-center active:scale-90"
            >
              ›
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <button
            onClick={() => onCategorySelect('ALL')}
            className="bg-white text-zinc-950 text-[11px] font-black tracking-[0.12em] py-3 px-3 rounded-full active:scale-95 transition-transform flex items-center justify-center gap-1 shadow-md"
          >
            <span>SHOP ALL</span>
            <span>→</span>
          </button>
          <button
            onClick={() => onCategorySelect('Bestsellers')}
            className="bg-white/10 border border-white/25 text-white text-[11px] font-extrabold tracking-[0.12em] py-3 px-3 rounded-full active:scale-95 transition-transform flex items-center justify-center"
          >
            BESTSELLERS
          </button>
        </div>
      </div>

      {/* Value Proposition Strip - Sleek Bento Cards on Mobile */}
      <div className="border-y border-zinc-200/70 bg-zinc-50/80 lg:bg-gradient-to-r lg:from-zinc-50 lg:via-white lg:to-zinc-50 py-4 sm:py-6 lg:py-7 relative overflow-hidden">
        <div className="max-w-screen-xl mx-auto px-3 sm:px-4 md:px-6 grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4 md:gap-8">
          <div className="bg-white lg:bg-transparent border border-zinc-200/70 lg:border-0 rounded-2xl lg:rounded-none p-3 sm:p-3.5 lg:p-0 shadow-2xs lg:shadow-none flex items-start sm:items-center gap-2.5 sm:gap-3.5 group">
            <div className="w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl lg:rounded-2xl bg-zinc-900 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-110 transition-transform">
              <span className="text-sm sm:text-lg">✨</span>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-zinc-950 tracking-wide uppercase leading-tight">4-Way Italian Sculpt</p>
              <p className="text-[10px] sm:text-[11px] text-zinc-500 font-medium leading-snug mt-0.5">Adaptive zero-pinch fit</p>
            </div>
          </div>
          <div className="bg-white lg:bg-transparent border border-zinc-200/70 lg:border-0 rounded-2xl lg:rounded-none p-3 sm:p-3.5 lg:p-0 shadow-2xs lg:shadow-none flex items-start sm:items-center gap-2.5 sm:gap-3.5 group">
            <div className="w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl lg:rounded-2xl bg-zinc-900 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-110 transition-transform">
              <span className="text-sm sm:text-lg">🛡️</span>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-zinc-950 tracking-wide uppercase leading-tight">100% Squat-Proof</p>
              <p className="text-[10px] sm:text-[11px] text-zinc-500 font-medium leading-snug mt-0.5">Lab-certified opacity</p>
            </div>
          </div>
          <div className="bg-white lg:bg-transparent border border-zinc-200/70 lg:border-0 rounded-2xl lg:rounded-none p-3 sm:p-3.5 lg:p-0 shadow-2xs lg:shadow-none flex items-start sm:items-center gap-2.5 sm:gap-3.5 group">
            <div className="w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl lg:rounded-2xl bg-zinc-900 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-110 transition-transform">
              <span className="text-sm sm:text-lg">🚚</span>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-zinc-950 tracking-wide uppercase leading-tight">Delivery 7–10 Days</p>
              <p className="text-[10px] sm:text-[11px] text-zinc-500 font-medium leading-snug mt-0.5">Pan-India doorstep shipping</p>
            </div>
          </div>
          <div className="bg-white lg:bg-transparent border border-zinc-200/70 lg:border-0 rounded-2xl lg:rounded-none p-3 sm:p-3.5 lg:p-0 shadow-2xs lg:shadow-none flex items-start sm:items-center gap-2.5 sm:gap-3.5 group">
            <div className="w-8 h-8 sm:w-10 sm:h-10 lg:w-11 lg:h-11 rounded-xl lg:rounded-2xl bg-zinc-900 text-white flex items-center justify-center shrink-0 shadow-sm group-hover:scale-110 transition-transform">
              <span className="text-sm sm:text-lg">⚡</span>
            </div>
            <div className="min-w-0">
              <p className="text-[11px] sm:text-xs font-extrabold text-zinc-950 tracking-wide uppercase leading-tight">Same-Day Dispatch</p>
              <p className="text-[10px] sm:text-[11px] text-zinc-500 font-medium leading-snug mt-0.5">Priority express air ship</p>
            </div>
          </div>
        </div>
      </div>

      {/* Curated Category Grid Section */}
      <div className="max-w-screen-xl mx-auto px-3 sm:px-4 md:px-6 py-10 sm:py-16 md:py-20">
        <div className="text-center max-w-2xl mx-auto mb-7 sm:mb-12">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-zinc-100 text-zinc-800 text-[9px] sm:text-[10px] font-bold tracking-[0.2em] uppercase mb-2.5 sm:mb-3">
            <span>✦</span>
            <span>DISCOVER THE SIGNATURE COLLECTION</span>
          </div>
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-black tracking-tight text-zinc-950 font-serif leading-tight">
            Engineered For Every Movement
          </h2>
          <p className="text-zinc-500 text-xs md:text-sm mt-2 sm:mt-3 font-normal max-w-md mx-auto">
            From high-intensity workouts to elevated travel luxury. Experience second-skin comfort.
          </p>
        </div>

        {/* Tabs as Luxury Rounded Pills */}
        <div className="flex justify-start md:justify-center gap-2 overflow-x-auto pb-3 mb-6 sm:mb-10 no-scrollbar">
          {homeCategoryTabs.map(tab => {
            const isActive = activeTab === tab
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`text-[11px] sm:text-xs font-bold tracking-wider px-4 sm:px-5 py-2 sm:py-2.5 rounded-full transition-all duration-300 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-zinc-950 text-white shadow-md shadow-zinc-900/20 sm:scale-105'
                    : 'bg-zinc-100/80 hover:bg-zinc-200/80 text-zinc-700 hover:text-black border border-transparent hover:border-zinc-300'
                }`}
              >
                {tab.toUpperCase()}
              </button>
            )
          })}
        </div>

        {/* Products Grid */}
        {displayProducts.length === 0 ? (
          <div className="text-center py-16 px-4 rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/70">
            <p className="text-sm font-bold text-zinc-800">No products in catalog yet</p>
            <p className="text-xs text-zinc-500 mt-1">Add products from the Admin Panel to display them live here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4 md:gap-6">
            {displayProducts.map(p => (
              <ProductCard
                key={p.id}
                p={p}
                onAdd={onAdd}
                onBuyNow={onBuyNow}
                onView={onView}
                isWishlisted={wishlistIds.includes(p.id)}
                onToggleWishlist={onToggleWishlist}
              />
            ))}
          </div>
        )}

        <div className="text-center mt-10 sm:mt-14">
          <button
            onClick={() => onCategorySelect(activeTab === 'Bestsellers' ? 'ALL' : activeTab)}
            className="inline-flex items-center gap-3 bg-zinc-950 text-white text-[11px] sm:text-xs font-bold tracking-[0.2em] px-8 sm:px-10 py-3.5 sm:py-4 rounded-full hover:bg-zinc-800 hover:scale-105 active:scale-95 transition-all duration-300 shadow-xl shadow-zinc-900/10 cursor-pointer group"
          >
            <span>VIEW ALL {activeTab.toUpperCase()} ({products.length})</span>
            <span className="transition-transform duration-300 group-hover:translate-x-1">→</span>
          </button>
        </div>
      </div>

      {/* Editorial Split Banner */}
      {(() => {
        const featuredEditorial = products.find(p => p.badge?.toUpperCase() === 'BESTSELLER' && p.imgId) || products.find(p => p.imgId)
        return (
          <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-12">
            <div className="bg-gradient-to-br from-zinc-950 via-zinc-900 to-zinc-950 rounded-3xl text-white overflow-hidden shadow-2xl border border-zinc-800">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
                <div className="relative aspect-[4/5] md:aspect-auto md:h-[550px] bg-zinc-950 overflow-hidden">
                  {featuredEditorial?.imgId ? (
                    <img src={img(featuredEditorial.imgId, 800, 1000)} alt={featuredEditorial.name} className="w-full h-full object-cover object-center hover:scale-105 transition-transform duration-700" />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-black flex items-center justify-center p-6 text-center">
                      <span className="text-3xl font-black text-white/20 tracking-widest font-serif">AROVIA FIT</span>
                    </div>
                  )}
                  <div className="absolute top-6 left-6">
                    <span className="bg-black/60 backdrop-blur-md border border-white/20 text-white text-[10px] font-bold tracking-widest uppercase px-3.5 py-1.5 rounded-full">
                      EDITORIAL EDIT • SS26
                    </span>
                  </div>
                </div>
                <div className="p-8 sm:p-12 md:p-16 space-y-6">
                  <div className="inline-flex items-center gap-2 text-amber-400 text-xs font-bold tracking-widest uppercase">
                    <span>✦</span>
                    <span>SIGNATURE LUXURY CAPSULE</span>
                  </div>
                  <h3 className="text-3xl sm:text-4xl md:text-5xl font-black tracking-tight leading-[1.1] font-serif text-white">
                    {featuredEditorial ? featuredEditorial.name : "Studio-To-Street: The Modern Activewear"}
                  </h3>
                  <p className="text-sm md:text-base text-zinc-300 leading-relaxed font-light">
                    {featuredEditorial?.description || "Engineered with ultra-soft Italian micro-rib knit and structural seam sculpting. Breathable, flattering, and effortlessly versatile for all-day wear."}
                  </p>
                  <div className="pt-2 flex flex-wrap gap-4 items-center">
                    <button
                      onClick={() => onCategorySelect(featuredEditorial?.category || 'Bottoms')}
                      className="bg-white text-zinc-950 text-xs font-bold tracking-[0.18em] px-8 py-4 rounded-full hover:bg-zinc-100 hover:scale-105 active:scale-95 transition-all duration-300 shadow-xl cursor-pointer"
                    >
                      EXPLORE CAPSULE
                    </button>
                    {featuredEditorial && (
                      <button
                        onClick={() => onView(featuredEditorial)}
                        className="bg-white/10 hover:bg-white/20 border border-white/20 text-white text-xs font-bold tracking-[0.18em] px-8 py-4 rounded-full backdrop-blur-md transition-all duration-300 cursor-pointer"
                      >
                        QUICK VIEW
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* Customer Reviews & Live Rating Section */}
      <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-20">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-end mb-12 gap-6 border-b border-zinc-100 pb-8">
          <div>
            <div className="flex items-center gap-2.5 mb-2">
              <div className="flex text-amber-400 text-sm">★★★★★</div>
              <span className="font-extrabold text-sm text-zinc-950">4.92 / 5 Overall Satisfaction</span>
              <span className="text-zinc-300">•</span>
              <span className="text-xs text-zinc-500 font-medium">50,000+ Happy Athletes</span>
            </div>
            <h2 className="text-3xl md:text-5xl font-black tracking-tight text-zinc-950 font-serif">
              Real Reviews From Real Women
            </h2>
          </div>
          <button
            onClick={() => setShowReviewForm(v => !v)}
            className="bg-zinc-950 text-white text-xs font-bold tracking-wider px-6 py-3.5 rounded-full hover:bg-zinc-800 hover:scale-105 active:scale-95 transition-all duration-300 shadow-md cursor-pointer flex items-center gap-2"
          >
            <span>{showReviewForm ? '✕ Close Form' : '✍ Write a Review'}</span>
          </button>
        </div>

        {/* Review Form */}
        {showReviewForm && (
          <div className="bg-zinc-50/80 backdrop-blur-md border border-zinc-200/80 p-8 rounded-3xl mb-12 max-w-2xl mx-auto shadow-sm animate-in fade-in duration-300">
            <h3 className="font-black text-base text-zinc-900 mb-1 font-serif">Submit Verified Customer Review</h3>
            <p className="text-xs text-zinc-500 mb-6">Your honest feedback helps us engineer even better activewear.</p>
            {submittedMessage ? (
              <p className="text-emerald-700 font-bold text-xs p-4 bg-emerald-50 border border-emerald-200 rounded-2xl">{submittedMessage}</p>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="font-bold text-zinc-700 block mb-1.5 uppercase tracking-wider text-[10px]">Your Name</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Radhika M."
                      value={revName}
                      onChange={e => setRevName(e.target.value)}
                      className="w-full border border-zinc-300 rounded-xl px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-black"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-zinc-700 block mb-1.5 uppercase tracking-wider text-[10px]">Product</label>
                    <select
                      value={revProd}
                      onChange={e => setRevProd(e.target.value)}
                      className="w-full border border-zinc-300 rounded-xl px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-black"
                    >
                      {products.map(p => <option key={p.id} value={p.name}>{p.name}</option>)}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="font-bold text-zinc-700 block mb-1.5 uppercase tracking-wider text-[10px]">Rating</label>
                  <div className="flex gap-2">
                    {[5, 4, 3, 2, 1].map(r => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => setRevRating(r)}
                        className={`px-4 py-2 border rounded-xl text-xs font-bold transition-all cursor-pointer ${
                          revRating === r ? 'bg-amber-400 text-zinc-950 border-amber-400 shadow-sm' : 'bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400'
                        }`}
                      >
                        {r} ★
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="font-bold text-zinc-700 block mb-1.5 uppercase tracking-wider text-[10px]">Your Review</label>
                  <textarea
                    rows={3}
                    required
                    placeholder="Tell us about the fit, fabric quality, and comfort..."
                    value={revText}
                    onChange={e => setRevText(e.target.value)}
                    className="w-full border border-zinc-300 rounded-xl px-4 py-3 bg-white focus:outline-none focus:ring-2 focus:ring-black"
                  />
                </div>

                <button
                  type="submit"
                  className="bg-zinc-950 text-white font-bold text-xs tracking-wider px-8 py-3.5 rounded-full hover:bg-zinc-800 transition-colors cursor-pointer shadow-md"
                >
                  Publish Verified Review
                </button>
              </form>
            )}
          </div>
        )}

        {/* Reviews Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {reviews.slice(0, 6).map((r, i) => (
            <div
              key={i}
              className="bg-white border border-zinc-200/80 p-7 rounded-2xl shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between group"
            >
              <div>
                <div className="flex justify-between items-center mb-4">
                  <Stars rating={r.rating} />
                  <span className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200/70 px-2.5 py-1 font-bold rounded-full flex items-center gap-1">
                    <span>✓</span> VERIFIED BUYER
                  </span>
                </div>
                <p className="text-xs md:text-sm text-zinc-700 leading-relaxed font-normal">
                  "{r.text}"
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-zinc-100 flex justify-between items-center text-xs">
                <span className="font-bold text-zinc-900">{r.name}</span>
                <span className="text-zinc-400 text-[11px] truncate max-w-[140px]">{r.product_name}</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Instagram Community Feed */}
      {(() => {
        const communityPhotos = products.flatMap(p => p.images || [p.imgId]).filter(Boolean).slice(0, 6)
        if (communityPhotos.length === 0) return null
        return (
          <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-16">
            <div className="text-center mb-10">
              <p className="text-[10px] font-bold tracking-[0.25em] text-zinc-400 uppercase">JOIN THE MOVEMENT</p>
              <h3 className="text-2xl md:text-3xl font-black mt-1 font-serif text-zinc-950">@aroviafit on Instagram</h3>
              <p className="text-xs text-zinc-500 mt-1">Tag #AroviaWomen to be featured in our seasonal lookbook</p>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {communityPhotos.map((pid, idx) => (
                <div key={idx} className="relative aspect-square overflow-hidden rounded-2xl group bg-zinc-100 cursor-pointer shadow-xs">
                  <img src={img(pid, 300, 300)} alt="" className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-500" />
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center text-white text-xs font-bold gap-1 backdrop-blur-xs">
                    <span className="text-base text-rose-400">♥</span>
                    <span className="tracking-widest text-[10px]">@aroviafit</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )
      })()}
    </div>
  )
}

// ─── Product Detail Page (PDP) ────────────────────────────────────────────────
function PDPPage({
  product,
  products,
  reviews,
  onAdd,
  onBuyNow,
  onView,
  wishlistIds,
  onToggleWishlist,
  onAddReview
}: {
  product: Product
  products: Product[]
  reviews: DBReview[]
  onAdd: (p: Product, size: string, color: string) => void
  onBuyNow: (p: Product, size: string, color: string) => void
  onView: (p: Product) => void
  wishlistIds: number[]
  onToggleWishlist: (id: number) => void
  onAddReview: (prodName: string, name: string, text: string, rating: number, prodId?: number) => void
}) {
  const availableSizes = useMemo(() => getProductSizes(product), [product])
  const selfColor = getProductSelfColor(product)
  const [selectedSize, setSelectedSize] = useState(() =>
    availableSizes.includes('M') ? 'M' : (availableSizes[0] || 'M')
  )
  const [selectedColor, setSelectedColor] = useState(() => selfColor)
  const [activeImageId, setActiveImageId] = useState(() => {
    return isValidImg(product.imgId) ? product.imgId : (product.images?.find(isValidImg) || '')
  })
  const [pincode, setPincode] = useState('')
  const [deliveryMsg, setDeliveryMsg] = useState('')
  const [showSizeGuide, setShowSizeGuide] = useState(false)
  const [descTab, setDescTab] = useState<'features' | 'fabric' | 'function' | 'shipping'>('features')

  // Parse points from product.description or use curated luxury athletic points
  const rawBullets = useMemo(() => {
    if (!product.description) return []
    return product.description
      .split('\n')
      .map(line => line.replace(/^[•\-\*]\s*/, '').trim())
      .filter(line => line.length > 0)
  }, [product.description])

  const featurePoints = useMemo(() => {
    if (rawBullets.length >= 3) return rawBullets
    return [
      'Seamless construction for smooth finish',
      'High-waisted fit for support and shaping',
      'Sweat-wicking fabric keeps you dry',
      'Squatproof design for full coverage'
    ]
  }, [rawBullets])

  const fabricPoints = [
    'Peach-soft finish',
    '4-way stretch support',
    'No colour bleeding',
    'Durable after washes'
  ]

  const functionPoints = [
    'Everyday wear',
    'Gym & cardio',
    'Yoga & movement',
    'Weights & HIIT'
  ]

  // Immediate state synchronization on product switch (0ms delay)
  const [prevId, setPrevId] = useState(product.id)
  if (product.id !== prevId) {
    setPrevId(product.id)
    setSelectedColor(selfColor)
    setActiveImageId(isValidImg(product.imgId) ? product.imgId : (product.images?.find(isValidImg) || ''))
    if (!availableSizes.includes(selectedSize)) {
      setSelectedSize(availableSizes.includes('M') ? 'M' : (availableSizes[0] || 'M'))
    }
  }

  // Re-sync on product navigation or admin size updates without jarring scroll jumps
  useEffect(() => {
    setSelectedColor(selfColor)
    setActiveImageId(isValidImg(product.imgId) ? product.imgId : (product.images?.find(isValidImg) || ''))
    if (!availableSizes.includes(selectedSize)) {
      setSelectedSize(availableSizes.includes('M') ? 'M' : (availableSizes[0] || 'M'))
    }
  }, [product.id, selfColor, availableSizes])

  const colorVariantsList = useMemo(() => {
    let list: ColorVariant[] = []
    // 1. If product has explicit colorVariants
    if (Array.isArray(product.colorVariants) && product.colorVariants.length > 0) {
      list = product.colorVariants.map(v => ({
        ...v,
        label: v.label || getColorName(v.color) || v.color
      }))
    } else {
      // 2. Otherwise auto-derive from product.colors and resolve cross-product links automatically!
      list = (product.colors || ['#111111']).map(c => {
        const cClean = c.toLowerCase().trim()
        const cLabel = getColorName(c)
        // Check if another product in catalog matches this color
        const matchingProd = products.find(p => {
          if (Number(p.id) === Number(product.id)) return false
          if (p.colors?.some(pc => pc.toLowerCase().trim() === cClean)) return true
          if (p.colorVariants?.some(cv => cv.color.toLowerCase().trim() === cClean)) return true
          if (cLabel && p.name.toLowerCase().includes(cLabel.toLowerCase())) return true
          return false
        })
        return {
          color: c,
          label: cLabel || c,
          productId: matchingProd ? matchingProd.id : undefined
        }
      })
    }

    // Ensure the product's OWN selfColor is first in the list
    const selfIdx = list.findIndex(v => v.color.toLowerCase() === selfColor.toLowerCase())
    if (selfIdx > 0) {
      const [selfItem] = list.splice(selfIdx, 1)
      list.unshift(selfItem)
    }
    return list
  }, [product, products, selfColor])

  const activeColorObj = colorVariantsList.find(v => v.color.toLowerCase() === selectedColor.toLowerCase())
  const activeColorTitle = activeColorObj?.label || getColorName(selectedColor) || selectedColor

  const handleColorSelect = (variant: ColorVariant) => {
    setSelectedColor(variant.color)

    // 1. Check direct variant.productId
    let targetProd = variant.productId && Number(variant.productId) !== Number(product.id)
      ? products.find(p => Number(p.id) === Number(variant.productId))
      : undefined

    // 2. Auto-match by color hex or color name if not directly linked
    if (!targetProd) {
      const vColor = variant.color.toLowerCase().trim()
      const vLabel = (variant.label || getColorName(variant.color) || '').toLowerCase().trim()

      targetProd = products.find(p => {
        if (Number(p.id) === Number(product.id)) return false
        if (p.colors?.some(c => c.toLowerCase().trim() === vColor)) return true
        if (p.colorVariants?.some(cv => cv.color.toLowerCase().trim() === vColor)) return true
        if (vLabel && p.name.toLowerCase().includes(vLabel)) return true
        return false
      })
    }

    if (targetProd) {
      onView(targetProd)
    }
  }

  // Inline PDP review modal
  const [showRevModal, setShowRevModal] = useState(false)
  const [revName, setRevName] = useState('')
  const [revText, setRevText] = useState('')
  const [revRating, setRevRating] = useState(5)
  const [revSubmitted, setRevSubmitted] = useState(false)

  const galleryImages = useMemo(() => {
    const list = product.images && product.images.length > 0 ? product.images : [product.imgId]
    const valid = list.filter(isValidImg)
    return Array.from(new Set(valid))
  }, [product])

  const productReviews = reviews.filter(r => r.product_id === product.id || r.product_name === product.name)
  const related = products.filter(p => p.category === product.category && p.id !== product.id).slice(0, 4)
  const discount = Math.round(((product.mrp - product.price) / product.mrp) * 100)

  const handlePincodeCheck = (e: React.FormEvent) => {
    e.preventDefault()
    if (!/^\d{6}$/.test(pincode.trim())) {
      setDeliveryMsg('❌ Please enter a valid 6-digit Indian PIN code.')
      return
    }
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
    const targetDate = new Date()
    targetDate.setDate(targetDate.getDate() + 3)
    const dayName = days[targetDate.getDay()]
    const dateStr = targetDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })
    setDeliveryMsg(`✓ Free Express Delivery to ${pincode} by ${dayName}, ${dateStr}!`)
  }

  const handleReviewSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!revName.trim() || !revText.trim()) return
    onAddReview(product.name, revName.trim(), revText.trim(), revRating, product.id)
    setRevSubmitted(true)
    setTimeout(() => {
      setShowRevModal(false)
      setRevSubmitted(false)
      setRevName('')
      setRevText('')
    }, 1500)
  }

  return (
    <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-12">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-10 lg:gap-14">
        {/* Left: Gallery */}
        <div className="space-y-4">
          <div className="relative aspect-[3/4] bg-zinc-950 rounded-3xl overflow-hidden shadow-2xl border border-zinc-200/60 group select-none">
            {activeImageId ? (
              <img
                src={img(activeImageId, 800, 1066)}
                alt={product.name}
                className={`w-full h-full object-cover transition-all duration-300 ${
                  (product.stock ?? 100) <= 0 ? 'grayscale opacity-70' : ''
                }`}
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-zinc-900 to-black flex flex-col items-center justify-center p-8 text-center">
                <span className="text-3xl font-black text-white/30 tracking-widest uppercase font-serif">AROVIA</span>
                <span className="text-xs text-zinc-500 uppercase tracking-widest mt-2">{product.name}</span>
              </div>
            )}
            {(product.stock ?? 100) <= 0 ? <OutOfStockSeal /> : <Badge text={product.badge} />}

            {/* Left and Right Side Arrows to switch images in slide */}
            {galleryImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    const curIdx = galleryImages.indexOf(activeImageId)
                    const prevIdx = (curIdx - 1 + galleryImages.length) % galleryImages.length
                    setActiveImageId(galleryImages[prevIdx])
                  }}
                  aria-label="Previous slide"
                  className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-md border border-white/25 text-white text-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer shadow-lg"
                >
                  ‹
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    const curIdx = galleryImages.indexOf(activeImageId)
                    const nextIdx = (curIdx + 1) % galleryImages.length
                    setActiveImageId(galleryImages[nextIdx])
                  }}
                  aria-label="Next slide"
                  className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-10 h-10 rounded-full bg-black/45 hover:bg-black/75 backdrop-blur-md border border-white/25 text-white text-xl flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 cursor-pointer shadow-lg"
                >
                  ›
                </button>
              </>
            )}
          </div>
          {galleryImages.length > 1 && (
            <div className="grid grid-cols-4 gap-3">
              {galleryImages.map((photoId, idx) => (
                <div
                  key={idx}
                  onClick={() => setActiveImageId(photoId)}
                  className={`aspect-[3/4] rounded-2xl bg-zinc-100 cursor-pointer overflow-hidden border-2 transition-all duration-300 ${
                    activeImageId === photoId ? 'border-zinc-950 ring-2 ring-zinc-950/20 scale-102 shadow-md' : 'border-transparent opacity-60 hover:opacity-100'
                  }`}
                >
                  <img src={img(photoId, 200, 260)} alt="" className="w-full h-full object-cover" />
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right: Info */}
        <div className="space-y-6">
          <div>
            {/* Category & Subcategory Header Breadcrumb */}
            <div className="flex flex-wrap items-center gap-2 mb-3 text-xs font-bold uppercase tracking-wider">
              <span className="text-zinc-700 bg-zinc-100 px-3 py-1 rounded-full border border-zinc-200">
                📁 {product.category}
              </span>
              {(product.subCategory || product.sub_category) && (
                <>
                  <span className="text-zinc-400">›</span>
                  <span className="text-purple-900 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full">
                    🏷️ {product.subCategory || product.sub_category}
                  </span>
                </>
              )}
            </div>
            <h1 className="text-3xl md:text-4xl font-black tracking-tight text-zinc-950 font-serif leading-tight">{product.name}</h1>
            <div className="flex items-center gap-2.5 mt-3">
              <Stars rating={product.rating} />
              <span className="text-xs text-zinc-500 font-medium">({productReviews.length || product.reviews} reviews)</span>
              <span className="text-zinc-300">•</span>
              {(product.stock ?? 100) <= 0 ? (
                <span className="text-xs text-red-700 font-bold bg-red-50 px-2.5 py-0.5 rounded-full border border-red-200 flex items-center gap-1">
                  <span>🔒</span>
                  <span>Out of Stock</span>
                </span>
              ) : (
                <span className="text-xs text-emerald-700 font-semibold bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200/60">In Stock ({product.stock ?? 100} units)</span>
              )}
            </div>
          </div>

          <div className="border-y border-zinc-100 py-5 flex items-baseline gap-3">
            <span className="text-3xl font-black text-zinc-950">₹{product.price.toLocaleString()}</span>
            <span className="text-sm text-zinc-400 line-through">₹{product.mrp.toLocaleString()}</span>
            <span className="text-xs text-emerald-800 font-bold bg-emerald-50 border border-emerald-200/70 px-3 py-1 rounded-full">{discount}% OFF</span>
          </div>

          {/* Color Selector */}
          <div>
            <p className="text-xs font-bold mb-2.5 tracking-wider text-zinc-900">
              COLOR: <span className="font-semibold text-zinc-600 uppercase">{activeColorTitle}</span>
            </p>
            <div className="flex flex-wrap gap-2.5 items-center">
              {colorVariantsList.map((cv, i) => {
                const isSelected = selectedColor.toLowerCase() === cv.color.toLowerCase()
                return (
                  <button
                    key={`${cv.color}-${i}`}
                    type="button"
                    onClick={() => handleColorSelect(cv)}
                    style={{ backgroundColor: cv.color }}
                    title={cv.label ? `${cv.label} (${cv.color})` : cv.color}
                    className={`w-9 h-9 rounded-full border-2 transition-transform duration-100 cursor-pointer ${
                      isSelected
                        ? 'border-zinc-950 scale-110 ring-2 ring-zinc-950/30 shadow-md'
                        : 'border-zinc-300 hover:scale-105 hover:border-zinc-500'
                    }`}
                  />
                )
              })}
            </div>
          </div>

          {/* Size Selector */}
          <div>
            <div className="flex justify-between items-center mb-2.5">
              <p className="text-xs font-bold tracking-wider text-zinc-900">SELECT SIZE</p>
              <button
                type="button"
                onClick={() => setShowSizeGuide(true)}
                className="text-[11px] text-zinc-600 underline font-semibold flex items-center gap-1 hover:text-black transition-colors cursor-pointer"
              >
                <span>📏</span>
                <span>Size Guide</span>
              </button>
            </div>
            <div className={`grid gap-2 ${getProductSizes(product).length > 6 ? 'grid-cols-4 sm:grid-cols-7' : 'grid-cols-5 sm:grid-cols-6'}`}>
              {getProductSizes(product).map(s => (
                <button
                  key={s}
                  onClick={() => setSelectedSize(s)}
                  className={`py-3 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                    selectedSize === s ? 'border-zinc-950 bg-zinc-950 text-white shadow-md' : 'border-zinc-200 text-zinc-800 hover:border-zinc-950 bg-white'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          {/* CTAs */}
          <div className="space-y-3 pt-3">
            {(product.stock ?? 100) <= 0 ? (
              <div className="p-4 rounded-2xl border-2 border-red-200 bg-red-50 text-center space-y-2">
                <div className="inline-flex items-center gap-2 bg-zinc-950 text-white text-xs font-black tracking-[0.2em] uppercase px-4 py-2 rounded-full shadow">
                  <span>🔒</span>
                  <span>OUT OF STOCK</span>
                </div>
                <p className="text-xs text-red-700 font-semibold">
                  This item is currently locked / out of stock. Add to wishlist to save it for restock.
                </p>
              </div>
            ) : (
              <>
                <button
                  onClick={() => onAdd(product, selectedSize, selectedColor)}
                  className="w-full bg-zinc-950 text-white text-xs font-bold tracking-[0.2em] py-4 rounded-full hover:bg-zinc-800 hover:scale-[1.01] active:scale-[0.99] transition-all shadow-xl shadow-zinc-900/10 cursor-pointer"
                >
                  ADD TO BAG
                </button>
                <button
                  onClick={() => onBuyNow(product, selectedSize, selectedColor)}
                  className="w-full bg-gradient-to-r from-amber-500 to-amber-600 text-zinc-950 text-xs font-black tracking-[0.2em] py-4 rounded-full hover:brightness-105 hover:scale-[1.01] active:scale-[0.99] transition-all shadow-xl shadow-amber-500/20 cursor-pointer flex items-center justify-center gap-2"
                >
                  <span>⚡ BUY NOW WITH 1-CLICK</span>
                </button>
              </>
            )}
            <button
              onClick={() => onToggleWishlist(product.id)}
              className="w-full border border-zinc-200 text-zinc-800 text-xs font-bold py-3.5 rounded-full hover:bg-zinc-50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className={wishlistIds.includes(product.id) ? 'text-rose-500 text-sm' : 'text-zinc-400 text-sm'}>♥</span>
              <span>{wishlistIds.includes(product.id) ? 'Saved in Wishlist' : 'Add to Wishlist'}</span>
            </button>
          </div>

          {/* Pincode Estimator */}
          <div className="border border-zinc-200/80 rounded-2xl p-5 bg-zinc-50/60 backdrop-blur-xs space-y-3">
            <div className="flex items-center gap-2">
              <span className="text-sm">📍</span>
              <p className="text-xs font-bold text-zinc-900 tracking-wider">DELIVERY & ESTIMATED ARRIVAL</p>
            </div>
            <form onSubmit={handlePincodeCheck} className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                placeholder="Enter 6-digit Indian PIN code"
                value={pincode}
                onChange={e => setPincode(e.target.value)}
                className="text-xs border border-zinc-300 rounded-full px-4 py-2.5 flex-1 bg-white focus:outline-none focus:ring-2 focus:ring-black"
              />
              <button type="submit" className="bg-zinc-950 text-white text-xs font-bold px-6 py-2.5 rounded-full hover:bg-zinc-800 cursor-pointer shadow-sm">
                Check
              </button>
            </form>
            {deliveryMsg && (
              <p className={`text-xs font-medium ${deliveryMsg.startsWith('✓') ? 'text-emerald-700 bg-emerald-50 p-2.5 rounded-xl border border-emerald-200' : 'text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-200'}`}>
                {deliveryMsg}
              </p>
            )}
          </div>

          {/* ─── Premium Tabbed Product Description (As Requested in Design Reference) ─── */}
          <div className="border-t border-zinc-200/80 pt-6 mt-2 space-y-4">
            {/* Tab Navigation Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setDescTab('features')}
                className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black tracking-wider uppercase transition-all cursor-pointer shrink-0 ${
                  descTab === 'features'
                    ? 'bg-zinc-950 text-white shadow-sm'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900'
                }`}
              >
                PRODUCT FEATURES
              </button>
              <button
                type="button"
                onClick={() => setDescTab('fabric')}
                className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black tracking-wider uppercase transition-all cursor-pointer shrink-0 ${
                  descTab === 'fabric'
                    ? 'bg-zinc-950 text-white shadow-sm'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900'
                }`}
              >
                FABRIC
              </button>
              <button
                type="button"
                onClick={() => setDescTab('function')}
                className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black tracking-wider uppercase transition-all cursor-pointer shrink-0 ${
                  descTab === 'function'
                    ? 'bg-zinc-950 text-white shadow-sm'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900'
                }`}
              >
                FUNCTION
              </button>
              <button
                type="button"
                onClick={() => setDescTab('shipping')}
                className={`px-4 sm:px-5 py-2 sm:py-2.5 rounded-full text-[10px] sm:text-xs font-black tracking-wider uppercase transition-all cursor-pointer shrink-0 ${
                  descTab === 'shipping'
                    ? 'bg-zinc-950 text-white shadow-sm'
                    : 'bg-zinc-100 text-zinc-600 hover:bg-zinc-200 hover:text-zinc-900'
                }`}
              >
                SHIPPING & CARE
              </button>
            </div>

            {/* Tab 1: PRODUCT FEATURES (Image 1 Theme - Light card, bold title, divided bullets, black tags) */}
            {descTab === 'features' && (
              <div className="bg-[#f7f7f8] rounded-3xl p-6 sm:p-7 border border-zinc-200/70 shadow-2xs animate-in fade-in duration-150">
                <h4 className="text-2xl sm:text-[28px] font-bold tracking-tight text-zinc-950 mb-4 font-sans">
                  Seamless Fit
                </h4>
                <div className="divide-y divide-zinc-200">
                  {featurePoints.map((point, idx) => (
                    <div key={idx} className="py-3.5 flex items-start gap-2.5 text-zinc-700 text-xs sm:text-[13px] font-medium leading-relaxed">
                      <span className="text-zinc-900 select-none font-black text-sm leading-none mt-0.5">•</span>
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-6">
                  <span className="bg-zinc-950 text-white text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    SEAMLESS
                  </span>
                  <span className="bg-zinc-950 text-white text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    SQUATPROOF
                  </span>
                  <span className="bg-zinc-950 text-white text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    SWEAT-WICKING
                  </span>
                </div>
              </div>
            )}

            {/* Tab 2: FABRIC (Image 2 Theme - DARK BLACK card, HUNNITHUG brand, white tags) */}
            {descTab === 'fabric' && (
              <div className="bg-[#18181b] text-white rounded-3xl p-6 sm:p-7 shadow-lg border border-zinc-800 animate-in fade-in duration-150">
                <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-400 mb-1">
                  FABRIC
                </p>
                <h4 className="text-3xl sm:text-4xl font-black tracking-tight text-white mb-4 uppercase font-sans">
                  HUNNITHUG™
                </h4>
                <div className="divide-y divide-zinc-800">
                  {fabricPoints.map((point, idx) => (
                    <div key={idx} className="py-3.5 flex items-start gap-2.5 text-zinc-300 text-xs sm:text-[13px] font-medium leading-relaxed">
                      <span className="text-zinc-100 select-none font-black text-sm leading-none mt-0.5">•</span>
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2 pt-6">
                  <span className="bg-white text-zinc-950 text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    80% POLYESTER
                  </span>
                  <span className="bg-white text-zinc-950 text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    20% SPANDEX
                  </span>
                </div>
              </div>
            )}

            {/* Tab 3: FUNCTION (Image 3 Theme - Light card, Serif Italic title, divided bullets) */}
            {descTab === 'function' && (
              <div className="bg-[#f7f7f8] rounded-3xl p-6 sm:p-7 border border-zinc-200/70 shadow-2xs animate-in fade-in duration-150">
                <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-500 mb-1">
                  FUNCTION
                </p>
                <h4 className="text-3xl sm:text-4xl font-serif italic text-zinc-950 mb-4 font-normal">
                  No Layering Needed
                </h4>
                <div className="divide-y divide-zinc-200">
                  {functionPoints.map((point, idx) => (
                    <div key={idx} className="py-3.5 flex items-start gap-2.5 text-zinc-700 text-xs sm:text-[13px] font-medium leading-relaxed">
                      <span className="text-zinc-900 select-none font-black text-sm leading-none mt-0.5">•</span>
                      <span>{point}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Tab 4: SHIPPING & CARE */}
            {descTab === 'shipping' && (
              <div className="bg-[#f7f7f8] rounded-3xl p-6 sm:p-7 border border-zinc-200/70 shadow-2xs animate-in fade-in duration-150">
                <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-zinc-500 mb-1">
                  LOGISTICS & CARE
                </p>
                <h4 className="text-2xl sm:text-[28px] font-bold tracking-tight text-zinc-950 mb-4 font-sans">
                  Doorstep Delivery & Care
                </h4>
                <div className="divide-y divide-zinc-200">
                  <div className="py-3.5 flex items-start gap-2.5 text-zinc-700 text-xs sm:text-[13px] font-medium leading-relaxed">
                    <span className="text-zinc-900 select-none font-black text-sm leading-none mt-0.5">•</span>
                    <span>Free express shipping on prepaid orders over ₹999</span>
                  </div>
                  <div className="py-3.5 flex items-start gap-2.5 text-zinc-700 text-xs sm:text-[13px] font-medium leading-relaxed">
                    <span className="text-zinc-900 select-none font-black text-sm leading-none mt-0.5">•</span>
                    <span>Prompt dispatch with live tracking delivery within 7-10 business days</span>
                  </div>
                  <div className="py-3.5 flex items-start gap-2.5 text-zinc-700 text-xs sm:text-[13px] font-medium leading-relaxed">
                    <span className="text-zinc-900 select-none font-black text-sm leading-none mt-0.5">•</span>
                    <span>Hand wash cold only; do not machine wash, bleach, or tumble dry</span>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 pt-6">
                  <span className="bg-zinc-950 text-white text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    DELIVERY 7-10 DAYS
                  </span>
                  <span className="bg-zinc-950 text-white text-[10px] font-black uppercase tracking-wider px-4 py-1.5 rounded-full shadow-xs">
                    PREPAID DISPATCH
                  </span>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Verified Reviews for this SKU */}
      <div className="mt-20 border-t border-zinc-200 pt-14">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-10 gap-4">
          <div>
            <h3 className="text-2xl font-black text-zinc-950 font-serif">Customer Reviews for {product.name}</h3>
            <p className="text-xs text-zinc-500 mt-1">Verified buyer feedback & ratings</p>
          </div>
          <button
            onClick={() => setShowRevModal(true)}
            className="bg-zinc-950 text-white text-xs font-bold px-6 py-3 rounded-full hover:bg-zinc-800 cursor-pointer shadow-md"
          >
            + Write a Review
          </button>
        </div>

        {productReviews.length === 0 ? (
          <div className="text-center py-12 bg-zinc-50 rounded-2xl text-xs text-zinc-500 border border-zinc-200/60">
            No customer reviews submitted yet for this product. Be the first to review!
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {productReviews.map((r, i) => (
              <div key={i} className="bg-white border border-zinc-200/80 p-6 rounded-2xl shadow-xs">
                <div className="flex justify-between items-center mb-2">
                  <Stars rating={r.rating} />
                  <span className="text-[10px] text-emerald-800 bg-emerald-50 px-2.5 py-0.5 font-bold rounded-full border border-emerald-200">VERIFIED PURCHASE</span>
                </div>
                <p className="text-xs text-zinc-700 leading-relaxed">"{r.text}"</p>
                <p className="text-[11px] font-bold text-zinc-900 mt-4">{r.name}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Review Modal on PDP */}
      {showRevModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-xl shadow-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center border-b border-gray-100 pb-3 mb-4">
              <h4 className="font-bold text-sm">Review {product.name}</h4>
              <button onClick={() => setShowRevModal(false)} className="text-gray-400 font-bold">✕</button>
            </div>
            {revSubmitted ? (
              <div className="text-center py-8 text-green-700 font-bold text-xs">
                ✓ Thank you! Your review has been saved.
              </div>
            ) : (
              <form onSubmit={handleReviewSubmit} className="space-y-4 text-xs">
                <div>
                  <label className="font-semibold block mb-1">Your Name</label>
                  <input
                    type="text"
                    required
                    value={revName}
                    onChange={e => setRevName(e.target.value)}
                    placeholder="e.g. Shalini P."
                    className="w-full border border-gray-300 rounded px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold block mb-1">Star Rating</label>
                  <div className="flex gap-2">
                    {[5, 4, 3, 2, 1].map(r => (
                      <button
                        type="button"
                        key={r}
                        onClick={() => setRevRating(r)}
                        className={`px-3 py-1.5 border rounded text-xs font-bold ${
                          revRating === r ? 'bg-amber-400 text-black border-amber-400' : 'bg-white border-gray-300'
                        }`}
                      >
                        {r} ★
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="font-semibold block mb-1">Feedback</label>
                  <textarea
                    rows={3}
                    required
                    value={revText}
                    onChange={e => setRevText(e.target.value)}
                    placeholder="How does it fit? Is the fabric comfortable?"
                    className="w-full border border-gray-300 rounded px-3 py-2"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-black text-white font-bold py-3 rounded hover:bg-gray-800"
                >
                  Submit Review
                </button>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Related Products */}
      {related.length > 0 && (
        <div className="mt-20 border-t border-gray-200 pt-12">
          <h3 className="text-xl font-black mb-6">Complete The Look</h3>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
            {related.map(p => (
              <ProductCard
                key={p.id}
                p={p}
                onAdd={prod => onAdd(prod, 'M', prod.colors[0] || '#111')}
                onBuyNow={prod => onBuyNow(prod, 'M', prod.colors[0] || '#111')}
                onView={onView}
                isWishlisted={wishlistIds.includes(p.id)}
                onToggleWishlist={onToggleWishlist}
              />
            ))}
          </div>
        </div>
      )}

      {/* Interactive Size Guide Modal */}
      <Suspense fallback={null}>
        <SizeGuideModal
          open={showSizeGuide}
          onClose={() => setShowSizeGuide(false)}
          category={product.category}
        />
      </Suspense>

      {/* Sticky Mobile Add to Bag Bar */}
      <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 p-3 sm:hidden shadow-2xl flex items-center justify-between gap-3 animate-in slide-in-from-bottom-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <img src={img(activeImageId, 60, 80)} alt="" className="w-9 h-12 object-cover rounded bg-gray-100 shrink-0" />
          <div className="truncate">
            <p className="text-xs font-bold truncate text-gray-900">{product.name}</p>
            <p className="text-xs font-black text-black">₹{product.price.toLocaleString()}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <select
            value={selectedSize}
            onChange={e => setSelectedSize(e.target.value)}
            className="text-xs font-bold border border-gray-300 rounded-lg px-2 py-2.5 bg-white focus:outline-none"
          >
            {getProductSizes(product).map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          {(product.stock ?? 100) <= 0 ? (
            <button
              disabled
              className="bg-zinc-200 text-zinc-500 text-[10px] font-black tracking-wider px-3.5 py-2.5 rounded-lg cursor-not-allowed whitespace-nowrap"
            >
              🔒 OUT OF STOCK
            </button>
          ) : (
            <button
              onClick={() => onAdd(product, selectedSize, selectedColor)}
              className="bg-black text-white text-[10px] font-bold tracking-wider px-3.5 py-2.5 rounded-lg shadow-sm hover:bg-gray-800 transition-colors whitespace-nowrap"
            >
              ADD TO BAG
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

// ─── Collection Page ─────────────────────────────────────────────────────────
function CollectionPage({
  products,
  categories: dynamicCategories,
  initialCategory,
  searchQuery,
  onAdd,
  onBuyNow,
  onView,
  wishlistIds,
  onToggleWishlist
}: {
  products: Product[]
  categories?: DBCategory[]
  initialCategory?: string
  searchQuery?: string
  onAdd: (p: Product) => void
  onBuyNow?: (p: Product) => void
  onView: (p: Product) => void
  wishlistIds?: number[]
  onToggleWishlist?: (id: number) => void
}) {
  const [selectedCat, setSelectedCat] = useState(initialCategory || 'ALL')
  const [selectedSubCat, setSelectedSubCat] = useState('ALL')
  const [sort, setSort] = useState('featured')

  useEffect(() => {
    setSelectedCat(initialCategory || 'ALL')
    setSelectedSubCat('ALL')
  }, [initialCategory])

  const categoryTabs = useMemo(() => {
    const dyn = (dynamicCategories || []).map(c => c.name).filter(Boolean)
    const set = new Set(['ALL', 'Bestsellers', 'New', ...dyn])
    // Also include any categories present in products
    products.forEach(p => {
      if (p.category) set.add(p.category)
    })
    return Array.from(set)
  }, [dynamicCategories, products])

  // Subcategories available for active category
  const availableSubCategories = useMemo(() => {
    if (selectedCat === 'ALL' || selectedCat === 'Bestsellers' || selectedCat === 'New') {
      const allSubs = new Set<string>()
      products.forEach(p => {
        const s = p.subCategory || p.sub_category
        if (s) allSubs.add(s)
      })
      return Array.from(allSubs)
    }
    const matched = dynamicCategories?.find(c => c.name.toLowerCase() === selectedCat.toLowerCase())
    if (matched && matched.subCategories.length > 0) return matched.subCategories
    const prodsSubs = new Set<string>()
    products.filter(p => p.category?.toLowerCase() === selectedCat.toLowerCase()).forEach(p => {
      const s = p.subCategory || p.sub_category
      if (s) prodsSubs.add(s)
    })
    return Array.from(prodsSubs)
  }, [selectedCat, dynamicCategories, products])

  // Filter products by Category, Subcategory and Search Query
  const filteredList = useMemo(() => {
    const catUpper = selectedCat.trim().toUpperCase()
    const selCatLower = selectedCat.trim().toLowerCase()
    const selSubCatUpper = selectedSubCat.trim().toUpperCase()
    const selSubCatLower = selectedSubCat.trim().toLowerCase()
    const q = (searchQuery || '').trim().toLowerCase()

    return products.filter(p => {
      let matchCat = true
      const badgeUpper = (p.badge || '').trim().toUpperCase()
      const prodCatLower = (p.category || '').trim().toLowerCase()
      const prodSubCatLower = (p.subCategory || p.sub_category || '').trim().toLowerCase()

      if (catUpper === 'BESTSELLERS') {
        matchCat = badgeUpper.includes('BESTSELLER') || p.rating >= 4.7
      } else if (catUpper === 'NEW' || catUpper === 'NEW ARRIVALS') {
        matchCat = badgeUpper.includes('NEW') || badgeUpper === 'NEW' || badgeUpper === 'NEW COLOURS' || badgeUpper === 'NEW ARRIVAL'
      } else if (catUpper !== 'ALL') {
        // Matches if product's category matches, or if product's subcategory equals selected category
        matchCat =
          prodCatLower === selCatLower ||
          prodSubCatLower === selCatLower ||
          prodCatLower.includes(selCatLower) ||
          selCatLower.includes(prodCatLower)
      }

      let matchSub = true
      if (selSubCatUpper !== 'ALL') {
        // Check exact match, or if subcategory contains it, or if product subcategory equals selected category
        matchSub =
          prodSubCatLower === selSubCatLower ||
          prodSubCatLower.includes(selSubCatLower) ||
          selSubCatLower.includes(prodSubCatLower)
      }

      let matchSearch = true
      if (q) {
        matchSearch =
          (p.name || '').toLowerCase().includes(q) ||
          prodCatLower.includes(q) ||
          prodSubCatLower.includes(q) ||
          (p.description || '').toLowerCase().includes(q)
      }

      return matchCat && matchSub && matchSearch
    })
  }, [products, selectedCat, selectedSubCat, searchQuery])

  // Fallback: If subcategory is selected but yields 0 results, fall back to all items for that category
  let list = filteredList
  if (list.length === 0 && selectedSubCat.trim().toUpperCase() !== 'ALL') {
    const selCatLower = selectedCat.trim().toLowerCase()
    const catUpper = selectedCat.trim().toUpperCase()
    const categoryOnlyList = products.filter(p => {
      const prodCatLower = (p.category || '').trim().toLowerCase()
      const prodSubCatLower = (p.subCategory || p.sub_category || '').trim().toLowerCase()
      if (catUpper === 'ALL') return true
      if (catUpper === 'BESTSELLERS') return (p.badge || '').toUpperCase().includes('BESTSELLER') || p.rating >= 4.7
      if (catUpper === 'NEW' || catUpper === 'NEW ARRIVALS') return (p.badge || '').toUpperCase().includes('NEW')
      return (
        prodCatLower === selCatLower ||
        prodSubCatLower === selCatLower ||
        prodCatLower.includes(selCatLower) ||
        selCatLower.includes(prodCatLower)
      )
    })
    if (categoryOnlyList.length > 0) {
      list = categoryOnlyList
    }
  }

  if (sort === 'price-asc') list.sort((a, b) => a.price - b.price)
  if (sort === 'price-desc') list.sort((a, b) => b.price - a.price)
  if (sort === 'rating') list.sort((a, b) => b.rating - a.rating)

  return (
    <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-12">
      <div className="mb-10">
        {/* Breadcrumb Header */}
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold uppercase tracking-wider mb-3">
          <span className="text-zinc-500 bg-zinc-100 px-3 py-1 rounded-full">STORE</span>
          <span className="text-zinc-300">›</span>
          <span className="text-zinc-950 bg-zinc-200/70 px-3 py-1 rounded-full font-black">{selectedCat}</span>
          {selectedSubCat !== 'ALL' && (
            <>
              <span className="text-zinc-300">›</span>
              <span className="text-purple-900 bg-purple-50 border border-purple-200 px-3 py-1 rounded-full font-bold">
                {selectedSubCat}
              </span>
            </>
          )}
        </div>

        <h1 className="text-3xl md:text-5xl font-black tracking-tight mb-2 text-zinc-950 font-serif">
          {searchQuery
            ? `Search Results for "${searchQuery}"`
            : selectedSubCat !== 'ALL'
            ? `${selectedSubCat} (${selectedCat})`
            : selectedCat === 'ALL'
            ? 'All Activewear & Essentials'
            : `${selectedCat} Collection`}
        </h1>
        <p className="text-xs text-zinc-500 font-medium">
          Showing {list.length} performance pieces engineered for all-day comfort and movement.
        </p>
      </div>

      {/* Main Categories Row */}
      <div className="flex items-center justify-between border-y border-zinc-100 py-4 mb-4 gap-4 overflow-x-auto no-scrollbar">
        <div className="flex gap-2">
          {categoryTabs.map(c => {
            const isActive = selectedCat.toUpperCase() === c.toUpperCase()
            return (
              <button
                key={c}
                onClick={() => {
                  setSelectedCat(c)
                  setSelectedSubCat('ALL')
                }}
                className={`text-xs font-bold tracking-wider px-5 py-2.5 rounded-full transition-all duration-300 whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-zinc-950 text-white shadow-md shadow-zinc-900/20 scale-102'
                    : 'bg-zinc-100/90 text-zinc-700 hover:bg-zinc-200/90 hover:text-black'
                }`}
              >
                {c.toUpperCase()}
              </button>
            )
          })}
        </div>

        <select
          value={sort}
          onChange={e => setSort(e.target.value)}
          className="text-xs font-bold border border-zinc-200 rounded-full px-4 py-2.5 bg-white text-zinc-800 focus:outline-none focus:ring-2 focus:ring-black cursor-pointer shrink-0"
        >
          <option value="featured">SORT BY: FEATURED</option>
          <option value="price-asc">PRICE: LOW TO HIGH</option>
          <option value="price-desc">PRICE: HIGH TO LOW</option>
          <option value="rating">TOP RATED</option>
        </select>
      </div>

      {/* Subcategories Row (When available) */}
      {availableSubCategories.length > 0 && (
        <div className="flex items-center gap-2 mb-10 overflow-x-auto py-2 no-scrollbar">
          <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider shrink-0 mr-1">
            Subcategories:
          </span>
          <button
            onClick={() => setSelectedSubCat('ALL')}
            className={`text-xs font-semibold px-4 py-2 rounded-full border transition-all whitespace-nowrap cursor-pointer ${
              selectedSubCat === 'ALL'
                ? 'bg-purple-900 text-white border-purple-900 font-bold shadow-xs'
                : 'bg-zinc-50 border-zinc-200 text-zinc-700 hover:border-zinc-400'
            }`}
          >
            All Subcategories
          </button>
          {availableSubCategories.map(sc => (
            <button
              key={sc}
              onClick={() => setSelectedSubCat(sc)}
              className={`text-xs font-semibold px-4 py-2 rounded-full border transition-all whitespace-nowrap flex items-center gap-1.5 cursor-pointer ${
                selectedSubCat === sc
                  ? 'bg-purple-900 text-white border-purple-900 font-bold shadow-xs'
                  : 'bg-purple-50/70 border-purple-200/80 text-purple-900 hover:bg-purple-100'
              }`}
            >
              <span>↳</span>
              <span>{sc}</span>
            </button>
          ))}
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-20 text-gray-400 text-sm">
          No items found for category "{selectedCat}". Try switching category filters above.
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 md:gap-6">
          {list.map(p => (
            <ProductCard
              key={p.id}
              p={p}
              onAdd={onAdd}
              onBuyNow={onBuyNow}
              onView={onView}
              isWishlisted={wishlistIds?.includes(p.id)}
              onToggleWishlist={onToggleWishlist}
            />
          ))}
        </div>
      )}
    </div>
  )
}

// ─── Cart Page (Razorpay Payment Flow) ──────────────────────────────────────
function CartPage({
  cart,
  onRemove,
  onQtyChange,
  onClearCart,
  onPlaceOrder,
  onProcessPayment,
  onContinueShopping,
  onTrackOrder
}: {
  cart: CartItem[]
  onRemove: (id: number, size: string) => void
  onQtyChange: (id: number, size: string, qty: number) => void
  onClearCart: () => void
  onPlaceOrder: (
    items: any[],
    subtotal: number,
    discount: number,
    shipping: number,
    total: number,
    customerName?: string,
    customerEmail?: string,
    shippingAddress?: string,
    customerPhone?: string,
    postalCode?: string,
    city?: string,
    state?: string,
    paymentMode?: 'Prepaid' | 'COD',
    paymentId?: string,
    onTrackingSynced?: (trackingNumber: string) => void
  ) => Promise<string>
  onProcessPayment: (orderId: string, method: string, amount: number, realPaymentId?: string) => Promise<string>
  onContinueShopping: () => void
  onTrackOrder?: (order: DBOrder) => void
}) {
  const subtotal = cart.reduce((s, i) => s + i.product.price * i.qty, 0)
  const hasOutOfStockItem = cart.some(i => (i.product.stock ?? 100) <= 0)
  const [coupon, setCoupon] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<string | null>(null)
  const [couponMsg, setCouponMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [paymentMode, setPaymentMode] = useState<'online' | 'cod'>('online')

  const isTestOnlyCart = cart.length > 0 && cart.every(i => i.product.price <= 5 || (i.product.name || '').toLowerCase().includes('demo test'))
  const shipping = isTestOnlyCart || appliedCoupon === 'FREESHIP' || subtotal >= 999 ? 0 : 99

  // Customer Checkout Details (clean placeholders, persisted optionally in localStorage)
  const [custName, setCustName] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_name') || '' : ''))
  const [custEmail, setCustEmail] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_email') || '' : ''))
  const [custPhone, setCustPhone] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_phone') || '' : ''))
  const [custAddress, setCustAddress] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_address') || '' : ''))
  const [custCity, setCustCity] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_city') || '' : ''))
  const [custState, setCustState] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_state') || '' : ''))
  const [custPincode, setCustPincode] = useState(() => (typeof window !== 'undefined' ? localStorage.getItem('arovia_cust_pincode') || '' : ''))
  const [formError, setFormError] = useState('')
  const [isProcessingCheckout, setIsProcessingCheckout] = useState(false)

  const [razorpayOpen, setRazorpayOpen] = useState(false)
  const [checkoutRefId, setCheckoutRefId] = useState<string>('')
  const [completedOrder, setCompletedOrder] = useState<DBOrder | null>(null)

  const discount = useMemo(() => {
    if (!appliedCoupon) return 0
    if (appliedCoupon === 'AROVIA150') return subtotal >= 1500 ? 150 : Math.round(subtotal * 0.08)
    if (appliedCoupon === 'WELCOME10' || appliedCoupon === 'SAVE10') return Math.round(subtotal * 0.1)
    if (appliedCoupon === 'FIT20') return Math.round(subtotal * 0.2)
    return 0
  }, [appliedCoupon, subtotal])

  const total = Math.max(0, subtotal - discount + shipping)

  const handleApplyCoupon = () => {
    const code = coupon.trim().toUpperCase()
    if (!code) {
      setCouponMsg({ ok: false, text: 'Enter a promo code first.' })
      return
    }
    if (code === 'AROVIA150') {
      setAppliedCoupon(code)
      setCouponMsg({ ok: true, text: subtotal >= 1500 ? '✓ AROVIA150 applied: ₹150 OFF!' : '✓ AROVIA150 applied: 8% OFF!' })
    } else if (code === 'WELCOME10' || code === 'SAVE10') {
      setAppliedCoupon(code)
      setCouponMsg({ ok: true, text: `✓ ${code} applied: 10% OFF!` })
    } else if (code === 'FIT20') {
      if (subtotal < 1999) {
        setCouponMsg({ ok: false, text: 'FIT20 requires a minimum order of ₹1,999.' })
        return
      }
      setAppliedCoupon(code)
      setCouponMsg({ ok: true, text: '✓ FIT20 applied: 20% OFF!' })
    } else if (code === 'FREESHIP') {
      setAppliedCoupon(code)
      setCouponMsg({ ok: true, text: '✓ FREESHIP applied: Free Express Delivery!' })
    } else {
      setCouponMsg({ ok: false, text: `Code "${code}" is invalid. Try AROVIA150 or WELCOME10.` })
    }
  }

  const showCheckoutError = (msg: string) => {
    setFormError(msg)
    if (typeof document !== 'undefined') {
      document.getElementById('checkout-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
  }

  const handleStartCheckout = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isProcessingCheckout) return
    if (hasOutOfStockItem) {
      showCheckoutError('One or more items in your bag are Out of Stock. Please remove them to continue.')
      return
    }
    if (!custName.trim() || !custEmail.trim() || !custAddress.trim() || !custCity.trim() || !custState.trim()) {
      showCheckoutError('Please fill in all mandatory delivery address fields (Name, Email, Address, City, State).')
      return
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(custEmail.trim())) {
      showCheckoutError('Please enter a valid email address.')
      return
    }
    if (!/^\d{10}$/.test(custPhone.trim())) {
      showCheckoutError('Please enter a valid 10-digit mobile number.')
      return
    }
    if (!/^\d{6}$/.test(custPincode.trim())) {
      showCheckoutError('Please enter a valid 6-digit Indian PIN code.')
      return
    }
    setFormError('')
    try {
      localStorage.setItem('arovia_cust_name', custName.trim())
      localStorage.setItem('arovia_cust_email', custEmail.trim())
      localStorage.setItem('arovia_cust_phone', custPhone.trim())
      localStorage.setItem('arovia_cust_address', custAddress.trim())
      localStorage.setItem('arovia_cust_city', custCity.trim())
      localStorage.setItem('arovia_cust_state', custState.trim())
      localStorage.setItem('arovia_cust_pincode', custPincode.trim())
    } catch {}
    const refId = generateCustomerOrderNumber(custName)
    setCheckoutRefId(refId)

    if (paymentMode === 'cod') {
      await handlePaymentSuccess('cod', 'cod_' + Date.now(), refId)
      return
    }

    setIsProcessingCheckout(true)
    try {
      const [scriptLoaded, serverOrder] = await Promise.all([
        loadRazorpayCheckoutScript(),
        createRazorpayServerOrder({
          amount_inr: Math.max(1, total),
          receipt: refId,
          customer_name: custName.trim(),
          customer_email: custEmail.trim(),
          customer_phone: custPhone.trim()
        })
      ])

      const RazorpayCtor = typeof window !== 'undefined' ? (window as any).Razorpay : null
      if (scriptLoaded && RazorpayCtor) {
        const options: any = {
          key: serverOrder.key_id || RAZORPAY_KEY_ID,
          amount: serverOrder.amount || Math.round(Math.max(1, total) * 100),
          currency: 'INR',
          name: 'Arovia Fit',
          description: `Order #${refId} (${cart.reduce((a, b) => a + b.qty, 0)} items)`,
          prefill: {
            name: custName.trim(),
            email: custEmail.trim(),
            contact: custPhone.trim()
          },
          notes: {
            order_number: refId,
            address: `${custAddress.trim()}, ${custCity.trim()}, ${custState.trim()} - ${custPincode.trim()}`
          },
          theme: { color: '#0c2340' },
          handler: async (response: any) => {
            const verified = await verifyRazorpayServerPayment({
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_signature: response.razorpay_signature
            })
            await handlePaymentSuccess(verified.method || 'razorpay', response.razorpay_payment_id, refId)
          },
          modal: {
            ondismiss: () => {
              setIsProcessingCheckout(false)
            }
          }
        }
        if (serverOrder.ok && serverOrder.order_id) {
          options.order_id = serverOrder.order_id
        }
        const rzp = new RazorpayCtor(options)
        rzp.on('payment.failed', (resp: any) => {
          setIsProcessingCheckout(false)
          setFormError(resp?.error?.description || 'Payment failed. Please try again or use Cash on Delivery.')
        })
        rzp.open()
        return
      }
    } catch (err) {
      console.error('Razorpay init fallback:', err)
    }

    // Fallback to in-app checkout modal only if Razorpay script is blocked/offline
    setIsProcessingCheckout(false)
    setRazorpayOpen(true)
  }

  const handlePaymentSuccess = async (method: string, realPaymentId?: string, orderRefOverride?: string) => {
    setIsProcessingCheckout(true)
    const activeOrderRef = orderRefOverride || checkoutRefId || generateCustomerOrderNumber(custName)
    const itemsSnapshot = cart.map((c, idx) => ({
      ...(idx === 0 ? { orderNumber: activeOrderRef } : {}),
      productId: c.product.id,
      name: c.product.name,
      price: c.product.price,
      size: c.size,
      color: c.color,
      qty: c.qty,
      product: {
        id: c.product.id,
        name: c.product.name,
        price: c.product.price,
        mrp: c.product.mrp,
        imgId: c.product.imgId,
        category: c.product.category,
        subCategory: c.product.subCategory || ''
      }
    }))
    const baseReceipt: DBOrder = {
      id: activeOrderRef,
      session_id: 'session',
      items: itemsSnapshot,
      subtotal,
      discount,
      shipping,
      total,
      status: 'Processing',
      payment_status: method === 'cod' ? 'COD' : 'Paid',
      payment_id: realPaymentId || 'Confirming...',
      tracking_number: 'Syncing with BlitzShipz...',
      customer_name: custName.trim(),
      customer_email: custEmail.trim(),
      customer_phone: custPhone.trim(),
      shipping_address: custAddress.trim(),
      city: custCity.trim(),
      state: custState.trim(),
      postal_code: custPincode.trim(),
      created_at: new Date().toISOString()
    }
    // Set receipt synchronously FIRST so clearing cart never flashes "Your Bag is Empty"
    setCompletedOrder(baseReceipt)
    setRazorpayOpen(false)
    onClearCart()

    try {
      const orderId = await onPlaceOrder(
        itemsSnapshot,
        subtotal,
        discount,
        shipping,
        total,
        custName.trim(),
        custEmail.trim(),
        custAddress.trim(),
        custPhone.trim(),
        custPincode.trim(),
        custCity.trim(),
        custState.trim(),
        method === 'cod' ? 'COD' : 'Prepaid',
        realPaymentId,
        (syncedTracking) => {
          setCompletedOrder(prev => prev ? { ...prev, tracking_number: syncedTracking } : prev)
        }
      )
      const payId = await onProcessPayment(orderId, method, total, realPaymentId)
      setCompletedOrder(prev => prev ? { ...prev, id: orderId, payment_id: payId } : prev)
    } catch (err) {
      console.error('Order sync note:', err)
    } finally {
      setIsProcessingCheckout(false)
    }
  }

  if (completedOrder) {
    return (
      <OrderInvoiceReceipt
        order={completedOrder}
        onContinueShopping={onContinueShopping}
        onTrackOrder={onTrackOrder}
      />
    )
  }

  if (cart.length === 0) {
    return (
      <div className="max-w-md mx-auto my-24 text-center px-4">
        <div className="w-16 h-16 rounded-full bg-gray-100 flex items-center justify-center mx-auto text-2xl mb-4">
          🛍
        </div>
        <h2 className="text-xl font-bold mb-2">Your Bag is Empty</h2>
        <p className="text-xs text-gray-500 mb-6">Looks like you haven&apos;t added any items to your bag yet.</p>
        <button
          onClick={onContinueShopping}
          className="bg-black text-white text-xs font-bold tracking-[0.15em] px-8 py-3.5 hover:bg-gray-800 transition-colors cursor-pointer"
        >
          EXPLORE NEW ARRIVALS
        </button>
      </div>
    )
  }

  return (
    <div className="max-w-screen-xl mx-auto px-4 md:px-6 py-10">
      <h1 className="text-2xl md:text-3xl font-black tracking-tight mb-8">Checkout & Shopping Bag</h1>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-10">
        {/* Left: Items + Delivery Address Form */}
        <div className="lg:col-span-2 space-y-8">
          {/* Cart items */}
          <div className="border border-gray-200 rounded-lg p-6 divide-y divide-gray-100 bg-white">
            <h3 className="font-bold text-sm mb-4">Your Items ({cart.reduce((a, b) => a + b.qty, 0)})</h3>
            {cart.map((item, idx) => {
              const maxStock = item.product.stock ?? 100
              const itemOos = maxStock <= 0
              return (
                <div key={`${item.product.id}-${item.size}-${idx}`} className="py-4 flex gap-4">
                  <img src={img(item.product.imgId, 100, 140)} alt={item.product.name} className={`w-16 h-22 object-cover bg-gray-100 rounded-xs ${itemOos ? 'grayscale opacity-60' : ''}`} />
                  <div className="flex-1 flex flex-col justify-between">
                    <div>
                      <div className="flex justify-between">
                        <h4 className="font-bold text-sm">{item.product.name}</h4>
                        <button onClick={() => onRemove(item.product.id, item.size)} className="text-gray-400 hover:text-black text-xs cursor-pointer">✕</button>
                      </div>
                      <p className="text-xs text-gray-500">Size: <span className="font-semibold text-black">{item.size}</span></p>
                      <p className="text-xs font-black mt-1">₹{item.product.price.toLocaleString()}</p>
                      {itemOos && (
                        <p className="text-xs text-red-600 font-bold mt-1">🔒 Out of Stock — Remove to proceed with checkout</p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 mt-2">
                      <div className="flex items-center border border-gray-200">
                        <button onClick={() => onQtyChange(item.product.id, item.size, item.qty - 1)} className="px-2 py-0.5 text-xs hover:bg-gray-100 cursor-pointer">-</button>
                        <span className="px-2 text-xs font-medium">{item.qty}</span>
                        <button
                          disabled={itemOos || item.qty >= maxStock}
                          onClick={() => onQtyChange(item.product.id, item.size, Math.min(maxStock, item.qty + 1))}
                          className="px-2 py-0.5 text-xs hover:bg-gray-100 disabled:opacity-40 cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                      {!itemOos && maxStock <= 10 && (
                        <span className="text-[11px] text-amber-700 font-semibold">Only {maxStock} available</span>
                      )}
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Delivery Details Form */}
          <form id="checkout-form" noValidate onSubmit={handleStartCheckout} className="border border-gray-200 rounded-lg p-6 bg-white space-y-4">
            <h3 className="font-bold text-sm border-b border-gray-100 pb-3">Delivery & Shipping Address</h3>

            {formError && (
              <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded border border-red-200 font-medium">
                {formError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Full Name *</label>
                <input
                  type="text"
                  required
                  placeholder="Enter your full name"
                  value={custName}
                  onChange={e => setCustName(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">Email Address *</label>
                <input
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={custEmail}
                  onChange={e => setCustEmail(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">Mobile Phone (10 digits) *</label>
                <input
                  type="tel"
                  maxLength={10}
                  required
                  placeholder="9876543210"
                  value={custPhone}
                  onChange={e => setCustPhone(e.target.value.replace(/\D/g, '').slice(0, 10))}
                  className="w-full border border-gray-300 rounded px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">PIN Code (6 digits) *</label>
                <input
                  type="text"
                  maxLength={6}
                  required
                  placeholder="110001"
                  value={custPincode}
                  onChange={e => setCustPincode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  className="w-full border border-gray-300 rounded px-3 py-2 font-mono"
                />
              </div>
            </div>

            <div className="text-xs">
              <label className="font-semibold block mb-1">Street Address / House No. *</label>
              <input
                type="text"
                required
                placeholder="House / Flat No., Street, Landmark"
                value={custAddress}
                onChange={e => setCustAddress(e.target.value)}
                className="w-full border border-gray-300 rounded px-3 py-2"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div>
                <label className="font-semibold block mb-1">City *</label>
                <input
                  type="text"
                  required
                  placeholder="City"
                  value={custCity}
                  onChange={e => setCustCity(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                />
              </div>
              <div>
                <label className="font-semibold block mb-1">State *</label>
                <input
                  type="text"
                  required
                  placeholder="State"
                  value={custState}
                  onChange={e => setCustState(e.target.value)}
                  className="w-full border border-gray-300 rounded px-3 py-2"
                />
              </div>
            </div>
          </form>
        </div>

        {/* Right: Order Summary */}
        <div className="space-y-6">
          <div className="border border-gray-200 rounded-lg p-6 bg-white space-y-4">
            <h3 className="font-bold text-sm border-b border-gray-100 pb-3">Order Summary</h3>

            {/* Coupon input */}
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Promo Code (AROVIA150)"
                value={coupon}
                onChange={e => setCoupon(e.target.value.toUpperCase())}
                className="text-xs border border-gray-300 rounded px-3 py-2 flex-1 font-mono uppercase"
              />
              {appliedCoupon ? (
                <button
                  type="button"
                  onClick={() => {
                    setAppliedCoupon(null)
                    setCoupon('')
                    setCouponMsg(null)
                  }}
                  className="bg-red-50 text-red-700 border border-red-200 text-xs font-bold px-3 py-2 rounded hover:bg-red-100 cursor-pointer"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleApplyCoupon}
                  className="bg-gray-100 text-black text-xs font-bold px-3 py-2 rounded hover:bg-black hover:text-white cursor-pointer"
                >
                  Apply
                </button>
              )}
            </div>
            {couponMsg && (
              <p className={`text-[11px] font-semibold ${couponMsg.ok ? 'text-green-700' : 'text-red-600'}`}>
                {couponMsg.text}
              </p>
            )}

            <div className="space-y-2 text-xs pt-2">
              <div className="flex justify-between text-gray-600">
                <span>Subtotal</span>
                <span>₹{subtotal.toLocaleString()}</span>
              </div>
              {discount > 0 && (
                <div className="flex justify-between text-green-700">
                  <span>Coupon Discount ({appliedCoupon})</span>
                  <span>-₹{discount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-gray-600">
                <span>Shipping</span>
                <span>{shipping === 0 ? <span className="text-green-700 font-bold">FREE</span> : `₹${shipping}`}</span>
              </div>
              <div className="flex justify-between text-sm font-black border-t border-gray-200 pt-3 text-black">
                <span>Total Amount</span>
                <span>₹{total.toLocaleString()}</span>
              </div>
            </div>

            {/* Payment Method Selector */}
            <div className="grid grid-cols-2 gap-2 text-xs pt-1">
              <button
                type="button"
                onClick={() => setPaymentMode('online')}
                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                  paymentMode === 'online'
                    ? 'border-[#0c2340] bg-blue-50/70 text-[#0c2340] font-bold'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300'
                }`}
              >
                <div>💳 Pay Online</div>
                <div className="text-[10px] font-normal text-gray-500">UPI • Card • Netbanking</div>
              </button>
              <button
                type="button"
                onClick={() => setPaymentMode('cod')}
                className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer ${
                  paymentMode === 'cod'
                    ? 'border-black bg-amber-50 text-black font-bold'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300'
                }`}
              >
                <div>📦 Cash on Delivery</div>
                <div className="text-[10px] font-normal text-gray-500">Pay at doorstep</div>
              </button>
            </div>

            {formError && (
              <p className="text-xs text-red-600 bg-red-50 p-2.5 rounded border border-red-200 font-medium">
                {formError}
              </p>
            )}

            <button
              type="submit"
              form="checkout-form"
              disabled={hasOutOfStockItem || isProcessingCheckout}
              className="w-full bg-[#0c2340] hover:bg-[#07192e] text-white text-xs font-bold tracking-[0.15em] py-4 rounded transition-colors shadow-md flex items-center justify-center gap-2 disabled:bg-zinc-300 disabled:text-zinc-500 disabled:cursor-not-allowed cursor-pointer"
            >
              <span>
                {hasOutOfStockItem
                  ? 'REMOVE OUT OF STOCK ITEMS'
                  : isProcessingCheckout
                  ? 'OPENING RAZORPAY...'
                  : paymentMode === 'cod'
                  ? `PLACE COD ORDER (₹${total.toLocaleString()})`
                  : `PAY ₹${total.toLocaleString()} VIA RAZORPAY`}
              </span>
              <span>🔒</span>
            </button>

            <div className="text-[10px] text-gray-400 text-center space-y-1 pt-2">
              <p>🔒 256-Bit Bank-Grade Encryption</p>
              <p>UPI • Credit/Debit Cards • Netbanking • COD</p>
            </div>
          </div>
        </div>
      </div>

      <RazorpayModal
        open={razorpayOpen}
        onClose={() => setRazorpayOpen(false)}
        amount={total}
        orderId={checkoutRefId}
        customerName={custName}
        customerEmail={custEmail}
        customerPhone={custPhone}
        onPaymentSuccess={handlePaymentSuccess}
      />
    </div>
  )
}

// ─── Footer ───────────────────────────────────────────────────────────────────
function Footer({
  onPageChange,
  onCategorySelect,
  onOpenInfo,
  onOpenSizeGuide,
  onRequestAdmin,
  onShowToast
}: {
  onPageChange: (p: Page) => void
  onCategorySelect?: (c: string) => void
  onOpenInfo?: (type: InfoModalType) => void
  onOpenSizeGuide?: () => void
  onRequestAdmin?: () => void
  onShowToast?: (msg: string) => void
}) {
  const [email, setEmail] = useState('')

  const handleSubscribe = (e: React.FormEvent) => {
    e.preventDefault()
    if (!email || !email.includes('@')) {
      onShowToast?.('Please enter a valid email address.')
      return
    }
    try {
      const subs = JSON.parse(localStorage.getItem('arovia_subscribers') || '[]')
      if (!subs.includes(email)) {
        subs.push(email)
        localStorage.setItem('arovia_subscribers', JSON.stringify(subs))
      }
    } catch (err) {}
    setEmail('')
    onShowToast?.('🎉 Subscribed! Use code WELCOME10 for 10% off your order.')
  }

  return (
    <footer className="bg-zinc-950 text-white pt-20 pb-14 border-t border-zinc-900 mt-24 relative overflow-hidden print:hidden">
      {/* Subtle top hairline highlight */}
      <div className="absolute top-0 inset-x-0 h-[1px] bg-gradient-to-r from-transparent via-zinc-700 to-transparent" />

      <div className="max-w-screen-xl mx-auto px-4 md:px-6">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between pb-10 mb-12 border-b border-zinc-900 gap-6">
          <div className="flex items-center gap-4">
            <div className="bg-white rounded-2xl p-2 shadow-lg ring-1 ring-white/10">
              <img src="/arovia-logo.png" alt="Arovia Fit" className="h-10 w-auto object-contain" />
            </div>
            <div>
              <p className="text-base font-black tracking-widest text-white font-serif">AROVIA FIT</p>
              <p className="text-[10px] tracking-[0.25em] text-zinc-400 uppercase font-bold">Luxury Activewear • India</p>
            </div>
          </div>
          <p className="text-xs text-zinc-400 max-w-md font-light leading-relaxed">
            Engineered with high-performance 4-way Italian stretch knit. Designed for second-skin comfort, structural sculpting, and limitless movement.
          </p>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-10 mb-14">
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase mb-5">COLLECTIONS</p>
            <ul className="space-y-2.5 text-xs text-zinc-400 font-normal">
              <li><button onClick={() => onCategorySelect ? onCategorySelect('Bottoms') : onPageChange('collection')} className="hover:text-white transition-colors text-left cursor-pointer">All Bottoms & Leggings</button></li>
              <li><button onClick={() => onCategorySelect ? onCategorySelect('Sports Bras') : onPageChange('collection')} className="hover:text-white transition-colors text-left cursor-pointer">Sports Bras & Tops</button></li>
              <li><button onClick={() => onCategorySelect ? onCategorySelect('GYM TSHIRTS WITH SHORTS') : onPageChange('collection')} className="hover:text-white transition-colors text-left cursor-pointer">Gym Shorts & Sets</button></li>
              <li><button onClick={() => onCategorySelect ? onCategorySelect('JUMP SUITS') : onPageChange('collection')} className="hover:text-white transition-colors text-left cursor-pointer">All-In-One Jumpsuits</button></li>
              <li><button onClick={() => onCategorySelect ? onCategorySelect('Bestsellers') : onPageChange('collection')} className="hover:text-white transition-colors text-left cursor-pointer">Bestsellers Edit</button></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase mb-5">CLIENT SERVICES</p>
            <ul className="space-y-2.5 text-xs text-zinc-400 font-normal">
              <li><button onClick={() => onOpenInfo?.('returns')} className="hover:text-white transition-colors text-left cursor-pointer">7-Day Doorstep Returns</button></li>
              <li><button onClick={() => onOpenInfo?.('shipping')} className="hover:text-white transition-colors text-left cursor-pointer">Express Air Shipping</button></li>
              <li><button onClick={() => onOpenSizeGuide ? onOpenSizeGuide() : onOpenInfo?.('fabric')} className="hover:text-white transition-colors text-left cursor-pointer">Interactive Size Guide</button></li>
              <li><button onClick={() => onOpenInfo?.('contact')} className="hover:text-white transition-colors text-left cursor-pointer">Concierge Support</button></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase mb-5">MAISON AROVIA</p>
            <ul className="space-y-2.5 text-xs text-zinc-400 font-normal">
              <li><button onClick={() => onOpenInfo?.('story')} className="hover:text-white transition-colors text-left cursor-pointer">Brand Heritage</button></li>
              <li><button onClick={() => onOpenInfo?.('fabric')} className="hover:text-white transition-colors text-left cursor-pointer">Fabric Innovation Lab</button></li>
              <li><button onClick={() => onOpenInfo?.('sustainability')} className="hover:text-white transition-colors text-left cursor-pointer">Ethical Sourcing</button></li>
              <li><button onClick={() => onRequestAdmin ? onRequestAdmin() : onPageChange('admin')} className="text-zinc-500 hover:text-zinc-300 text-left text-[11px] font-mono cursor-pointer">⚙ Admin Portal</button></li>
            </ul>
          </div>
          <div>
            <p className="text-xs font-bold tracking-[0.2em] text-zinc-400 uppercase mb-5">EXCLUSIVE ACCESS</p>
            <p className="text-xs text-zinc-400 mb-4 font-light">Join the Arovia Circle for private drop access and 10% off your first order.</p>
            <form onSubmit={handleSubscribe} className="relative flex items-center">
              <input
                type="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                placeholder="Enter your email"
                className="w-full bg-zinc-900/90 text-xs px-5 py-3.5 pr-20 rounded-full border border-zinc-800 text-white placeholder-zinc-500 focus:outline-none focus:ring-2 focus:ring-white/20"
                required
              />
              <button
                type="submit"
                className="absolute right-1.5 bg-white text-zinc-950 text-xs font-bold px-5 py-2.5 rounded-full hover:bg-zinc-200 transition-colors cursor-pointer"
              >
                JOIN
              </button>
            </form>
            <p className="text-[10px] text-zinc-500 mt-2.5">Use code <span className="font-mono text-zinc-300 font-bold">WELCOME10</span> at checkout.</p>
          </div>
        </div>

        {/* Trust & Payment Badges Bar */}
        <div className="border-t border-zinc-900 pt-8 pb-4 flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-500">
          <div className="flex flex-wrap items-center gap-3">
            <span className="text-[11px] font-bold text-zinc-400 uppercase tracking-wider">SECURE CHECKOUT:</span>
            <span className="bg-zinc-900 border border-zinc-800 px-3 py-1 rounded-full text-[10px] font-semibold text-zinc-300">UPI / GPay / PhonePe</span>
            <span className="bg-zinc-900 border border-zinc-800 px-3 py-1 rounded-full text-[10px] font-semibold text-zinc-300">Razorpay Verified</span>
            <span className="bg-zinc-900 border border-zinc-800 px-3 py-1 rounded-full text-[10px] font-semibold text-zinc-300">256-Bit SSL Encryption</span>
            <span className="bg-zinc-900 border border-zinc-800 px-3 py-1 rounded-full text-[10px] font-semibold text-zinc-300">Cash on Delivery</span>
          </div>
          <div className="text-[11px] font-medium text-zinc-400">
            🇮🇳 100% Handcrafted & Tested in India
          </div>
        </div>

        <div className="border-t border-zinc-900/60 pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-[11px] text-zinc-500">
          <p>© 2026 AROVIA FIT INDIA PVT. LTD. ALL RIGHTS RESERVED.</p>
          <div className="flex gap-6">
            <button onClick={() => onOpenInfo?.('privacy')} className="hover:text-white transition-colors cursor-pointer">Privacy Policy</button>
            <button onClick={() => onOpenInfo?.('terms')} className="hover:text-white transition-colors cursor-pointer">Terms of Service</button>
            <button onClick={() => onOpenInfo?.('refund')} className="hover:text-white transition-colors cursor-pointer">Refund Policy</button>
          </div>
        </div>
      </div>
    </footer>
  )
}

// ─── Main Application Shell ──────────────────────────────────────────────────
export default function App() {
  const getInitialPage = (): Page => {
    if (typeof window === 'undefined') return 'home'
    const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase()
    const path = window.location.pathname.replace(/^\//, '').toLowerCase()
    const params = new URLSearchParams(window.location.search)
    const p = params.get('page')?.toLowerCase()

    if (hash === 'admin' || path === 'admin' || p === 'admin') {
      const isAuthed = sessionStorage.getItem('arovia_admin_auth') === 'true'
      if (isAuthed) return 'admin'
      return 'home'
    }
    if (hash === 'cart' || path === 'cart' || p === 'cart') return 'cart'
    if (hash === 'collection' || path === 'collection' || p === 'collection') return 'collection'
    if (hash === 'pdp' || path === 'pdp' || p === 'pdp') return 'pdp'
    return 'home'
  }

  const [page, setPage] = useState<Page>(getInitialPage)
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL')
  const [activeSearchQuery, setActiveSearchQuery] = useState<string>('')
  const [cartOpen, setCartOpen] = useState(false)
  const [wishlistOpen, setWishlistOpen] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [trackModalOpen, setTrackModalOpen] = useState(false)
  const [trackInitialOrder, setTrackInitialOrder] = useState<DBOrder | undefined>(undefined)
  const [adminAuthModalOpen, setAdminAuthModalOpen] = useState(false)
  const [infoModalType, setInfoModalType] = useState<InfoModalType | null>(null)
  const [globalSizeGuideOpen, setGlobalSizeGuideOpen] = useState(false)

  const showToast = (msg: string) => {
    setToastMsg(msg)
    setTimeout(() => {
      setToastMsg(null)
    }, 3000)
  }

  const handleOpenTracker = (order?: DBOrder) => {
    setTrackInitialOrder(order)
    setTrackModalOpen(true)
  }

  // Realtime Supabase Backend Hook
  const {
    products: dbProducts,
    categories,
    reviews: dbReviews,
    cartItems: dbCartItems,
    wishlistIds,
    orders,
    payments,
    activityLog,
    isConnected,
    isConfigured,
    lastRealtimeEvent,
    syncError,
    addReview,
    deleteReview,
    syncCartItem,
    clearCart,
    toggleWishlist,
    placeOrder,
    processRazorpayPayment,
    updateOrderStatus,
    deleteOrder,
    refundOrder,
    saveProduct,
    pushAllProductsToDB,
    deleteProduct,
    updateProductStock,
    bulkAdjustStock,
    bulkSaveProducts,
    bulkUpdateCategory,
    bulkUpdateStock,
    bulkUpdateBadge,
    bulkUpdatePrice,
    bulkDeleteProducts,
    bulkAttachImages,
    bulkSaveCategories,
    addCategory,
    updateCategory,
    deleteCategory,
    addSubCategory,
    deleteSubCategory,
    refreshData,
    bookOrderWithBlitzship,
    simulateRealtimeOrder
  } = useRealtimeBackend(ALL_PRODUCTS, REVIEWS)

  const productsList: Product[] = useMemo(() => {
    return dbProducts.map(p => ({
      id: p.id,
      name: p.name,
      price: p.price,
      mrp: p.mrp,
      rating: p.rating,
      reviews: p.reviews,
      badge: p.badge,
      imgId: p.imgId,
      images: p.images || [p.imgId],
      colors: p.colors,
      colorVariants: p.colorVariants,
      sizes: getProductSizes(p),
      category: p.category,
      subCategory: p.subCategory || p.sub_category || '',
      sub_category: p.subCategory || p.sub_category || '',
      description: p.description,
      stock: p.stock
    }))
  }, [dbProducts])

  const cart: CartItem[] = useMemo(() => {
    return dbCartItems.map(item => {
      const p = productsList.find(prod => Number(prod.id) === Number(item.productId)) || {
        id: item.productId,
        name: 'Activewear Product',
        price: 999,
        mrp: 1999,
        rating: 4.8,
        reviews: 100,
        badge: '',
        imgId: '',
        colors: [item.color || '#111'],
        category: 'Bottoms',
        stock: 100
      }
      return {
        product: p,
        size: item.size,
        color: item.color,
        qty: item.qty
      }
    })
  }, [dbCartItems, productsList])

  const wishlistProducts = useMemo(() => {
    return productsList.filter(p => wishlistIds.includes(p.id))
  }, [productsList, wishlistIds])

  const handleAddToCart = (p: Product, size?: string, color = p.colors[0] || '#111') => {
    if ((p.stock ?? 100) <= 0) {
      showToast(`🔒 "${p.name}" is currently Out of Stock`)
      return
    }
    const pSizes = getProductSizes(p)
    const resolvedSize = size || (pSizes.includes('M') ? 'M' : (pSizes[0] || 'M'))
    const existing = cart.find(i => Number(i.product.id) === Number(p.id) && i.size === resolvedSize)
    const maxStock = p.stock ?? 100
    const nextQty = existing ? Math.min(maxStock, existing.qty + 1) : 1
    if (existing && existing.qty >= maxStock) {
      showToast(`Maximum available stock (${maxStock}) already in bag`)
      setCartOpen(true)
      return
    }
    syncCartItem(p.id, resolvedSize, color, nextQty)
    showToast(`Added "${p.name}" (${resolvedSize}) to your bag`)
    setCartOpen(true)
  }

  // ─── URL Deep Linking & History Navigation (runs ONLY on mount & browser history) ──
  useEffect(() => {
    const parseUrl = () => {
      if (typeof window === 'undefined') return
      const hash = window.location.hash.replace(/^#\/?/, '').toLowerCase()
      const path = window.location.pathname.replace(/^\//, '').toLowerCase()
      const params = new URLSearchParams(window.location.search)
      const p = (params.get('page') || '').toLowerCase()
      const prodId = params.get('id')
      const cat = params.get('category')
      const q = params.get('q')

      const isAdmin = hash === 'admin' || path === 'admin' || p === 'admin'
      if (isAdmin) {
        const isAuthed = sessionStorage.getItem('arovia_admin_auth') === 'true'
        if (isAuthed) {
          setPage('admin')
        } else {
          setPage('home')
          setAdminAuthModalOpen(true)
        }
      } else if (hash === 'cart' || path === 'cart' || p === 'cart') {
        setPage('cart')
      } else if (hash === 'collection' || path === 'collection' || p === 'collection') {
        setPage('collection')
      } else if (hash === 'pdp' || path === 'pdp' || p === 'pdp' || prodId) {
        setPage('pdp')
      } else {
        setPage('home')
      }

      if (cat) {
        setSelectedCategory(decodeURIComponent(cat))
      } else {
        setSelectedCategory('ALL')
      }
      if (q) {
        setActiveSearchQuery(decodeURIComponent(q))
      } else {
        setActiveSearchQuery('')
      }
    }

    parseUrl()
    window.addEventListener('popstate', parseUrl)
    window.addEventListener('hashchange', parseUrl)
    return () => {
      window.removeEventListener('popstate', parseUrl)
      window.removeEventListener('hashchange', parseUrl)
    }
  }, [])

  // Keep selectedProduct synced when productsList updates without ever overriding active page/checkout
  useEffect(() => {
    if (typeof window === 'undefined' || productsList.length === 0) return
    const params = new URLSearchParams(window.location.search)
    const prodId = params.get('id')
    if (selectedProduct) {
      const updated = productsList.find(pr => Number(pr.id) === Number(selectedProduct.id))
      if (updated && updated !== selectedProduct) {
        setSelectedProduct(updated)
      }
    } else if (prodId) {
      const found = productsList.find(pr => Number(pr.id) === Number(prodId))
      if (found) setSelectedProduct(found)
    }
  }, [productsList, selectedProduct])

  const navigateTo = (targetPage: Page, opts?: { productId?: number; category?: string; search?: string }) => {
    if (targetPage === 'admin') {
      const isAuthed = typeof window !== 'undefined' && sessionStorage.getItem('arovia_admin_auth') === 'true'
      if (!isAuthed) {
        setAdminAuthModalOpen(true)
        return
      }
    }
    const isPageSwitch = page !== targetPage
    setPage(targetPage)
    if (opts?.productId !== undefined) {
      const prod = productsList.find(p => Number(p.id) === Number(opts.productId))
      if (prod) setSelectedProduct(prod)
    }
    if (opts?.category !== undefined) {
      setSelectedCategory(opts.category)
    } else {
      setSelectedCategory('ALL')
    }
    if (opts?.search !== undefined) {
      setActiveSearchQuery(opts.search)
    } else {
      setActiveSearchQuery('')
    }

    if (typeof window !== 'undefined') {
      const params = new URLSearchParams()
      if (targetPage !== 'home' && targetPage !== 'admin') params.set('page', targetPage)
      if (opts?.productId) params.set('id', String(opts.productId))
      if (opts?.category && opts.category !== 'ALL') params.set('category', opts.category)
      if (opts?.search) params.set('q', opts.search)
      const targetHash = targetPage === 'admin' ? '#admin' : ''
      const queryString = params.toString() ? `?${params.toString()}` : ''
      const newUrl = (window.location.pathname || '/') + queryString + targetHash
      window.history.pushState({ page: targetPage, ...opts }, '', newUrl)
    }
    if (isPageSwitch) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior })
    }
  }

  const handleBuyNow = (p: Product, size?: string, color = p.colors[0] || '#111') => {
    if ((p.stock ?? 100) <= 0) {
      showToast(`🔒 "${p.name}" is currently Out of Stock`)
      return
    }
    const pSizes = getProductSizes(p)
    const resolvedSize = size || (pSizes.includes('M') ? 'M' : (pSizes[0] || 'M'))
    const existing = cart.find(i => Number(i.product.id) === Number(p.id) && i.size === resolvedSize)
    if (!existing) {
      syncCartItem(p.id, resolvedSize, color, 1)
    }
    navigateTo('cart')
  }

  const handleCategorySelect = (category: string) => {
    navigateTo('collection', { category, search: '' })
  }

  const handleSearchSubmit = (query: string) => {
    navigateTo('collection', { category: 'ALL', search: query })
  }

  const handleViewProduct = (p: Product) => {
    setSelectedProduct(p)
    navigateTo('pdp', { productId: p.id })
  }

  return (
    <div className="min-h-screen bg-white text-gray-900 flex flex-col font-sans antialiased">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed bottom-6 right-6 z-50 bg-black text-white text-xs font-bold px-5 py-3 rounded-lg shadow-xl flex items-center gap-2 animate-in slide-in-from-bottom-3 duration-200">
          <span>✓</span>
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Navigation */}
      {page !== 'admin' && (
      <Navigation
        cartCount={cart.reduce((a, b) => a + b.qty, 0)}
        wishlistCount={wishlistIds.length}
        categories={categories}
        onCartOpen={() => setCartOpen(true)}
        onWishlistOpen={() => setWishlistOpen(true)}
        onSearchOpen={() => setSearchOpen(true)}
        onPageChange={navigateTo}
        onCategorySelect={handleCategorySelect}
        isConnected={isConnected}
        isConfigured={isConfigured}
        lastRealtimeEvent={lastRealtimeEvent}
        onTrackOpen={() => handleOpenTracker()}
      />
      )}

      {/* Main View Container */}
      <main className={page === 'admin' ? 'flex-1' : 'flex-1 pt-16 print:pt-0'}>
        {page === 'home' && (
          <HomePage
            products={productsList}
            categories={categories}
            reviews={dbReviews}
            onAdd={handleAddToCart}
            onBuyNow={handleBuyNow}
            onView={handleViewProduct}
            wishlistIds={wishlistIds}
            onToggleWishlist={id => {
              const isWish = wishlistIds.includes(id)
              toggleWishlist(id, !isWish)
              showToast(!isWish ? 'Saved to Wishlist' : 'Removed from Wishlist')
            }}
            onCategorySelect={handleCategorySelect}
            onAddReview={addReview}
          />
        )}

        {page === 'collection' && (
          <CollectionPage
            products={productsList}
            categories={categories}
            initialCategory={selectedCategory}
            searchQuery={activeSearchQuery}
            onAdd={handleAddToCart}
            onBuyNow={handleBuyNow}
            onView={handleViewProduct}
            wishlistIds={wishlistIds}
            onToggleWishlist={id => {
              const isWish = wishlistIds.includes(id)
              toggleWishlist(id, !isWish)
            }}
          />
        )}

        {page === 'pdp' && selectedProduct && (
          <PDPPage
            product={selectedProduct}
            products={productsList}
            reviews={dbReviews}
            onAdd={handleAddToCart}
            onBuyNow={handleBuyNow}
            onView={handleViewProduct}
            wishlistIds={wishlistIds}
            onToggleWishlist={id => {
              const isWish = wishlistIds.includes(id)
              toggleWishlist(id, !isWish)
            }}
            onAddReview={addReview}
          />
        )}

        {page === 'cart' && (
          <CartPage
            cart={cart}
            onRemove={(id, size) => {
              const item = cart.find(i => Number(i.product.id) === Number(id) && i.size === size)
              syncCartItem(id, size, item?.color || '', 0)
            }}
            onQtyChange={(id, size, qty) => {
              const item = cart.find(i => Number(i.product.id) === Number(id) && i.size === size)
              if (item) syncCartItem(id, size, item.color, qty)
            }}
            onClearCart={clearCart}
            onPlaceOrder={placeOrder}
            onProcessPayment={processRazorpayPayment}
            onContinueShopping={() => navigateTo('home')}
            onTrackOrder={handleOpenTracker}
          />
        )}

        {page === 'admin' && (
          <Suspense fallback={
            <div className="min-h-[70vh] flex flex-col items-center justify-center space-y-4">
              <div className="w-10 h-10 border-4 border-zinc-200 border-t-black rounded-full animate-spin" />
              <p className="text-xs font-bold text-zinc-500 tracking-wider uppercase">Loading Admin Telemetry...</p>
            </div>
          }>
            <AdminPanel
              products={dbProducts}
              categories={categories}
              orders={orders}
              payments={payments}
              reviews={dbReviews}
              activityLog={activityLog}
              isConnected={isConnected}
              isConfigured={isConfigured}
              lastRealtimeEvent={lastRealtimeEvent}
              syncError={syncError}
              onSaveProduct={saveProduct}
              onPushAllToDB={pushAllProductsToDB}
              onDeleteProduct={deleteProduct}
              onUpdateProductStock={updateProductStock}
              onBulkAdjustStock={bulkAdjustStock}
              onUpdateOrderStatus={updateOrderStatus}
              onDeleteOrder={deleteOrder}
              onRefundOrder={refundOrder}
              onAddReview={addReview}
              onDeleteReview={deleteReview}
              onBulkImport={() => bulkSaveProducts(ALL_PRODUCTS)}
              onRefreshData={refreshData}
              onSimulateOrder={simulateRealtimeOrder}
              onReturnToStore={() => navigateTo('home')}
              onBookBlitzship={bookOrderWithBlitzship}
              onBulkUpdateCategory={bulkUpdateCategory}
              onBulkUpdateStock={bulkUpdateStock}
              onBulkUpdateBadge={bulkUpdateBadge}
              onBulkUpdatePrice={bulkUpdatePrice}
              onBulkDeleteProducts={bulkDeleteProducts}
              onBulkAttachImages={bulkAttachImages}
              onAddCategory={addCategory}
              onUpdateCategory={updateCategory}
              onDeleteCategory={deleteCategory}
              onAddSubCategory={addSubCategory}
              onDeleteSubCategory={deleteSubCategory}
            />
          </Suspense>
        )}
      </main>

      {/* Drawers and Overlays */}
      <CartDrawer
        open={cartOpen}
        onClose={() => setCartOpen(false)}
        cart={cart}
        onRemove={(id, size) => {
          const item = cart.find(i => Number(i.product.id) === Number(id) && i.size === size)
          syncCartItem(id, size, item?.color || '', 0)
        }}
        onQtyChange={(id, size, qty) => {
          const item = cart.find(i => Number(i.product.id) === Number(id) && i.size === size)
          if (item) syncCartItem(id, size, item.color, qty)
        }}
        onCheckout={() => {
          setCartOpen(false)
          navigateTo('cart')
        }}
      />

      <WishlistDrawer
        open={wishlistOpen}
        onClose={() => setWishlistOpen(false)}
        wishlistProducts={wishlistProducts}
        onRemoveWishlist={id => toggleWishlist(id, false)}
        onAddToCart={(p, sz) => handleAddToCart(p, sz)}
        onViewProduct={handleViewProduct}
      />

      <SearchOverlay
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        products={productsList}
        onView={handleViewProduct}
        onSearchSubmit={handleSearchSubmit}
      />

      {page !== 'admin' && (
        <Footer
          onPageChange={navigateTo}
          onCategorySelect={handleCategorySelect}
          onOpenInfo={t => setInfoModalType(t)}
          onOpenSizeGuide={() => setGlobalSizeGuideOpen(true)}
          onRequestAdmin={() => {
            const isAuthed = typeof window !== 'undefined' && sessionStorage.getItem('arovia_admin_auth') === 'true'
            if (isAuthed) {
              navigateTo('admin')
            } else {
              setAdminAuthModalOpen(true)
            }
          }}
          onShowToast={showToast}
        />
      )}

      {/* Footer Interactive Info Modal */}
      {infoModalType && (
        <Suspense fallback={null}>
          <InfoModal
            type={infoModalType}
            onClose={() => setInfoModalType(null)}
          />
        </Suspense>
      )}

      {/* Admin Password Authentication Modal */}
      {adminAuthModalOpen && (
        <Suspense fallback={null}>
          <AdminAuthModal
            open={adminAuthModalOpen}
            onSuccess={() => {
              setAdminAuthModalOpen(false)
              setPage('admin')
              if (typeof window !== 'undefined') {
                window.location.hash = '#admin'
              }
              showToast('Admin Portal Unlocked')
            }}
            onCancel={() => {
              setAdminAuthModalOpen(false)
              if (page === 'admin') navigateTo('home')
            }}
          />
        </Suspense>
      )}

      {/* Global Size Guide Modal */}
      {globalSizeGuideOpen && (
        <Suspense fallback={null}>
          <SizeGuideModal
            open={globalSizeGuideOpen}
            onClose={() => setGlobalSizeGuideOpen(false)}
            category="Bottoms"
          />
        </Suspense>
      )}

      {/* Live BlitzShipz Realtime Tracking Modal */}
      {trackModalOpen && (
        <Suspense fallback={null}>
          <TrackingModal
            open={trackModalOpen}
            order={trackInitialOrder}
            onClose={() => {
              setTrackModalOpen(false)
              setTrackInitialOrder(undefined)
            }}
          />
        </Suspense>
      )}
    </div>
  )
}

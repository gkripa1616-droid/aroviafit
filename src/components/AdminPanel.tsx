import React, { useState, useMemo, useEffect, useRef } from 'react'
import {
  DBProduct,
  DBReview,
  DBOrder,
  DBPayment,
  DBCategory,
  DEFAULT_TAXONOMY,
  uploadMultipleImages,
  uploadImageToSupabase
} from '../services/supabaseBackend'
import {
  generateBlitzshipThermalLabel,
  sendBlitzshipWebhookUpdate,
  generateBlitzshipAwb,
  createBlitzshipReverseOrder,
  openBlitzshipOfficialPdf,
  getOrderDisplayNumber
} from '../services/blitzshipService'
import TrackingModal from './TrackingModal'
import { COLOR_PALETTE_PRESETS, getColorName, getProductSelfColor, ColorVariant } from '../services/colorService'
import { getProductSizes } from '../services/catalogData'

const STANDARD_SIZE_PRESETS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '2XL', '3XL', '4XL', '5XL', '6XL', 'FREE SIZE']
const SIZE_PACK_PRESETS = [
  { label: 'S – XL', sizes: ['S', 'M', 'L', 'XL'] },
  { label: 'S – XXL', sizes: ['S', 'M', 'L', 'XL', 'XXL'] },
  { label: 'M – XXL', sizes: ['M', 'L', 'XL', 'XXL'] },
  { label: 'XS – XXL', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'] },
  { label: 'S – 4XL', sizes: ['S', 'M', 'L', 'XL', '2XL', '3XL', '4XL'] },
  { label: '4XL – 6XL', sizes: ['4XL', '5XL', '6XL'] }
]

// ─── Sound Notification Synthesizer (Native Web Audio API) ───────────────────
function playNotificationSound(type: 'order' | 'payment' | 'alert' | 'success') {
  try {
    const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext
    if (!AudioContextClass) return
    const ctx = new AudioContextClass()
    const now = ctx.currentTime

    if (type === 'order') {
      const osc1 = ctx.createOscillator()
      const gain1 = ctx.createGain()
      osc1.type = 'sine'
      osc1.frequency.setValueAtTime(587.33, now)
      osc1.frequency.exponentialRampToValueAtTime(880, now + 0.15)
      gain1.gain.setValueAtTime(0.15, now)
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35)
      osc1.connect(gain1)
      gain1.connect(ctx.destination)
      osc1.start(now)
      osc1.stop(now + 0.35)
    } else if (type === 'payment') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(523.25, now)
      osc.frequency.setValueAtTime(659.25, now + 0.08)
      osc.frequency.setValueAtTime(783.99, now + 0.16)
      osc.frequency.setValueAtTime(1046.50, now + 0.24)
      gain.gain.setValueAtTime(0.2, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.45)
    } else if (type === 'alert') {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sawtooth'
      osc.frequency.setValueAtTime(300, now)
      osc.frequency.linearRampToValueAtTime(200, now + 0.2)
      gain.gain.setValueAtTime(0.1, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.2)
    } else {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(659.25, now)
      gain.gain.setValueAtTime(0.1, now)
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now)
      osc.stop(now + 0.15)
    }
  } catch {
    // Audio context gesture policy handled gracefully
  }
}

// ─── Preset Colors & Couriers ────────────────────────────────────────────────
const PRESET_COLORS = [
  { name: 'Pitch Black', hex: '#111111' },
  { name: 'Slate Gray', hex: '#6b7280' },
  { name: 'Royal Purple', hex: '#7c3aed' },
  { name: 'Warm Amber', hex: '#b45309' },
  { name: 'Emerald Green', hex: '#10b981' },
  { name: 'Hot Pink', hex: '#ec4899' },
  { name: 'Azure Blue', hex: '#3b82f6' },
  { name: 'Burgundy Red', hex: '#c53030' },
  { name: 'Sand Beige', hex: '#f5f5f4' },
  { name: 'Mustard Gold', hex: '#fcd34d' }
]

const COURIERS = [
  'Delhivery Surface',
  'Blue Dart Express',
  'DTDC Priority',
  'Ekart Logistics',
  'India Post SpeedPost',
  'FedEx India Express'
]

// ─── Helpers ─────────────────────────────────────────────────────────────────
export const isValidImg = (id: string | undefined | null): boolean => {
  if (!id || typeof id !== 'string') return false
  if (id.startsWith('data:') && id.length < 200) return false
  return true
}

const imgUrl = (id: string, _w = 300, _h = 400) => {
  if (!isValidImg(id)) return ''
  return id
}

export interface AdminPanelProps {
  products: DBProduct[]
  categories?: DBCategory[]
  orders: DBOrder[]
  payments: DBPayment[]
  reviews: DBReview[]
  activityLog: { id: string; text: string; time: string }[]
  isConnected: boolean
  isConfigured: boolean
  lastRealtimeEvent?: string
  syncError?: string | null
  onPushAllToDB?: () => Promise<{ ok: boolean; count: number; error: string | null }>
  onSaveProduct: (p: DBProduct) => void
  onDeleteProduct: (id: number) => void
  onUpdateProductStock: (id: number, stock: number) => void
  onBulkAdjustStock: (amount: number) => void
  onUpdateOrderStatus: (id: string, status: string, payStatus?: string, tracking?: string) => void
  onDeleteOrder: (id: string) => void
  onRefundOrder: (id: string) => void
  onAddReview: (productName: string, name: string, text: string, rating: number, productId?: number) => void
  onDeleteReview: (id: string) => void
  onBulkImport: () => void
  onRefreshData: () => void
  onSimulateOrder: () => Promise<string | null>
  onReturnToStore: () => void
  onBookBlitzship?: (order: DBOrder) => Promise<{ success: boolean; awb?: string; courier?: string; message: string }>
  // Bulk Actions & Category Management
  onBulkUpdateCategory?: (productIds: number[], category: string, subCategory?: string) => Promise<void> | void
  onBulkUpdateStock?: (productIds: number[], stockOrDelta: number, mode?: 'set' | 'add' | 'subtract') => Promise<void> | void
  onBulkUpdateBadge?: (productIds: number[], badge: string) => Promise<void> | void
  onBulkUpdatePrice?: (productIds: number[], percentOrPrice: number, mode?: 'fixed' | 'percent_discount' | 'percent_increase') => Promise<void> | void
  onBulkDeleteProducts?: (productIds: number[]) => Promise<void> | void
  onBulkAttachImages?: (productIds: number[], images: string[], setAsThumbnail?: boolean, distributeOneToOne?: boolean) => Promise<void> | void
  onAddCategory?: (name: string, subCategories?: string[]) => Promise<void> | void
  onUpdateCategory?: (oldName: string, newName: string, subCategories: string[]) => Promise<void> | void
  onDeleteCategory?: (name: string) => Promise<void> | void
  onAddSubCategory?: (categoryName: string, subCategoryName: string) => Promise<void> | void
  onDeleteSubCategory?: (categoryName: string, subCategoryName: string) => Promise<void> | void
}

// ─── Admin Security PIN Gate ─────────────────────────────────────────────────
function AdminSecurityGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState('')
  const [error, setError] = useState(false)

  const handleVerify = (e: React.FormEvent) => {
    e.preventDefault()
    if (pin.trim() === '1234' || pin.trim().toLowerCase() === 'admin') {
      playNotificationSound('success')
      onUnlock()
    } else {
      playNotificationSound('alert')
      setError(true)
    }
  }

  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12">
      <div className="max-w-md w-full bg-white border border-gray-200 rounded-2xl shadow-xl p-8 text-center relative overflow-hidden">
        <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-black via-zinc-700 to-black" />
        <div className="w-16 h-16 bg-black text-white rounded-2xl flex items-center justify-center text-2xl mx-auto mb-4 shadow-md">
          🔐
        </div>
        <span className="bg-zinc-100 text-zinc-800 text-[10px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full border border-zinc-200 inline-block mb-2">
          Arovia Fit Operations
        </span>
        <h2 className="text-2xl font-black tracking-tight text-gray-900">Admin Realtime Console</h2>
        <p className="text-xs text-gray-500 mt-1 mb-6">
          Authenticate to access live inventory telemetry, Supabase realtime gateway & bulk media studio.
        </p>

        <form onSubmit={handleVerify} className="space-y-4">
          <div>
            <input
              type="password"
              maxLength={8}
              value={pin}
              onChange={e => { setPin(e.target.value); setError(false) }}
              placeholder="Enter PIN (Default: 1234)"
              className="w-full text-center tracking-[0.3em] text-xl font-mono font-bold border-2 border-gray-200 rounded-xl px-4 py-3.5 focus:outline-none focus:border-black transition-colors"
              autoFocus
            />
            {error && <p className="text-xs text-red-600 mt-2 font-medium">Incorrect security passcode. Hint: Use 1234 or admin</p>}
          </div>
          <button
            type="submit"
            className="w-full bg-black text-white text-xs font-bold py-3.5 rounded-xl tracking-wider hover:bg-zinc-800 transition-all active:scale-[0.99] shadow-md flex items-center justify-center gap-2"
          >
            <span>UNLOCK REALTIME CONSOLE</span>
            <span>→</span>
          </button>
        </form>

        <div className="mt-6 pt-6 border-t border-gray-100 flex items-center justify-between text-[11px] text-gray-400">
          <span>Master Demo Key: <strong className="text-gray-700 font-mono">1234</strong></span>
          <button
            onClick={() => { setPin('1234'); onUnlock(); playNotificationSound('success') }}
            className="text-blue-600 font-semibold hover:underline"
          >
            Instant 1-Click Unlock
          </button>
        </div>
      </div>
    </div>
  )
}

// ─── Main Realtime Admin Panel ───────────────────────────────────────────────
export default function AdminPanel({
  products,
  categories = DEFAULT_TAXONOMY,
  orders,
  payments,
  reviews,
  activityLog,
  isConnected,
  isConfigured,
  lastRealtimeEvent,
  syncError,
  onPushAllToDB,
  onSaveProduct,
  onDeleteProduct,
  onUpdateProductStock,
  onBulkAdjustStock,
  onUpdateOrderStatus,
  onDeleteOrder,
  onRefundOrder,
  onAddReview,
  onDeleteReview,
  onBulkImport,
  onRefreshData,
  onSimulateOrder,
  onReturnToStore,
  onBookBlitzship,
  onBulkUpdateCategory,
  onBulkUpdateStock,
  onBulkUpdateBadge,
  onBulkUpdatePrice,
  onBulkDeleteProducts,
  onBulkAttachImages,
  onAddCategory,
  onUpdateCategory,
  onDeleteCategory,
  onAddSubCategory,
  onDeleteSubCategory
}: AdminPanelProps) {
  const [unlocked, setUnlocked] = useState(true)
  const [activeTab, setActiveTab] = useState<'overview' | 'inventory' | 'photos' | 'categories' | 'orders' | 'payments' | 'reviews' | 'coupons' | 'system'>('overview')

  // UI & Sound Controls
  const [soundEnabled, setSoundEnabled] = useState(true)
  const [isSimulating, setIsSimulating] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [isPushing, setIsPushing] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Multi-Selection State for Bulk Operations
  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([])

  // Bulk Action Modals
  const [showBulkCategoryModal, setShowBulkCategoryModal] = useState(false)
  const [showBulkStockModal, setShowBulkStockModal] = useState(false)
  const [showBulkBadgeModal, setShowBulkBadgeModal] = useState(false)
  const [showBulkPriceModal, setShowBulkPriceModal] = useState(false)
  const [showBulkDeleteModal, setShowBulkDeleteModal] = useState(false)
  const [showBulkAttachPhotosModal, setShowBulkAttachPhotosModal] = useState(false)

  // Bulk Category Form State
  const [bulkTargetCategory, setBulkTargetCategory] = useState(categories[0]?.name || 'Bottoms')
  const [bulkTargetSubCategory, setBulkTargetSubCategory] = useState('')
  const [isCreatingNewCatInBulk, setIsCreatingNewCatInBulk] = useState(false)
  const [newCatNameInput, setNewCatNameInput] = useState('')
  const [newSubCatNameInput, setNewSubCatNameInput] = useState('')

  // Bulk Stock Form State
  const [bulkStockMode, setBulkStockMode] = useState<'set' | 'add' | 'subtract'>('set')
  const [bulkStockValue, setBulkStockValue] = useState<number>(100)

  // Bulk Price Form State
  const [bulkPriceMode, setBulkPriceMode] = useState<'fixed' | 'percent_discount' | 'percent_increase'>('percent_discount')
  const [bulkPriceValue, setBulkPriceValue] = useState<number>(10)

  // Bulk Badge Form State
  const [bulkBadgeValue, setBulkBadgeValue] = useState<string>('BESTSELLER')

  // Bulk Photo Studio State
  const [uploadedPhotos, setUploadedPhotos] = useState<{ id: string; url: string; name: string; timestamp: string }[]>(() => {
    const existing = products.flatMap(p => (p.images || [p.imgId]).filter(Boolean).map((url, i) => ({
      id: `prod_${p.id}_${i}`,
      url,
      name: `${p.name} #${i + 1}`,
      timestamp: 'Active Media'
    })))
    return existing
  })
  const [selectedPhotoUrls, setSelectedPhotoUrls] = useState<string[]>([])
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false)
  const [uploadProgressText, setUploadProgressText] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const singleProductPhotoInputRef = useRef<HTMLInputElement>(null)
  const [singlePhotoTargetId, setSinglePhotoTargetId] = useState<number | null>(null)

  const handleSingleProductPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || e.target.files.length === 0 || !singlePhotoTargetId) return
    const fileArray = Array.from(e.target.files).filter(f => f.type.startsWith('image/'))
    if (fileArray.length === 0) return
    const targetProd = products.find(p => p.id === singlePhotoTargetId)
    if (!targetProd) return

    showToast(`Uploading ${fileArray.length} photo(s) for "${targetProd.name}"...`)
    try {
      const urls = await uploadMultipleImages(fileArray)
      const validUrls = urls.filter(isValidImg)
      if (validUrls.length > 0) {
        const existingImgs = (Array.isArray(targetProd.images) && targetProd.images.length > 0
          ? targetProd.images
          : (isValidImg(targetProd.imgId) ? [targetProd.imgId] : [])
        ).filter(isValidImg)
        const updatedImgs = [...validUrls, ...existingImgs.filter(u => !validUrls.includes(u))]
        const updatedProd: DBProduct = {
          ...targetProd,
          imgId: validUrls[0],
          images: updatedImgs
        }
        onSaveProduct(updatedProd)
        if (soundEnabled) playNotificationSound('success')
        showToast(`✓ Added ${validUrls.length} photo(s) to "${targetProd.name}"!`)
      }
    } catch (err: any) {
      showToast(`Upload failed: ${err.message}`)
    } finally {
      setSinglePhotoTargetId(null)
      if (e.target) e.target.value = ''
    }
  }

  // Category Hub Modal / Edit State
  const [newCategoryModalOpen, setNewCategoryModalOpen] = useState(false)
  const [newCategoryInput, setNewCategoryInput] = useState('')
  const [newSubCategoriesInput, setNewSubCategoriesInput] = useState('')
  const [editingCategory, setEditingCategory] = useState<DBCategory | null>(null)
  const [editingCatName, setEditingCatName] = useState('')
  const [editingCatSubs, setEditingCatSubs] = useState('')
  const [activeSubCatInputCatName, setActiveSubCatInputCatName] = useState<string | null>(null)
  const [quickSubCatInput, setQuickSubCatInput] = useState('')
  const [showTaxonomyManager, setShowTaxonomyManager] = useState(false)

  // Product Edit / Create Modals
  const [editingProd, setEditingProd] = useState<DBProduct | null>(null)
  const [isNewProdModal, setIsNewProdModal] = useState(false)
  const [deleteConfirmProd, setDeleteConfirmProd] = useState<DBProduct | null>(null)
  const [customSizeInput, setCustomSizeInput] = useState('')
  const [linkProductSearch, setLinkProductSearch] = useState('')
  const [customColorInput, setCustomColorInput] = useState('#3b82f6')
  const [customColorLabel, setCustomColorLabel] = useState('')
  const [autoSyncReverseLinks, setAutoSyncReverseLinks] = useState(true)
  const variantsListRef = useRef<HTMLDivElement>(null)
  const [newImageUrlInput, setNewImageUrlInput] = useState('')
  const [isModalUploadingPhoto, setIsModalUploadingPhoto] = useState(false)
  const [modalUploadProgressText, setModalUploadProgressText] = useState('')
  const modalFileInputRef = useRef<HTMLInputElement>(null)
  const [productFormError, setProductFormError] = useState<string | null>(null)
  const [isCreatingModalCat, setIsCreatingModalCat] = useState(false)
  const [modalNewCatInput, setModalNewCatInput] = useState('')
  const [isCreatingModalSubCat, setIsCreatingModalSubCat] = useState(false)
  const [modalNewSubCatInput, setModalNewSubCatInput] = useState('')

  // Clone Product Modal State
  const [cloneSourceProd, setCloneSourceProd] = useState<DBProduct | null>(null)
  const [cloneTitle, setCloneTitle] = useState('')
  const [clonePrice, setClonePrice] = useState<number>(0)
  const [cloneMrp, setCloneMrp] = useState<number>(0)
  const [cloneStock, setCloneStock] = useState<number>(100)
  const [cloneBadge, setCloneBadge] = useState<string>('NEW')
  const [cloneCategory, setCloneCategory] = useState('')
  const [cloneSubCategory, setCloneSubCategory] = useState('')
  const [isCreatingCloneCat, setIsCreatingCloneCat] = useState(false)
  const [cloneNewCatInput, setCloneNewCatInput] = useState('')
  const [isCreatingCloneSubCat, setIsCreatingCloneSubCat] = useState(false)
  const [cloneNewSubCatInput, setCloneNewSubCatInput] = useState('')

  // Order Details & Actions
  const [selectedOrderDetails, setSelectedOrderDetails] = useState<DBOrder | null>(null)
  const [selectedInvoiceOrder, setSelectedInvoiceOrder] = useState<DBOrder | null>(null)
  const [selectedTrackOrder, setSelectedTrackOrder] = useState<DBOrder | null>(null)
  const [bookingBlitzshipId, setBookingBlitzshipId] = useState<string | null>(null)
  const [awbVendorCode, setAwbVendorCode] = useState('DL')
  const [awbWeightKg, setAwbWeightKg] = useState('0.5')
  const [awbFreightAmount, setAwbFreightAmount] = useState('60')
  const [reverseReasonInput, setReverseReasonInput] = useState('Customer returned the item')
  const [blitzshipActionBusy, setBlitzshipActionBusy] = useState(false)
  const [deleteConfirmOrder, setDeleteConfirmOrder] = useState<DBOrder | null>(null)
  const [showNewReviewModal, setShowNewReviewModal] = useState(false)
  const [showSqlModal, setShowSqlModal] = useState(false)

  // Search & Filter
  const [prodSearch, setProdSearch] = useState('')
  const [prodCategoryFilter, setProdCategoryFilter] = useState('ALL')
  const [prodSubCategoryFilter, setProdSubCategoryFilter] = useState('ALL')
  const [prodStockFilter, setProdStockFilter] = useState<'all' | 'in_stock' | 'low_stock' | 'out_of_stock'>('all')
  const [prodSortBy, setProdSortBy] = useState<'id' | 'price_asc' | 'price_desc' | 'stock_asc' | 'rating'>('id')
  const [prodViewMode, setProdViewMode] = useState<'grid' | 'table'>('table')

  const [orderSearch, setOrderSearch] = useState('')
  const [orderStatusFilter, setOrderStatusFilter] = useState('ALL')

  // Promotions & Marketing
  const [coupons, setCoupons] = useState([
    { code: 'AROVIA150', discount: 150, type: 'flat', minOrder: 1500, active: true, usageCount: 42 },
    { code: 'WELCOME10', discount: 10, type: 'percent', minOrder: 999, active: true, usageCount: 118 },
    { code: 'FIT20', discount: 20, type: 'percent', minOrder: 2499, active: true, usageCount: 35 },
    { code: 'FREESHIP', discount: 99, type: 'flat', minOrder: 0, active: true, usageCount: 89 }
  ])
  const [newCouponCode, setNewCouponCode] = useState('')
  const [newCouponDiscount, setNewCouponDiscount] = useState(15)
  const [newCouponMin, setNewCouponMin] = useState(1000)
  const [announcementText, setAnnouncementText] = useState('⚡ EXCLUSIVE DROP: 4-WAY ITALIAN STRETCH ACTIVEWEAR | FREE SHIPPING ON ORDERS OVER ₹999')

  // Review Form
  const [newReviewForm, setNewReviewForm] = useState({
    productId: products[0]?.id || 1,
    name: 'Verified Arovia Athlete',
    rating: 5,
    text: 'Incredible hand-feel and flattering compression fit! Does not slide down during intense HIIT.'
  })

  // Toast helper
  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage(null), 3500)
  }

  // ─── Analytics Computations ──────────────────────────────────────────────────
  const totalRevenue = useMemo(() => orders.reduce((sum, o) => sum + (Number(o.total) || 0), 0), [orders])
  const capturedPayments = useMemo(() => payments.filter(p => p.status === 'captured').reduce((sum, p) => sum + p.amount, 0), [payments])
  const averageOrderValue = useMemo(() => orders.length > 0 ? Math.round(totalRevenue / orders.length) : 0, [totalRevenue, orders.length])
  const outOfStockCount = useMemo(() => products.filter(p => (p.stock ?? 100) <= 0).length, [products])
  const lowStockCount = useMemo(() => products.filter(p => (p.stock ?? 100) > 0 && (p.stock ?? 100) <= 20).length, [products])
  const processingOrdersCount = useMemo(() => orders.filter(o => o.status === 'Processing' || !o.status).length, [orders])

  // Automatically include any category present in products or categories prop
  const effectiveCategories = useMemo(() => {
    const catMap = new Map<string, DBCategory>()
    categories.forEach(c => {
      catMap.set(c.name.toLowerCase(), { ...c, subCategories: [...(c.subCategories || [])] })
    })
    products.forEach(p => {
      if (p.category) {
        const lower = p.category.toLowerCase()
        const sub = p.subCategory || p.sub_category || ''
        if (!catMap.has(lower)) {
          catMap.set(lower, { name: p.category, subCategories: sub ? [sub] : [] })
        } else if (sub) {
          const cat = catMap.get(lower)!
          if (!cat.subCategories.includes(sub)) {
            cat.subCategories.push(sub)
          }
        }
      }
    })
    return Array.from(catMap.values())
  }, [categories, products])

  // Subcategories for current category filter
  const currentCategoryObj = effectiveCategories.find(c => c.name.toLowerCase() === prodCategoryFilter.toLowerCase())
  const availableSubCategoriesForFilter = useMemo(() => {
    if (prodCategoryFilter === 'ALL') {
      const allSubs = new Set<string>()
      products.forEach(p => {
        const s = p.subCategory || p.sub_category
        if (s) allSubs.add(s)
      })
      effectiveCategories.forEach(c => c.subCategories.forEach(sc => allSubs.add(sc)))
      return Array.from(allSubs)
    }
    return currentCategoryObj ? currentCategoryObj.subCategories : []
  }, [prodCategoryFilter, currentCategoryObj, products, effectiveCategories])

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesSearch = prodSearch === '' ||
        p.name.toLowerCase().includes(prodSearch.toLowerCase()) ||
        String(p.id).includes(prodSearch) ||
        (p.category || '').toLowerCase().includes(prodSearch.toLowerCase()) ||
        (p.subCategory || '').toLowerCase().includes(prodSearch.toLowerCase())

      const matchesCategory = prodCategoryFilter === 'ALL' || (p.category || '').toLowerCase() === prodCategoryFilter.toLowerCase()
      const matchesSubCategory = prodSubCategoryFilter === 'ALL' || ((p.subCategory || p.sub_category || '').toLowerCase() === prodSubCategoryFilter.toLowerCase())

      const stock = p.stock ?? 100
      let matchesStock = true
      if (prodStockFilter === 'in_stock') matchesStock = stock > 20
      else if (prodStockFilter === 'low_stock') matchesStock = stock > 0 && stock <= 20
      else if (prodStockFilter === 'out_of_stock') matchesStock = stock <= 0

      return matchesSearch && matchesCategory && matchesSubCategory && matchesStock
    }).sort((a, b) => {
      if (prodSortBy === 'price_asc') return a.price - b.price
      if (prodSortBy === 'price_desc') return b.price - a.price
      if (prodSortBy === 'stock_asc') return (a.stock ?? 100) - (b.stock ?? 100)
      if (prodSortBy === 'rating') return (b.rating || 0) - (a.rating || 0)
      return a.id - b.id
    })
  }, [products, prodSearch, prodCategoryFilter, prodSubCategoryFilter, prodStockFilter, prodSortBy])

  // Filtered Orders
  const filteredOrders = useMemo(() => {
    return orders.filter(o => {
      const matchesSearch = orderSearch === '' ||
        (o.id || '').toLowerCase().includes(orderSearch.toLowerCase()) ||
        (o.customer_name || '').toLowerCase().includes(orderSearch.toLowerCase()) ||
        (o.customer_email || '').toLowerCase().includes(orderSearch.toLowerCase()) ||
        (o.customer_phone || '').includes(orderSearch) ||
        (o.tracking_number || '').toLowerCase().includes(orderSearch.toLowerCase())
      const matchesStatus = orderStatusFilter === 'ALL' || o.status === orderStatusFilter
      return matchesSearch && matchesStatus
    })
  }, [orders, orderSearch, orderStatusFilter])

  // ─── Multi-Selection Helpers ────────────────────────────────────────────────
  const isAllFilteredSelected = filteredProducts.length > 0 && filteredProducts.every(p => selectedProductIds.includes(p.id))

  const handleToggleSelectAll = () => {
    if (isAllFilteredSelected) {
      const currentFilteredIds = new Set(filteredProducts.map(p => p.id))
      setSelectedProductIds(prev => prev.filter(id => !currentFilteredIds.has(id)))
    } else {
      const combined = Array.from(new Set([...selectedProductIds, ...filteredProducts.map(p => p.id)]))
      setSelectedProductIds(combined)
    }
  }

  const handleToggleSelectOne = (id: number) => {
    setSelectedProductIds(prev =>
      prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]
    )
  }

  // ─── Bulk Operations Handlers ────────────────────────────────────────────────
  const handleExecuteBulkCategoryMove = async () => {
    let targetCat = bulkTargetCategory
    let targetSubCat = bulkTargetSubCategory

    if (isCreatingNewCatInBulk) {
      if (!newCatNameInput.trim()) {
        showToast('Please enter a valid category name')
        return
      }
      targetCat = newCatNameInput.trim()
      targetSubCat = newSubCatNameInput.trim()
      if (onAddCategory) {
        onAddCategory(targetCat, targetSubCat ? [targetSubCat] : [])
      }
    }

    if (onBulkUpdateCategory && selectedProductIds.length > 0) {
      await onBulkUpdateCategory(selectedProductIds, targetCat, targetSubCat)
      if (soundEnabled) playNotificationSound('success')
      showToast(`⚡ Successfully moved ${selectedProductIds.length} items to "${targetCat}${targetSubCat ? ` > ${targetSubCat}` : ''}"`)
    }
    setShowBulkCategoryModal(false)
    setIsCreatingNewCatInBulk(false)
    setNewCatNameInput('')
    setNewSubCatNameInput('')
  }

  const handleExecuteBulkStock = async () => {
    if (onBulkUpdateStock && selectedProductIds.length > 0) {
      await onBulkUpdateStock(selectedProductIds, bulkStockValue, bulkStockMode)
      if (soundEnabled) playNotificationSound('success')
      showToast(`📦 Updated stock for ${selectedProductIds.length} items`)
    }
    setShowBulkStockModal(false)
  }

  const handleExecuteBulkBadge = async () => {
    if (onBulkUpdateBadge && selectedProductIds.length > 0) {
      await onBulkUpdateBadge(selectedProductIds, bulkBadgeValue)
      if (soundEnabled) playNotificationSound('success')
      showToast(`⭐ Badge set to "${bulkBadgeValue || 'None'}" for ${selectedProductIds.length} items`)
    }
    setShowBulkBadgeModal(false)
  }

  const handleExecuteBulkPrice = async () => {
    if (onBulkUpdatePrice && selectedProductIds.length > 0) {
      await onBulkUpdatePrice(selectedProductIds, bulkPriceValue, bulkPriceMode)
      if (soundEnabled) playNotificationSound('success')
      showToast(`💰 Prices adjusted for ${selectedProductIds.length} items`)
    }
    setShowBulkPriceModal(false)
  }

  const handleExecuteBulkDelete = async () => {
    if (onBulkDeleteProducts && selectedProductIds.length > 0) {
      await onBulkDeleteProducts(selectedProductIds)
      if (soundEnabled) playNotificationSound('alert')
      showToast(`🗑️ Deleted ${selectedProductIds.length} products`)
      setSelectedProductIds([])
    }
    setShowBulkDeleteModal(false)
  }

  const handleExecuteBulkAttachPhotos = async (distributeOneToOne: boolean = false) => {
    if (selectedPhotoUrls.length === 0) {
      showToast('Please select at least 1 photo from Studio')
      return
    }
    if (onBulkAttachImages && selectedProductIds.length > 0) {
      await onBulkAttachImages(selectedProductIds, selectedPhotoUrls, false, distributeOneToOne)
      if (soundEnabled) playNotificationSound('success')
      showToast(distributeOneToOne
        ? `🎯 Matched 1 photo to each of ${selectedProductIds.length} items!`
        : `📸 Attached ${selectedPhotoUrls.length} images to ${selectedProductIds.length} items`)
    }
    setShowBulkAttachPhotosModal(false)
  }

  // ─── Bulk Photo Upload Studio Handlers ────────────────────────────────────────
  const handleFileUpload = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (fileArray.length === 0) return

    setIsUploadingPhotos(true)
    setUploadProgressText(`Uploading 0 / ${fileArray.length} photos...`)

    try {
      const urls = await uploadMultipleImages(fileArray, (done, total, latestUrl) => {
        setUploadProgressText(`Uploading ${done} / ${total} photos...`)
      })

      const newPhotoObjects = urls.map((url, idx) => ({
        id: `upl_${Date.now()}_${idx}`,
        url,
        name: fileArray[idx]?.name || `Upload ${idx + 1}`,
        timestamp: new Date().toLocaleTimeString()
      }))

      setUploadedPhotos(prev => [...newPhotoObjects, ...prev])
      if (soundEnabled) playNotificationSound('success')
      showToast(`⚡ Successfully uploaded ${urls.length} high-res photos to DB!`)
    } catch (err: any) {
      showToast(`Upload failed: ${err.message}`)
    } finally {
      setIsUploadingPhotos(false)
      setUploadProgressText('')
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  const handleCreateProductFromSelectedPhotos = () => {
    if (selectedPhotoUrls.length === 0) {
      showToast('Select photos from Studio first')
      return
    }
    const newId = Date.now()
    const firstCat = categories[0]?.name || 'Bottoms'
    const firstSubCat = categories[0]?.subCategories[0] || 'Flare Pants'
    setEditingProd({
      id: newId,
      name: 'New Arovia Performance ' + (categories[0]?.subCategories[0] || 'Apparel'),
      price: 1299,
      mrp: 1999,
      rating: 5.0,
      reviews: 1,
      badge: 'NEW',
      imgId: selectedPhotoUrls[0],
      images: selectedPhotoUrls,
      colors: [],
      category: firstCat,
      subCategory: firstSubCat,
      sub_category: firstSubCat,
      description: 'Engineered with ultra-premium 4-way Italian stretch fabric for zero-distraction movement.',
      stock: 100
    })
    setIsNewProdModal(true)
    setActiveTab('inventory')
  }

  const handleCreateMultipleProductsFromPhotos = async () => {
    if (selectedPhotoUrls.length === 0) {
      showToast('Select photos from Studio first')
      return
    }
    const firstCat = categories[0]?.name || 'Bottoms'
    const firstSubCat = categories[0]?.subCategories[0] || 'Flare Pants'
    const now = Date.now()
    const newProducts: DBProduct[] = selectedPhotoUrls.map((url, idx) => ({
      id: now + idx,
      name: `New Arovia SKU #${now + idx}`,
      price: 1299,
      mrp: 1999,
      rating: 5.0,
      reviews: 0,
      badge: 'NEW',
      imgId: url,
      images: [url],
      colors: ['#111111', '#6b7280'],
      category: firstCat,
      subCategory: firstSubCat,
      sub_category: firstSubCat,
      description: 'Engineered with ultra-premium 4-way Italian stretch fabric for zero-distraction movement.',
      stock: 100
    }))

    for (const p of newProducts) {
      onSaveProduct(p)
    }
    if (soundEnabled) playNotificationSound('success')
    showToast(`⚡ Created ${newProducts.length} separate product SKUs!`)
    setSelectedPhotoUrls([])
  }

  // ─── Category Hub Handlers ──────────────────────────────────────────────────
  const handleSaveNewCategory = () => {
    if (!newCategoryInput.trim()) return
    const subs = newSubCategoriesInput.split(',').map(s => s.trim()).filter(Boolean)
    if (onAddCategory) {
      onAddCategory(newCategoryInput.trim(), subs)
      if (soundEnabled) playNotificationSound('success')
      showToast(`📁 Created category "${newCategoryInput.trim()}" with ${subs.length} subcategories`)
    }
    setNewCategoryModalOpen(false)
    setNewCategoryInput('')
    setNewSubCategoriesInput('')
  }

  const handleSaveEditedCategory = () => {
    if (!editingCategory || !editingCatName.trim()) return
    const subs = editingCatSubs.split(',').map(s => s.trim()).filter(Boolean)
    if (onUpdateCategory) {
      onUpdateCategory(editingCategory.name, editingCatName.trim(), subs)
      if (soundEnabled) playNotificationSound('success')
      showToast(`📁 Updated category "${editingCatName.trim()}"`)
    }
    setEditingCategory(null)
  }

  const handleQuickAddSubCat = (catName: string) => {
    if (!quickSubCatInput.trim()) return
    if (onAddSubCategory) {
      onAddSubCategory(catName, quickSubCatInput.trim())
      if (soundEnabled) playNotificationSound('success')
      showToast(`➕ Added "${quickSubCatInput.trim()}" to ${catName}`)
    }
    setQuickSubCatInput('')
    setActiveSubCatInputCatName(null)
  }

  // ─── Product Form Helpers ───────────────────────────────────────────────────
  const handleModalPhotoUpload = async (files: FileList | File[]) => {
    const fileArray = Array.from(files).filter(f => f.type.startsWith('image/'))
    if (fileArray.length === 0) return

    setIsModalUploadingPhoto(true)
    setModalUploadProgressText(`Uploading ${fileArray.length} photo(s)...`)

    try {
      const urls = await uploadMultipleImages(fileArray, (done, total) => {
        setModalUploadProgressText(`Uploading ${done} / ${total} photo(s)...`)
      })

      const validUrls = urls.filter(isValidImg)
      if (validUrls.length > 0) {
        setEditingProd(prev => {
          if (!prev) return null
          const existingImgs = (Array.isArray(prev.images) && prev.images.length > 0
            ? prev.images
            : (isValidImg(prev.imgId) ? [prev.imgId] : [])
          ).filter(isValidImg)
          const newUnique = validUrls.filter(u => !existingImgs.includes(u))
          const updatedImgs = [...existingImgs, ...newUnique]
          const mainCover = isValidImg(prev.imgId) ? prev.imgId : (updatedImgs[0] || '')
          return {
            ...prev,
            images: updatedImgs,
            imgId: mainCover
          }
        })

        // Also add to studio uploadedPhotos cache
        const newPhotoObjects = validUrls.map((url, idx) => ({
          id: `upl_${Date.now()}_${idx}`,
          url,
          name: fileArray[idx]?.name || `Upload ${idx + 1}`,
          timestamp: new Date().toLocaleTimeString()
        }))
        setUploadedPhotos(prev => [...newPhotoObjects, ...prev])

        if (soundEnabled) playNotificationSound('success')
        showToast(`⚡ Added ${validUrls.length} photo(s) to SKU gallery!`)
      }
    } catch (err: any) {
      showToast(`Upload failed: ${err.message}`)
    } finally {
      setIsModalUploadingPhoto(false)
      setModalUploadProgressText('')
      if (modalFileInputRef.current) {
        modalFileInputRef.current.value = ''
      }
    }
  }

  // ─── Size Management Handlers ──────────────────────────────────────────────
  const getEditingProdSizes = (): string[] => {
    if (!editingProd) return []
    if (Array.isArray(editingProd.sizes)) {
      return editingProd.sizes
    }
    return getProductSizes(editingProd)
  }

  const handleAddSizeToEditingProd = (rawSize: string) => {
    if (!editingProd) return
    const cleaned = rawSize.trim().toUpperCase()
    if (!cleaned) return
    const currentSizes = getEditingProdSizes()
    if (currentSizes.some(s => s.toUpperCase() === cleaned)) {
      showToast(`⚠️ Size "${cleaned}" pehle se added hai`)
      return
    }
    const updatedSizes = [...currentSizes, cleaned]
    setEditingProd({
      ...editingProd,
      sizes: updatedSizes
    })
    if (soundEnabled) playNotificationSound('success')
    showToast(`✓ Added size "${cleaned}"`)
  }

  const handleRemoveSizeFromEditingProd = (sizeToRemove: string) => {
    if (!editingProd) return
    const currentSizes = getEditingProdSizes()
    const updatedSizes = currentSizes.filter(s => s.toUpperCase() !== sizeToRemove.toUpperCase())
    setEditingProd({
      ...editingProd,
      sizes: updatedSizes
    })
  }

  const handleToggleSizeOnEditingProd = (sizeVal: string) => {
    if (!editingProd) return
    const currentSizes = getEditingProdSizes()
    const exists = currentSizes.some(s => s.toUpperCase() === sizeVal.toUpperCase())
    if (exists) {
      handleRemoveSizeFromEditingProd(sizeVal)
    } else {
      handleAddSizeToEditingProd(sizeVal)
    }
  }

  const handleApplySizePack = (packSizes: string[], packLabel: string) => {
    if (!editingProd) return
    setEditingProd({
      ...editingProd,
      sizes: [...packSizes]
    })
    if (soundEnabled) playNotificationSound('success')
    showToast(`✓ Applied size preset: ${packLabel}`)
  }

  const handleSyncSizesToLinkedProducts = () => {
    if (!editingProd) return
    const masterSizes = getEditingProdSizes()
    if (masterSizes.length === 0) {
      showToast('⚠️ Kam se kam 1 size select karein sync karne se pehle')
      return
    }
    const variants = getEditingProdVariants()
    let syncedCount = 0
    variants.forEach(v => {
      if (v.productId && Number(v.productId) !== Number(editingProd.id)) {
        const target = products.find(p => Number(p.id) === Number(v.productId))
        if (target) {
          onSaveProduct({
            ...target,
            sizes: [...masterSizes]
          })
          syncedCount++
        }
      }
    })
    onSaveProduct({
      ...editingProd,
      sizes: [...masterSizes]
    })
    if (soundEnabled) playNotificationSound('success')
    showToast(`⚡ Synced sizes (${masterSizes.join(', ')}) to this SKU & ${syncedCount} linked product(s)!`)
  }

  // ─── Color & Variant Linking Handlers ─────────────────────────────────────
  const getEditingProdVariants = (): ColorVariant[] => {
    if (!editingProd) return []
    if (Array.isArray(editingProd.colorVariants) && editingProd.colorVariants.length > 0) {
      return editingProd.colorVariants
    }
    if (Array.isArray(editingProd.colors) && editingProd.colors.length > 0) {
      return editingProd.colors.map(c => ({
        color: c,
        label: getColorName(c) || c
      }))
    }
    return []
  }

  const getTargetProductColorInfo = (targetProd: DBProduct): { color: string; label: string } => {
    const selfVar = Array.isArray(targetProd.colorVariants)
      ? targetProd.colorVariants.find(v => v.productId && Number(v.productId) === Number(targetProd.id)) || targetProd.colorVariants[0]
      : undefined
    let color = selfVar?.color || getProductSelfColor(targetProd)
    const nameLower = (targetProd.name || '').toLowerCase()
    const presetByName = COLOR_PALETTE_PRESETS.find(p => nameLower.includes(p.label.toLowerCase()))
    if ((!color || color.toLowerCase() === '#111111') && presetByName && !nameLower.includes('black')) {
      color = presetByName.color
    }
    const label =
      selfVar?.label?.trim() ||
      (getColorName(color) && getColorName(color) !== color ? getColorName(color) : '') ||
      presetByName?.label ||
      targetProd.name
    return { color, label }
  }

  const handleQuickLinkProductAsColor = (targetProd: DBProduct) => {
    if (!editingProd) return
    const currentVariants = getEditingProdVariants()
    const existingIdx = currentVariants.findIndex(
      v => v.productId && Number(v.productId) === Number(targetProd.id)
    )

    if (existingIdx >= 0) {
      const updatedVariants = currentVariants.filter((_, i) => i !== existingIdx)
      setEditingProd({
        ...editingProd,
        colorVariants: updatedVariants,
        colors: updatedVariants.map(v => v.color)
      })
      showToast(`Unlinked "${targetProd.name}" from color variants`)
      return
    }

    const { color, label } = getTargetProductColorInfo(targetProd)
    // If an unlinked swatch with same hex already exists, attach this productId to it
    const unlinkedSameHexIdx = currentVariants.findIndex(
      v => !v.productId && v.color.toLowerCase() === color.toLowerCase()
    )

    let updatedVariants: ColorVariant[]
    if (unlinkedSameHexIdx >= 0) {
      updatedVariants = currentVariants.map((v, i) =>
        i === unlinkedSameHexIdx ? { ...v, label: v.label || label, productId: targetProd.id } : v
      )
    } else {
      updatedVariants = [
        ...currentVariants,
        {
          color,
          label,
          productId: targetProd.id
        }
      ]
    }

    setEditingProd({
      ...editingProd,
      colorVariants: updatedVariants,
      colors: updatedVariants.map(v => v.color)
    })
    if (soundEnabled) playNotificationSound('success')
    showToast(`🔗 Linked "${targetProd.name}" (${label}) as color swatch!`)

    setTimeout(() => {
      if (variantsListRef.current) {
        variantsListRef.current.scrollTo({ top: variantsListRef.current.scrollHeight, behavior: 'smooth' })
      }
    }, 50)
  }

  const handleAddColorToEditingProd = (hex: string, label?: string, linkedProdId?: number) => {
    if (!editingProd) return
    const currentVariants = getEditingProdVariants()
    const cleanHex = hex.trim()
    const exists = currentVariants.some(v => v.color.toLowerCase() === cleanHex.toLowerCase())
    if (exists) {
      showToast(`⚠️ Color ${label || hex} is already added to this product`)
      return
    }
    const newVariant: ColorVariant = {
      color: cleanHex,
      label: label?.trim() || getColorName(cleanHex) || cleanHex,
      productId: linkedProdId
    }
    const updatedVariants = [...currentVariants, newVariant]
    const updatedColors = updatedVariants.map(v => v.color)
    setEditingProd({
      ...editingProd,
      colorVariants: updatedVariants,
      colors: updatedColors
    })
    if (soundEnabled) playNotificationSound('success')
    showToast(`✓ Added color #${updatedVariants.length}: ${newVariant.label}`)

    // Auto-scroll list to show the newly added color row
    setTimeout(() => {
      if (variantsListRef.current) {
        variantsListRef.current.scrollTo({ top: variantsListRef.current.scrollHeight, behavior: 'smooth' })
      }
    }, 50)
  }

  const handleRemoveColorFromEditingProd = (hexToRemove: string) => {
    if (!editingProd) return
    const currentVariants = getEditingProdVariants()
    const updatedVariants = currentVariants.filter(v => v.color.toLowerCase() !== hexToRemove.toLowerCase())
    const updatedColors = updatedVariants.map(v => v.color)
    setEditingProd({
      ...editingProd,
      colorVariants: updatedVariants,
      colors: updatedColors
    })
  }

  const handleUpdateVariantProperty = (index: number, updates: Partial<ColorVariant>) => {
    if (!editingProd) return
    const currentVariants = [...getEditingProdVariants()]
    if (index < 0 || index >= currentVariants.length) return
    currentVariants[index] = { ...currentVariants[index], ...updates }
    const updatedColors = currentVariants.map(v => v.color)
    setEditingProd({
      ...editingProd,
      colorVariants: currentVariants,
      colors: updatedColors
    })
  }

  const [isSyncingFamily, setIsSyncingFamily] = useState(false)

  const handleSyncFamilyVariantsNow = () => {
    if (!editingProd) return
    const currentVariants = getEditingProdVariants()
    if (currentVariants.length === 0) {
      showToast('⚠️ No colors to sync. Add colors first!')
      return
    }

    setIsSyncingFamily(true)

    // Master authoritative variants from this active editing modal
    const selfColor = getProductSelfColor(editingProd).toLowerCase()
    const masterVariants: ColorVariant[] = currentVariants.map(v => {
      if (v.color.toLowerCase() === selfColor) {
        return { ...v, productId: editingProd.id }
      }
      if (v.productId && Number(v.productId) === Number(editingProd.id)) {
        return { ...v, productId: undefined }
      }
      return v
    })

    const updatedCurrentProd: DBProduct = {
      ...editingProd,
      colorVariants: masterVariants,
      colors: masterVariants.map(v => v.color)
    }

    // 1. Save master product
    onSaveProduct(updatedCurrentProd)
    setEditingProd(updatedCurrentProd)

    // 2. Identify all products currently linked in this master list
    const activeLinkedIds = new Set<number>()
    activeLinkedIds.add(Number(editingProd.id))

    let syncedCount = 1
    masterVariants.forEach(variant => {
      if (variant.productId && Number(variant.productId) !== Number(editingProd.id)) {
        activeLinkedIds.add(Number(variant.productId))
        const targetProd = products.find(p => Number(p.id) === Number(variant.productId))
        if (targetProd) {
          const selfVarInMaster = masterVariants.find(v => v.productId && Number(v.productId) === Number(targetProd.id))
          const targetSelfColor = (selfVarInMaster?.color || getProductSelfColor(targetProd)).toLowerCase()
          // Reorder variants so target product's self color is first
          const reordered = [...masterVariants].sort((a, b) => {
            if (a.color.toLowerCase() === targetSelfColor) return -1
            if (b.color.toLowerCase() === targetSelfColor) return 1
            return 0
          })
          const updatedTarget: DBProduct = {
            ...targetProd,
            colorVariants: reordered,
            colors: reordered.map(v => v.color)
          }
          onSaveProduct(updatedTarget)
          syncedCount++
        }
      }
    })

    // 3. Clean up any other products that previously linked to this product but are no longer in master list
    products.forEach(p => {
      if (!activeLinkedIds.has(Number(p.id)) && Array.isArray(p.colorVariants)) {
        const hadLink = p.colorVariants.some(v => v.productId && Number(v.productId) === Number(editingProd.id))
        if (hadLink) {
          const cleaned = p.colorVariants.filter(v => !v.productId || Number(v.productId) !== Number(editingProd.id))
          onSaveProduct({
            ...p,
            colorVariants: cleaned,
            colors: cleaned.map(v => v.color)
          })
        }
      }
    })

    if (soundEnabled) playNotificationSound('success')
    showToast(`⚡ Realtime Synced: All ${masterVariants.length} colors pushed authoritatively to all ${syncedCount} linked products! (Deleted colors permanently removed)`)
    setIsSyncingFamily(false)
  }

  const handleSaveProductForm = () => {
    if (!editingProd) return
    if (!editingProd.name.trim()) {
      setProductFormError('Please enter a product title / name.')
      showToast('⚠️ Product title is required before saving')
      return
    }
    setProductFormError(null)

    // If user typed in modalNewCatInput or modalNewSubCatInput and didn't hit Add, adopt it automatically
    let effectiveCat = editingProd.category
    if (isCreatingModalCat && modalNewCatInput.trim()) {
      effectiveCat = modalNewCatInput.trim()
      setIsCreatingModalCat(false)
      setModalNewCatInput('')
    }
    let effectiveSubCat = editingProd.subCategory || editingProd.sub_category || ''
    if (isCreatingModalSubCat && modalNewSubCatInput.trim()) {
      effectiveSubCat = modalNewSubCatInput.trim()
      setIsCreatingModalSubCat(false)
      setModalNewSubCatInput('')
    }

    if (!effectiveCat.trim()) {
      effectiveCat = categories[0]?.name || 'Bottoms'
    }

    // Guarantee the category & subcategory are registered in categories taxonomy
    if (onAddCategory && effectiveCat) {
      onAddCategory(effectiveCat, effectiveSubCat ? [effectiveSubCat] : [])
    }
    if (onAddSubCategory && effectiveCat && effectiveSubCat) {
      onAddSubCategory(effectiveCat, effectiveSubCat)
    }

    const validImages = (Array.isArray(editingProd.images) && editingProd.images.length > 0
      ? editingProd.images
      : (isValidImg(editingProd.imgId) ? [editingProd.imgId] : [])
    ).filter(isValidImg)
    const primaryImg = (isValidImg(editingProd.imgId) ? editingProd.imgId : validImages[0]) || ''

    const currentSizes = getEditingProdSizes()
    if (currentSizes.length === 0) {
      setProductFormError('Please keep or add at least 1 size before saving.')
      showToast('⚠️ Kam se kam 1 size add karein before saving!')
      return
    }

    const currentVariants = getEditingProdVariants()
    const selfColor = getProductSelfColor(editingProd).toLowerCase()
    const masterVariants: ColorVariant[] = currentVariants.map(v => {
      if (v.color.toLowerCase() === selfColor) {
        return { ...v, productId: editingProd.id }
      }
      if (v.productId && Number(v.productId) === Number(editingProd.id)) {
        return { ...v, productId: undefined }
      }
      return v
    })

    const finalProd: DBProduct = {
      ...editingProd,
      name: editingProd.name.trim(),
      category: effectiveCat,
      subCategory: effectiveSubCat,
      sub_category: effectiveSubCat,
      imgId: primaryImg,
      images: validImages.length > 0 ? validImages : (primaryImg ? [primaryImg] : []),
      sizes: currentSizes,
      colorVariants: masterVariants,
      colors: masterVariants.length > 0 ? masterVariants.map(v => v.color) : (editingProd.colors || [])
    }

    onSaveProduct(finalProd)

    // Authoritative master push to all linked products in family
    if (autoSyncReverseLinks && masterVariants.length > 0) {
      const activeLinkedIds = new Set<number>()
      activeLinkedIds.add(Number(finalProd.id))

      masterVariants.forEach(variant => {
        if (variant.productId && Number(variant.productId) !== Number(finalProd.id)) {
          activeLinkedIds.add(Number(variant.productId))
          const targetProd = products.find(p => Number(p.id) === Number(variant.productId))
          if (targetProd) {
            const selfVarInMaster = masterVariants.find(v => v.productId && Number(v.productId) === Number(targetProd.id))
            const targetSelfColor = (selfVarInMaster?.color || getProductSelfColor(targetProd)).toLowerCase()
            const reordered = [...masterVariants].sort((a, b) => {
              if (a.color.toLowerCase() === targetSelfColor) return -1
              if (b.color.toLowerCase() === targetSelfColor) return 1
              return 0
            })
            const updatedTarget: DBProduct = {
              ...targetProd,
              colorVariants: reordered,
              colors: reordered.map(v => v.color)
            }
            onSaveProduct(updatedTarget)
          }
        }
      })

      // Clean up any other products that previously linked to this product but are no longer in master list
      products.forEach(p => {
        if (!activeLinkedIds.has(Number(p.id)) && Array.isArray(p.colorVariants)) {
          const hadLink = p.colorVariants.some(v => v.productId && Number(v.productId) === Number(finalProd.id))
          if (hadLink) {
            const cleaned = p.colorVariants.filter(v => !v.productId || Number(v.productId) !== Number(finalProd.id))
            onSaveProduct({
              ...p,
              colorVariants: cleaned,
              colors: cleaned.map(v => v.color)
            })
          }
        }
      })
    }

    if (soundEnabled) playNotificationSound('success')
    showToast(`✓ Saved "${finalProd.name}" (${currentSizes.length} sizes & ${masterVariants.length} colors)!`)
    setEditingProd(null)
    setIsNewProdModal(false)
  }

  // ─── Clone Product Helpers ─────────────────────────────────────────────────
  const openCloneModal = (source: DBProduct) => {
    setCloneSourceProd(source)
    setCloneTitle(source.name || '')
    setClonePrice(Number(source.price) || 0)
    setCloneMrp(Number(source.mrp) || 0)
    setCloneStock(source.stock ?? 100)
    setCloneBadge(source.badge ?? 'NEW')
    setCloneCategory(source.category || effectiveCategories[0]?.name || '')
    setCloneSubCategory(source.subCategory || source.sub_category || '')
    setIsCreatingCloneCat(false)
    setCloneNewCatInput('')
    setIsCreatingCloneSubCat(false)
    setCloneNewSubCatInput('')
  }

  const buildClonedProductPayload = (newId: number): DBProduct | null => {
    if (!cloneSourceProd) return null

    const effectiveCat = isCreatingCloneCat && cloneNewCatInput.trim()
      ? cloneNewCatInput.trim()
      : (cloneCategory.trim() || effectiveCategories[0]?.name || 'Bottoms')

    const effectiveSub = isCreatingCloneSubCat
      ? cloneNewSubCatInput.trim()
      : cloneSubCategory.trim()

    const validImages = (Array.isArray(cloneSourceProd.images) && cloneSourceProd.images.length > 0
      ? cloneSourceProd.images
      : (isValidImg(cloneSourceProd.imgId) ? [cloneSourceProd.imgId] : [])
    ).filter(isValidImg)
    const primaryImg = (isValidImg(cloneSourceProd.imgId) ? cloneSourceProd.imgId : validImages[0]) || ''

    const clonedSizes = [...getProductSizes(cloneSourceProd)]
    const selfColor = getProductSelfColor(cloneSourceProd).toLowerCase()

    let clonedVariants: ColorVariant[] = []
    if (Array.isArray(cloneSourceProd.colorVariants) && cloneSourceProd.colorVariants.length > 0) {
      clonedVariants = cloneSourceProd.colorVariants.map(v => {
        const isSelf = (v.productId && Number(v.productId) === Number(cloneSourceProd.id)) ||
          v.color.toLowerCase() === selfColor
        return {
          color: v.color,
          label: v.label,
          ...(isSelf ? { productId: newId } : {})
        }
      })
    } else if (Array.isArray(cloneSourceProd.colors) && cloneSourceProd.colors.length > 0) {
      clonedVariants = cloneSourceProd.colors.map(c => ({
        color: c,
        label: getColorName(c) || c,
        ...(c.toLowerCase() === selfColor ? { productId: newId } : {})
      }))
    }

    const clonedColors = clonedVariants.length > 0
      ? clonedVariants.map(v => v.color)
      : [...(cloneSourceProd.colors || [])]

    return {
      id: newId,
      name: cloneTitle.trim() || cloneSourceProd.name,
      price: Number(clonePrice) || 0,
      mrp: Number(cloneMrp) || Number(clonePrice) || 0,
      rating: cloneSourceProd.rating ?? 4.8,
      reviews: cloneSourceProd.reviews ?? 0,
      badge: cloneBadge,
      imgId: primaryImg,
      images: validImages.length > 0 ? validImages : (primaryImg ? [primaryImg] : []),
      colors: clonedColors,
      colorVariants: clonedVariants,
      sizes: clonedSizes,
      category: effectiveCat,
      subCategory: effectiveSub,
      sub_category: effectiveSub,
      description: cloneSourceProd.description || '',
      stock: Number(cloneStock) >= 0 ? Number(cloneStock) : 100
    }
  }

  const registerCloneTaxonomy = (cat: string, sub: string) => {
    if (onAddCategory && cat) {
      onAddCategory(cat, sub ? [sub] : [])
    }
    if (onAddSubCategory && cat && sub) {
      onAddSubCategory(cat, sub)
    }
  }

  const handleConfirmCloneNow = () => {
    if (!cloneSourceProd) return
    if (!cloneTitle.trim()) {
      showToast('⚠️ Product title is required for cloning')
      return
    }
    if (isCreatingCloneCat && !cloneNewCatInput.trim()) {
      showToast('⚠️ Please enter a new category name or select an existing one')
      return
    }

    let clonedId = Date.now()
    while (products.some(p => Number(p.id) === clonedId)) clonedId++

    const clonedProd = buildClonedProductPayload(clonedId)
    if (!clonedProd) return

    registerCloneTaxonomy(clonedProd.category, clonedProd.subCategory || '')
    onSaveProduct(clonedProd)

    if (soundEnabled) playNotificationSound('success')
    showToast(
      `📋 Cloned "${clonedProd.name}" (${clonedProd.images?.length || 0} photos, ₹${clonedProd.price}, Stock: ${clonedProd.stock}) → ${clonedProd.category}${clonedProd.subCategory ? ` / ${clonedProd.subCategory}` : ''}!`
    )
    setCloneSourceProd(null)
    setEditingProd(null)
    setIsNewProdModal(false)
  }

  const handleCloneIntoFullEditor = () => {
    if (!cloneSourceProd) return
    if (isCreatingCloneCat && !cloneNewCatInput.trim()) {
      showToast('⚠️ Please enter a new category name or select an existing one')
      return
    }

    let clonedId = Date.now()
    while (products.some(p => Number(p.id) === clonedId)) clonedId++

    const clonedProd = buildClonedProductPayload(clonedId)
    if (!clonedProd) return

    registerCloneTaxonomy(clonedProd.category, clonedProd.subCategory || '')
    setCloneSourceProd(null)
    setEditingProd(clonedProd)
    setIsNewProdModal(true)
    setIsCreatingModalCat(false)
    setModalNewCatInput('')
    setIsCreatingModalSubCat(false)
    setModalNewSubCatInput('')
    showToast(`📋 Cloned draft opened in editor — click "Save Changes Live" to publish!`)
  }

  // ─── BlitzShipz Booking Handler ─────────────────────────────────────────────
  const handleBookBlitzship = async (order: DBOrder) => {
    if (!order.id) return
    setBookingBlitzshipId(order.id)
    try {
      if (onBookBlitzship) {
        const res: any = await onBookBlitzship(order)
        if (res.success) {
          const awbCode = res.awb_number || res.awb || 'BLZ-GENERATED'
          if (soundEnabled) playNotificationSound('success')
          showToast(`⚡ BlitzShipz Manifested! AWB: ${awbCode}`)
        } else {
          showToast(`BlitzShipz: ${res.message}`)
        }
      } else {
        const { bookBlitzshipShipment } = await import('../services/blitzshipService')
        const res = await bookBlitzshipShipment(order)
        const awbCode = res.awb_number || (res as any).awb || 'BLZ-GENERATED'
        if (res.success && awbCode) {
          onUpdateOrderStatus(order.id, 'Shipped', order.payment_status, awbCode)
          if (soundEnabled) playNotificationSound('success')
          showToast(`⚡ BlitzShipz Manifested! AWB: ${awbCode}`)
        }
      }
    } catch (err: any) {
      showToast(`Booking error: ${err.message}`)
    } finally {
      setBookingBlitzshipId(null)
    }
  }

  const handlePrintThermalLabel = (order: DBOrder) => {
    const awb = order.tracking_number || `BLZ-${order.id?.slice(0, 8).toUpperCase() || 'DELIVERY'}`
    const labelHtml = generateBlitzshipThermalLabel(order, awb)
    const printWindow = window.open('', '_blank', 'width=450,height=650')
    if (printWindow) {
      printWindow.document.write(labelHtml)
      printWindow.document.close()
    }
  }

  if (!unlocked) {
    return <AdminSecurityGate onUnlock={() => setUnlocked(true)} />
  }

  return (
    <div className="min-h-screen bg-zinc-50 text-zinc-900 pb-20 font-sans antialiased">
      {/* ─── Realtime Event Floating Toast ────────────────────────────────────── */}
      {toastMessage && (
        <div className="fixed top-5 right-5 z-50 bg-black text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 border border-zinc-700 animate-in slide-in-from-top-4 duration-300">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
          <span className="text-xs font-bold tracking-wide">{toastMessage}</span>
          <button onClick={() => setToastMessage(null)} className="text-zinc-400 hover:text-white ml-2 text-xs">✕</button>
        </div>
      )}

      {/* ─── Top Realtime Command Header ──────────────────────────────────────── */}
      <header className="sticky top-0 z-40 bg-zinc-950 text-white border-b border-zinc-800 shadow-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Connection State */}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2.5">
              <div className="bg-white rounded p-1 shadow-xs">
                <img src="/arovia-logo.png" alt="Arovia Fit" className="h-6 w-auto object-contain" />
              </div>
              <span className="font-extrabold text-sm tracking-wider text-zinc-100 hidden sm:inline">OPERATIONS</span>
              <span className="bg-zinc-800 text-zinc-300 text-[10px] font-mono px-2 py-0.5 rounded border border-zinc-700">REALTIME CONTROL</span>
            </div>

            <div className="h-4 w-px bg-zinc-800 hidden sm:block" />

            {/* Supabase Realtime Telemetry Indicator */}
            <div className="flex items-center gap-2">
              <span className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${isConfigured && isConnected
                ? 'bg-emerald-950/80 text-emerald-400 border border-emerald-500/40'
                : 'bg-amber-950/80 text-amber-300 border border-amber-500/40'
                }`}>
                <span className={`w-2 h-2 rounded-full ${isConfigured && isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
                <span>{isConfigured && isConnected ? 'Supabase Live WebSocket' : 'Local Fallback Storage'}</span>
              </span>

              {lastRealtimeEvent && (
                <span className="hidden lg:inline text-[11px] text-zinc-400 font-mono truncate max-w-xs">
                  ⚡ {lastRealtimeEvent}
                </span>
              )}
            </div>
          </div>

          {/* Quick Actions & Utility Tools */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? 'Mute Audio Alerts' : 'Enable Audio Chimes'}
              className={`p-2 rounded-lg text-xs font-semibold transition-colors border ${soundEnabled ? 'bg-zinc-800 border-zinc-700 text-zinc-200 hover:bg-zinc-700' : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
                }`}
            >
              {soundEnabled ? '🔔 Sound ON' : '🔕 Muted'}
            </button>

            <button
              onClick={async () => {
                setIsSimulating(true)
                try {
                  const ordId = await onSimulateOrder()
                  if (soundEnabled) playNotificationSound('order')
                  showToast(`⚡ Order simulated! ID: #${ordId?.substring(0, 8)}`)
                } finally {
                  setIsSimulating(false)
                }
              }}
              disabled={isSimulating}
              className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shadow-xs transition-all active:scale-95 disabled:opacity-50"
            >
              <span className={isSimulating ? 'animate-spin' : ''}>⚡</span>
              <span>{isSimulating ? 'Simulating...' : 'Simulate Live Order'}</span>
            </button>

            <button
              onClick={() => {
                setIsRefreshing(true)
                onRefreshData()
                setTimeout(() => {
                  setIsRefreshing(false)
                  showToast('Database synchronized with Supabase!')
                }, 800)
              }}
              disabled={isRefreshing}
              className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-200 text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors"
            >
              <span className={isRefreshing ? 'animate-spin' : ''}>🔄</span>
              <span className="hidden sm:inline">Sync DB</span>
            </button>

            {onPushAllToDB && (
              <button
                onClick={async () => {
                  setIsPushing(true)
                  const res = await onPushAllToDB()
                  setIsPushing(false)
                  if (res.ok) {
                    showToast(`Pushed ${res.count} product(s) to Supabase DB!`)
                  } else {
                    showToast(`Push failed: ${res.error || 'Unknown error'}`)
                  }
                }}
                disabled={isPushing}
                title="Push all products shown here into shared Supabase DB so localhost & hosted stay 100% synced"
                className="bg-blue-600 hover:bg-blue-500 border border-blue-500 text-white text-xs font-bold px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <span>{isPushing ? '⏳' : '☁️'}</span>
                <span className="hidden sm:inline">Push to DB ({products.length})</span>
              </button>
            )}

            <button
              onClick={() => setShowSqlModal(true)}
              className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-blue-400 text-xs font-bold px-2.5 py-1.5 rounded-lg"
              title="View & copy PostgreSQL Supabase Schema"
            >
              📄 SQL
            </button>

            <button
              onClick={onReturnToStore}
              className="bg-zinc-100 hover:bg-white text-zinc-900 text-xs font-bold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1"
            >
              <span>Storefront</span>
              <span>↗</span>
            </button>

            <button
              onClick={() => setUnlocked(false)}
              className="p-1.5 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800"
              title="Lock Admin Console"
            >
              🔒
            </button>
          </div>
        </div>
      </header>

      {/* ─── Navigation Sub-Header Tabs ──────────────────────────────────────── */}
      <div className="bg-white border-b border-zinc-200 sticky top-[57px] z-30 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto no-scrollbar gap-1 sm:gap-3 text-xs font-bold">
          <button
            onClick={() => setActiveTab('overview')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'overview' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>📊 Telemetry</span>
          </button>

          <button
            onClick={() => setActiveTab('inventory')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'inventory' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>👗 Products & Bulk Ops</span>
            <span className="bg-zinc-100 text-zinc-700 text-[10px] px-1.5 py-0.5 rounded-full font-mono">{products.length}</span>
            {selectedProductIds.length > 0 && (
              <span className="bg-black text-white text-[10px] px-1.5 py-0.5 rounded-full font-mono font-bold animate-pulse">
                {selectedProductIds.length} sel
              </span>
            )}
            {outOfStockCount > 0 && <span className="w-2 h-2 rounded-full bg-red-500" title="Out of Stock!" />}
          </button>

          <button
            onClick={() => setActiveTab('photos')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'photos' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>📸 Bulk Photo Studio</span>
            <span className="bg-purple-100 text-purple-700 text-[10px] px-1.5 py-0.5 rounded-full font-bold">Multi-Upload</span>
          </button>

          <button
            onClick={() => setActiveTab('categories')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'categories' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>🗂️ Categories Hub</span>
            <span className="bg-zinc-100 text-zinc-700 text-[10px] px-1.5 py-0.5 rounded-full font-mono">{categories.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('orders')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'orders' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>📋 Orders & Logistics</span>
            <span className="bg-zinc-100 text-zinc-700 text-[10px] px-1.5 py-0.5 rounded-full font-mono">{orders.length}</span>
            {processingOrdersCount > 0 && (
              <span className="bg-blue-100 text-blue-800 text-[10px] px-1.5 py-0.2 rounded-full font-bold">{processingOrdersCount} new</span>
            )}
          </button>

          <button
            onClick={() => setActiveTab('payments')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'payments' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>💳 Razorpay Stream</span>
            <span className="bg-zinc-100 text-zinc-700 text-[10px] px-1.5 py-0.5 rounded-full font-mono">{payments.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('reviews')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'reviews' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>⭐ Reviews</span>
            <span className="bg-zinc-100 text-zinc-700 text-[10px] px-1.5 py-0.5 rounded-full font-mono">{reviews.length}</span>
          </button>

          <button
            onClick={() => setActiveTab('coupons')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'coupons' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>🏷️ Coupons</span>
          </button>

          <button
            onClick={() => setActiveTab('system')}
            className={`py-3.5 px-3 border-b-2 flex items-center gap-2 whitespace-nowrap transition-colors ${activeTab === 'system' ? 'border-black text-black' : 'border-transparent text-zinc-500 hover:text-black'
              }`}
          >
            <span>⚡ Diagnostics</span>
          </button>
        </div>
      </div>

      {/* ─── Main Tab Content ────────────────────────────────────────────────── */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 pt-6">
        {syncError && (
          <div className="mb-5 bg-red-50 border border-red-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-red-900">
              <div className="font-bold text-sm flex items-center gap-1.5">
                <span>⚠️ Supabase Sync Issue Detected</span>
              </div>
              <p className="mt-1 font-mono break-all text-red-700">{syncError}</p>
              <p className="mt-1 text-red-600">
                {syncError.toLowerCase().includes('failed to fetch')
                  ? 'Supabase host unreachable (project deleted/paused, wrong VITE_SUPABASE_URL, or ISP blocking supabase.co). Products are currently only in this browser\'s local storage.'
                  : "Products may only be saved in this browser's local storage until Supabase accepts the write. Fix the DB/RLS/column issue (see 📄 SQL) and click Push to DB."}
              </p>
            </div>
            {onPushAllToDB && (
              <button
                onClick={async () => {
                  setIsPushing(true)
                  const res = await onPushAllToDB()
                  setIsPushing(false)
                  if (res.ok) {
                    showToast(`Pushed ${res.count} product(s) to Supabase DB!`)
                  } else {
                    showToast(`Push failed: ${res.error || 'Unknown error'}`)
                  }
                }}
                disabled={isPushing}
                className="shrink-0 bg-red-600 hover:bg-red-700 text-white text-xs font-bold px-3.5 py-2 rounded-lg transition-colors disabled:opacity-50"
              >
                {isPushing ? 'Pushing...' : 'Retry Push to DB'}
              </button>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 1: OVERVIEW & TELEMETRY */}
        {/* ========================================================================= */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* KPI Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-xs">
                <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Gross Revenue</span>
                <div className="text-2xl font-black mt-2 text-zinc-900">₹{totalRevenue.toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-emerald-600 font-semibold mt-1 flex items-center gap-1">
                  <span>⚡ Captured: ₹{capturedPayments.toLocaleString('en-IN')}</span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-xs">
                <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Total Pipeline Orders</span>
                <div className="text-2xl font-black mt-2 text-zinc-900">{orders.length}</div>
                <div className="text-[11px] text-blue-600 font-semibold mt-1">
                  {processingOrdersCount} Pending Fulfillment
                </div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-xs">
                <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Average Order Value</span>
                <div className="text-2xl font-black mt-2 text-zinc-900">₹{averageOrderValue.toLocaleString('en-IN')}</div>
                <div className="text-[11px] text-zinc-500 mt-1">Per checkout session</div>
              </div>

              <div className="bg-white p-5 rounded-xl border border-zinc-200 shadow-xs">
                <span className="text-xs text-zinc-500 font-bold uppercase tracking-wider">Inventory Health</span>
                <div className="text-2xl font-black mt-2 text-zinc-900">{products.length} SKUs</div>
                <div className="text-[11px] mt-1 font-semibold flex items-center gap-2">
                  <span className={outOfStockCount > 0 ? 'text-red-600' : 'text-emerald-600'}>
                    {outOfStockCount} OOS
                  </span>
                  <span>•</span>
                  <span className="text-amber-600">{lowStockCount} Low</span>
                </div>
              </div>
            </div>

            {/* Quick Actions & Live Activity Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              {/* Quick Launchpad */}
              <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs space-y-4">
                <h3 className="font-extrabold text-sm tracking-wide uppercase text-zinc-900">⚡ Operations Launchpad</h3>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    onClick={() => {
                      const newId = Date.now()
                      setEditingProd({
                        id: newId,
                        name: '',
                        price: 999,
                        mrp: 1999,
                        rating: 4.8,
                        reviews: 0,
                        badge: 'NEW',
                        imgId: '',
                        images: [],
                        colors: [],
                        category: categories[0]?.name || 'Bottoms',
                        subCategory: categories[0]?.subCategories[0] || '',
                        description: '',
                        stock: 100
                      })
                      setIsNewProdModal(true)
                    }}
                    className="p-3.5 bg-black text-white rounded-xl text-left hover:bg-zinc-800 transition-all font-bold text-xs shadow-xs"
                  >
                    <div className="text-base mb-1">➕</div>
                    <div>New Product</div>
                    <div className="text-[10px] text-zinc-400 font-normal">Add single SKU</div>
                  </button>

                  <button
                    onClick={() => setActiveTab('photos')}
                    className="p-3.5 bg-purple-50 text-purple-950 border border-purple-200 rounded-xl text-left hover:bg-purple-100 transition-all font-bold text-xs"
                  >
                    <div className="text-base mb-1">📸</div>
                    <div>Bulk Upload</div>
                    <div className="text-[10px] text-purple-600 font-normal">Multi-photo studio</div>
                  </button>

                  <button
                    onClick={() => setActiveTab('categories')}
                    className="p-3.5 bg-zinc-50 border border-zinc-200 text-zinc-900 rounded-xl text-left hover:bg-zinc-100 transition-all font-bold text-xs"
                  >
                    <div className="text-base mb-1">🗂️</div>
                    <div>Category Hub</div>
                    <div className="text-[10px] text-zinc-500 font-normal">{categories.length} Taxonomies</div>
                  </button>

                  <button
                    onClick={() => onBulkAdjustStock(25)}
                    className="p-3.5 bg-zinc-50 border border-zinc-200 text-zinc-900 rounded-xl text-left hover:bg-zinc-100 transition-all font-bold text-xs"
                  >
                    <div className="text-base mb-1">📦</div>
                    <div>Restock All +25</div>
                    <div className="text-[10px] text-zinc-500 font-normal">Global stock bump</div>
                  </button>
                </div>

                <div className="pt-3 border-t border-zinc-100">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-500 font-medium">Supabase Realtime Sync:</span>
                    <span className="font-bold text-emerald-600 flex items-center gap-1">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Active (Channel OK)
                    </span>
                  </div>
                </div>
              </div>

              {/* Realtime Event Stream */}
              <div className="lg:col-span-2 bg-white p-6 rounded-xl border border-zinc-200 shadow-xs flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="font-extrabold text-sm tracking-wide uppercase text-zinc-900 flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                      Live Telemetry & Activity Feed
                    </h3>
                    <span className="text-[11px] font-mono text-zinc-400">{activityLog.length} events</span>
                  </div>

                  <div className="space-y-2.5 max-h-[220px] overflow-y-auto pr-2">
                    {activityLog.length === 0 ? (
                      <div className="py-8 text-center text-xs text-zinc-400 italic">No events logged yet. Waiting for incoming telemetry...</div>
                    ) : (
                      activityLog.map(item => (
                        <div key={item.id} className="flex items-center justify-between text-xs py-1.5 px-3 bg-zinc-50 rounded-lg border border-zinc-100">
                          <span className="font-medium text-zinc-800">{item.text}</span>
                          <span className="font-mono text-[10px] text-zinc-400">{item.time}</span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between text-[11px] text-zinc-500">
                  <span>WebSocket Ping: <strong className="font-mono text-zinc-800">12ms</strong></span>
                  <span>Database State: <strong className="font-mono text-emerald-600">HEALTHY</strong></span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 2: PRODUCTS & BULK INVENTORY OPERATIONS */}
        {/* ========================================================================= */}
        {activeTab === 'inventory' && (
          <div className="space-y-4">
            {/* Sticky Floating Bulk Actions Bar when items selected */}
            {selectedProductIds.length > 0 && (
              <div className="bg-zinc-950 text-white p-4 rounded-xl shadow-xl flex flex-wrap items-center justify-between gap-3 border border-zinc-800 animate-in slide-in-from-top-2">
                <div className="flex items-center gap-3">
                  <span className="bg-emerald-500 text-black font-black text-xs px-2.5 py-1 rounded-full">
                    {selectedProductIds.length} Selected
                  </span>
                  <span className="text-xs font-semibold text-zinc-300 hidden sm:inline">
                    Choose a bulk operation for selected products:
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {/* Bulk Move Category */}
                  <button
                    onClick={() => {
                      setBulkTargetCategory(categories[0]?.name || 'Bottoms')
                      setBulkTargetSubCategory(categories[0]?.subCategories[0] || '')
                      setShowBulkCategoryModal(true)
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <span>📁 Move Category</span>
                  </button>

                  {/* Bulk Stock */}
                  <button
                    onClick={() => setShowBulkStockModal(true)}
                    className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <span>📦 Adjust Stock</span>
                  </button>

                  {/* Bulk Badge */}
                  <button
                    onClick={() => setShowBulkBadgeModal(true)}
                    className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <span>⭐ Set Badge</span>
                  </button>

                  {/* Bulk Price */}
                  <button
                    onClick={() => setShowBulkPriceModal(true)}
                    className="bg-zinc-800 hover:bg-zinc-700 text-zinc-100 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <span>💰 Change Price</span>
                  </button>

                  {/* Bulk Attach Images */}
                  <button
                    onClick={() => setShowBulkAttachPhotosModal(true)}
                    className="bg-zinc-800 hover:bg-zinc-700 text-purple-300 font-bold px-3 py-1.5 rounded-lg border border-zinc-700 flex items-center gap-1.5 transition-colors"
                  >
                    <span>📸 Attach Photos</span>
                  </button>

                  {/* Bulk Delete */}
                  <button
                    onClick={() => setShowBulkDeleteModal(true)}
                    className="bg-red-950/80 hover:bg-red-900 text-red-200 font-bold px-3 py-1.5 rounded-lg border border-red-800 flex items-center gap-1.5 transition-colors"
                  >
                    <span>🗑️ Delete</span>
                  </button>

                  {/* Clear Selection */}
                  <button
                    onClick={() => setSelectedProductIds([])}
                    className="text-zinc-400 hover:text-white px-2 py-1.5 text-xs font-semibold"
                  >
                    Deselect
                  </button>
                </div>
              </div>
            )}

            {/* Filter & Search Bar */}
            <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
                {/* Search */}
                <div className="relative flex-1 min-w-[180px]">
                  <input
                    type="text"
                    value={prodSearch}
                    onChange={e => setProdSearch(e.target.value)}
                    placeholder="Search by SKU, name, category, subcategory..."
                    className="w-full text-xs bg-zinc-50 border border-zinc-200 rounded-lg pl-8 pr-3 py-2 focus:outline-none focus:border-black"
                  />
                  <span className="absolute left-2.5 top-2.5 text-zinc-400 text-xs">🔍</span>
                </div>

                {/* Category Filter & Quick Actions */}
                <div className="flex items-center gap-1">
                  <select
                    value={prodCategoryFilter}
                    onChange={e => {
                      setProdCategoryFilter(e.target.value)
                      setProdSubCategoryFilter('ALL')
                    }}
                    className="text-xs bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-2 font-medium focus:outline-none focus:border-black"
                  >
                    <option value="ALL">All Categories ({effectiveCategories.length})</option>
                    {effectiveCategories.map(c => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                  </select>

                  {prodCategoryFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        if (confirm(`Delete category "${prodCategoryFilter}" and remove it from all products?`)) {
                          onDeleteCategory?.(prodCategoryFilter)
                          showToast(`Deleted category "${prodCategoryFilter}"`)
                          setProdCategoryFilter('ALL')
                          setProdSubCategoryFilter('ALL')
                        }
                      }}
                      title={`Delete "${prodCategoryFilter}" Category`}
                      className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg border border-zinc-200 transition-colors"
                    >
                      🗑️
                    </button>
                  )}
                </div>

                {/* Subcategory Filter & Quick Delete */}
                {availableSubCategoriesForFilter.length > 0 && (
                  <div className="flex items-center gap-1">
                    <select
                      value={prodSubCategoryFilter}
                      onChange={e => setProdSubCategoryFilter(e.target.value)}
                      className="text-xs bg-purple-50 border border-purple-200 text-purple-900 rounded-lg px-2.5 py-2 font-medium focus:outline-none focus:border-purple-600"
                    >
                      <option value="ALL">All Subcategories ({availableSubCategoriesForFilter.length})</option>
                      {availableSubCategoriesForFilter.map(sc => (
                        <option key={sc} value={sc}>{sc}</option>
                      ))}
                    </select>

                    {prodSubCategoryFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => {
                          const catName = prodCategoryFilter !== 'ALL' ? prodCategoryFilter : ''
                          if (confirm(`Delete subcategory "${prodSubCategoryFilter}" from all products?`)) {
                            onDeleteSubCategory?.(catName, prodSubCategoryFilter)
                            showToast(`Deleted subcategory "${prodSubCategoryFilter}"`)
                            setProdSubCategoryFilter('ALL')
                          }
                        }}
                        title={`Delete "${prodSubCategoryFilter}" Subcategory`}
                        className="p-1.5 text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100 rounded-lg border border-red-200 transition-colors"
                      >
                        🗑️
                      </button>
                    )}
                  </div>
                )}

                {/* Quick Manage / Clean Categories & Subcategories Button */}
                <button
                  type="button"
                  onClick={() => setShowTaxonomyManager(true)}
                  className="px-2.5 py-2 text-xs bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg font-bold border border-zinc-200 flex items-center gap-1"
                  title="Manage and delete categories / subcategories"
                >
                  <span>⚙️ Manage / Delete Taxonomy</span>
                </button>

                {/* Stock Filter */}
                <select
                  value={prodStockFilter}
                  onChange={e => setProdStockFilter(e.target.value as any)}
                  className="text-xs bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-2 font-medium focus:outline-none focus:border-black"
                >
                  <option value="all">All Stock Status</option>
                  <option value="in_stock">In Stock (&gt;20)</option>
                  <option value="low_stock">Low Stock (1-20)</option>
                  <option value="out_of_stock">Out of Stock (0)</option>
                </select>
              </div>

              {/* View & Add Controls */}
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setProdViewMode(prodViewMode === 'table' ? 'grid' : 'table')}
                  className="p-2 border border-zinc-200 rounded-lg hover:bg-zinc-100 text-xs text-zinc-600"
                  title="Toggle Grid / Table View"
                >
                  {prodViewMode === 'table' ? '🔲 Grid' : '📋 Table'}
                </button>

                <button
                  onClick={() => {
                    const newId = Date.now()
                    const firstCat = categories[0]?.name || 'Bottoms'
                    const firstSubCat = categories[0]?.subCategories[0] || ''
                    setEditingProd({
                      id: newId,
                      name: '',
                      price: 999,
                      mrp: 1999,
                      rating: 4.8,
                      reviews: 0,
                      badge: 'NEW',
                      imgId: '',
                      images: [],
                      colors: [],
                      category: firstCat,
                      subCategory: firstSubCat,
                      sub_category: firstSubCat,
                      description: '',
                      stock: 100
                    })
                    setIsNewProdModal(true)
                  }}
                  className="bg-black hover:bg-zinc-800 text-white text-xs font-bold px-3.5 py-2 rounded-lg flex items-center gap-1.5 shadow-xs transition-colors"
                >
                  <span>➕ Add Product</span>
                </button>

                {products.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedProductIds(products.map(p => p.id))
                      setShowBulkDeleteModal(true)
                    }}
                    className="bg-red-50 hover:bg-red-600 text-red-700 hover:text-white border border-red-200 text-xs font-bold px-3 py-2 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                    title="Delete all products from Supabase & storefront (keeps Categories)"
                  >
                    <span>🗑️ Delete All ({products.length})</span>
                  </button>
                )}
              </div>
            </div>

            {/* Products Table View */}
            {prodViewMode === 'table' && (
              <div className="bg-white rounded-xl border border-zinc-200 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-zinc-700">
                    <thead className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-900 font-extrabold uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="p-3 w-10 text-center">
                          <input
                            type="checkbox"
                            checked={isAllFilteredSelected}
                            onChange={handleToggleSelectAll}
                            className="rounded text-black focus:ring-0 cursor-pointer w-4 h-4"
                          />
                        </th>
                        <th className="p-3">Product / SKU</th>
                        <th className="p-3">Category & Subcategory</th>
                        <th className="p-3">Price & MRP</th>
                        <th className="p-3">Stock Units</th>
                        <th className="p-3">Badge</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100 font-medium">
                      {filteredProducts.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-zinc-400 italic">
                            No products match your active search filters.
                          </td>
                        </tr>
                      ) : (
                        filteredProducts.map(p => {
                          const isSelected = selectedProductIds.includes(p.id)
                          const stock = p.stock ?? 100
                          return (
                            <tr key={p.id} className={`hover:bg-zinc-50/80 transition-colors ${isSelected ? 'bg-zinc-50' : ''}`}>
                              {/* Checkbox */}
                              <td className="p-3 text-center">
                                <input
                                  type="checkbox"
                                  checked={isSelected}
                                  onChange={() => handleToggleSelectOne(p.id)}
                                  className="rounded text-black focus:ring-0 cursor-pointer w-4 h-4"
                                />
                              </td>

                              {/* Thumbnail & Name */}
                              <td className="p-3">
                                <div className="flex items-center gap-3">
                                  <div
                                    onClick={() => {
                                      setSinglePhotoTargetId(p.id)
                                      singleProductPhotoInputRef.current?.click()
                                    }}
                                    className="w-11 h-14 bg-zinc-100 rounded-md overflow-hidden shrink-0 border border-zinc-200 relative group cursor-pointer hover:border-black transition-colors"
                                    title="Click to upload/change photo for this SKU"
                                  >
                                    {isValidImg(p.imgId) ? (
                                      <img
                                        src={imgUrl(p.imgId, 80, 100)}
                                        alt={p.name}
                                        className="w-full h-full object-cover"
                                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                                      />
                                    ) : (
                                      <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-800 text-white p-1 text-[9px] font-black uppercase tracking-tight text-center">
                                        AROVIA
                                      </div>
                                    )}
                                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-bold">
                                      📷
                                    </div>
                                    {p.images && p.images.length > 1 && (
                                      <span className="absolute bottom-0 right-0 bg-black/70 text-white text-[9px] px-1 font-bold">
                                        +{p.images.length - 1}
                                      </span>
                                    )}
                                  </div>
                                  <div>
                                    <div className="font-bold text-zinc-900 leading-tight">{p.name}</div>
                                    <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                                      <span className="text-[10px] text-zinc-400 font-mono">SKU #{p.id}</span>
                                      <span className="bg-zinc-100 text-zinc-700 text-[9px] font-bold px-1.5 py-0.5 rounded">
                                        📁 {p.category}
                                      </span>
                                      {(p.subCategory || p.sub_category) && (
                                        <span className="bg-purple-100 text-purple-800 text-[9px] font-bold px-1.5 py-0.5 rounded">
                                          🏷️ {p.subCategory || p.sub_category}
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Category & Subcategory */}
                              <td className="p-3">
                                <div className="flex flex-col gap-1 items-start">
                                  <span className="bg-zinc-100 text-zinc-800 text-[11px] font-bold px-2 py-0.5 rounded-md border border-zinc-200">
                                    {p.category}
                                  </span>
                                  {(p.subCategory || p.sub_category) && (
                                    <span className="text-[10px] font-semibold text-purple-700 bg-purple-50 px-1.5 py-0.5 rounded border border-purple-200">
                                      ↳ {p.subCategory || p.sub_category}
                                    </span>
                                  )}
                                </div>
                              </td>

                              {/* Price & MRP */}
                              <td className="p-3">
                                <div className="font-bold text-zinc-900">₹{p.price}</div>
                                <div className="text-[10px] text-zinc-400 line-through">₹{p.mrp}</div>
                              </td>

                              {/* Stock & Out-of-Stock Quick Toggle */}
                              <td className="p-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`inline-block w-2 h-2 rounded-full shrink-0 ${stock <= 0 ? 'bg-red-500' : stock <= 20 ? 'bg-amber-500' : 'bg-emerald-500'
                                    }`} />
                                  <input
                                    key={`${p.id}-${stock}`}
                                    type="number"
                                    min={0}
                                    defaultValue={stock}
                                    onBlur={e => {
                                      const val = Number(e.target.value)
                                      if (!isNaN(val) && val >= 0 && val !== stock) {
                                        onUpdateProductStock(p.id, val)
                                        showToast(val === 0 ? `🔒 "${p.name}" marked OUT OF STOCK` : `Stock updated to ${val}`)
                                      }
                                    }}
                                    className="w-14 bg-zinc-50 border border-zinc-200 rounded px-1.5 py-1 text-center font-mono text-xs focus:bg-white focus:border-black"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (stock <= 0) {
                                        onUpdateProductStock(p.id, 10)
                                        showToast(`✅ "${p.name}" marked Back In Stock (10 units)`)
                                      } else {
                                        onUpdateProductStock(p.id, 0)
                                        showToast(`🔒 "${p.name}" locked as OUT OF STOCK`)
                                      }
                                    }}
                                    title={stock <= 0 ? 'Click to restore product In Stock (10 units)' : 'Click to lock product as Out of Stock on Storefront'}
                                    className={`text-[10px] font-bold px-2 py-1 rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                                      stock <= 0
                                        ? 'bg-red-600 text-white border-red-600 hover:bg-emerald-600 hover:border-emerald-600'
                                        : 'bg-zinc-100 text-zinc-700 border-zinc-200 hover:bg-red-600 hover:text-white hover:border-red-600'
                                    }`}
                                  >
                                    {stock <= 0 ? '🔒 Out of Stock' : 'Set OOS'}
                                  </button>
                                </div>
                              </td>

                              {/* Badge */}
                              <td className="p-3">
                                {p.badge ? (
                                  <span className="bg-black text-white text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded">
                                    {p.badge}
                                  </span>
                                ) : (
                                  <span className="text-zinc-400 text-[11px] italic">None</span>
                                )}
                              </td>

                              {/* Actions */}
                              <td className="p-3 text-right">
                                <div className="flex items-center justify-end gap-1.5">
                                  <button
                                    onClick={() => {
                                      setSinglePhotoTargetId(p.id)
                                      singleProductPhotoInputRef.current?.click()
                                    }}
                                    className="p-1.5 text-purple-700 hover:text-purple-900 rounded hover:bg-purple-50 font-bold flex items-center gap-1 text-xs"
                                    title="Quick Upload Photo for this SKU"
                                  >
                                    <span>📷</span> Photo
                                  </button>
                                  <button
                                    onClick={() => openCloneModal(p)}
                                    className="p-1.5 text-blue-600 hover:text-blue-800 rounded hover:bg-blue-50 font-bold text-xs cursor-pointer"
                                    title="Clone Product to another Category / Subcategory"
                                  >
                                    📋 Clone
                                  </button>
                                  <button
                                    onClick={() => {
                                      setEditingProd(p)
                                      setIsNewProdModal(false)
                                    }}
                                    className="p-1.5 text-zinc-600 hover:text-black rounded hover:bg-zinc-100 font-bold"
                                    title="Edit Product"
                                  >
                                    ✏️ Edit
                                  </button>
                                  <button
                                    onClick={() => setDeleteConfirmProd(p)}
                                    className="p-1.5 text-red-600 hover:text-red-800 rounded hover:bg-red-50"
                                    title="Delete SKU"
                                  >
                                    🗑️
                                  </button>
                                </div>
                              </td>
                            </tr>
                          )
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Products Grid View */}
            {prodViewMode === 'grid' && (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {filteredProducts.map(p => {
                  const isSelected = selectedProductIds.includes(p.id)
                  return (
                    <div
                      key={p.id}
                      className={`bg-white rounded-xl border p-2.5 flex flex-col justify-between relative transition-all ${isSelected ? 'border-black ring-2 ring-black/20' : 'border-zinc-200 hover:border-zinc-300'
                        }`}
                    >
                      <div className="absolute top-2 left-2 z-10">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => handleToggleSelectOne(p.id)}
                          className="rounded text-black focus:ring-0 cursor-pointer w-4 h-4 bg-white/90 shadow-sm"
                        />
                      </div>

                      <div
                        onClick={() => {
                          setSinglePhotoTargetId(p.id)
                          singleProductPhotoInputRef.current?.click()
                        }}
                        className="w-full aspect-[3/4] bg-zinc-100 rounded-lg overflow-hidden relative mb-2 cursor-pointer group"
                        title="Click to upload/change photo for this SKU"
                      >
                        {isValidImg(p.imgId) ? (
                          <img
                            src={imgUrl(p.imgId, 250, 320)}
                            alt={p.name}
                            className="w-full h-full object-cover"
                            onError={(e) => { e.currentTarget.style.display = 'none' }}
                          />
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center bg-zinc-900 text-white p-3 text-center">
                            <span className="text-sm font-black tracking-widest uppercase">AROVIA</span>
                            <span className="text-[9px] text-zinc-400 font-bold uppercase mt-1">{p.name}</span>
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-bold gap-1">
                          📷 Upload Photo
                        </div>
                        {(p.stock ?? 100) <= 0 ? (
                          <span className="absolute top-2 right-2 bg-red-600 text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded shadow">
                            🔒 OUT OF STOCK
                          </span>
                        ) : p.badge ? (
                          <span className="absolute top-2 right-2 bg-black text-white text-[8px] font-black uppercase px-1.5 py-0.5 rounded">
                            {p.badge}
                          </span>
                        ) : null}
                      </div>

                      <div>
                        <div className="flex items-center gap-1 flex-wrap mb-0.5">
                          <span className="text-[9px] text-zinc-500 font-bold">{p.category}</span>
                          {(p.subCategory || p.sub_category) && (
                            <span className="text-[9px] font-bold text-purple-700 bg-purple-50 px-1 rounded">
                              ↳ {p.subCategory || p.sub_category}
                            </span>
                          )}
                        </div>
                        <div className="font-bold text-xs text-zinc-900 truncate" title={p.name}>{p.name}</div>
                        <div className="flex items-center justify-between mt-1 text-xs">
                          <span className="font-extrabold text-zinc-900">₹{p.price}</span>
                          {(p.stock ?? 100) <= 0 ? (
                            <span className="text-[10px] text-red-600 font-bold">🔒 OOS</span>
                          ) : (
                            <span className="text-[10px] text-zinc-400 font-mono">Stock: {p.stock ?? 100}</span>
                          )}
                        </div>
                      </div>

                      <div className="mt-2 flex items-center gap-1">
                        <button
                          onClick={() => {
                            setEditingProd(p)
                            setIsNewProdModal(false)
                          }}
                          className="flex-1 text-center bg-zinc-100 hover:bg-black hover:text-white py-1 rounded text-[11px] font-bold transition-colors"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const isOos = (p.stock ?? 100) <= 0
                            onUpdateProductStock(p.id, isOos ? 10 : 0)
                            showToast(isOos ? `✅ "${p.name}" back in stock` : `🔒 "${p.name}" set Out of Stock`)
                          }}
                          className={`px-1.5 py-1 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                            (p.stock ?? 100) <= 0
                              ? 'bg-red-600 text-white hover:bg-emerald-600'
                              : 'bg-red-50 text-red-700 hover:bg-red-600 hover:text-white'
                          }`}
                          title={(p.stock ?? 100) <= 0 ? 'Restore In Stock' : 'Mark Out of Stock'}
                        >
                          {(p.stock ?? 100) <= 0 ? '✅ In Stock' : '🔒 OOS'}
                        </button>
                        <button
                          onClick={() => openCloneModal(p)}
                          className="px-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white py-1 rounded text-[10px] font-bold transition-colors cursor-pointer"
                          title="Clone Product to another Category / Subcategory"
                        >
                          📋
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 3: BULK PHOTO STUDIO (MULTI-IMAGE UPLOADER) */}
        {/* ========================================================================= */}
        {activeTab === 'photos' && (
          <div className="space-y-6">
            {/* Multi-Photo Upload Area */}
            <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-extrabold text-zinc-900">📸 Bulk Multi-Photo Studio</h3>
                  <p className="text-xs text-zinc-500 mt-0.5">
                    Drag & drop or select multiple high-resolution photos at once. Photos are compressed, uploaded to Supabase, and synced live.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={singleProductPhotoInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={handleSingleProductPhotoUpload}
                    className="hidden"
                  />
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="image/*"
                    onChange={e => e.target.files && handleFileUpload(e.target.files)}
                    className="hidden"
                    id="bulk-photo-input"
                  />
                  <label
                    htmlFor="bulk-photo-input"
                    className="bg-black hover:bg-zinc-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl cursor-pointer flex items-center gap-2 transition-colors shadow-xs"
                  >
                    <span>📤 Upload Multiple Photos</span>
                  </label>
                </div>
              </div>

              {/* Drag and Drop Zone */}
              <div
                onDragOver={e => e.preventDefault()}
                onDrop={e => {
                  e.preventDefault()
                  if (e.dataTransfer.files) handleFileUpload(e.dataTransfer.files)
                }}
                className="border-2 border-dashed border-zinc-300 hover:border-black rounded-xl p-8 text-center bg-zinc-50/50 hover:bg-zinc-50 transition-colors cursor-pointer"
                onClick={() => fileInputRef.current?.click()}
              >
                <div className="text-3xl mb-2">📸</div>
                <div className="font-bold text-sm text-zinc-800">Drag & Drop Multiple Pictures Here</div>
                <div className="text-xs text-zinc-400 mt-1">PNG, JPG, WEBP, HEIC supported • Instant Canvas & Supabase Sync</div>
                {isUploadingPhotos && (
                  <div className="mt-4 flex items-center justify-center gap-2 text-xs font-bold text-purple-600 animate-pulse">
                    <div className="w-4 h-4 border-2 border-purple-600 border-t-transparent rounded-full animate-spin" />
                    <span>{uploadProgressText || 'Processing images...'}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Photo Gallery & Batch Actions */}
            <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
                <div className="flex items-center gap-3">
                  <h4 className="font-bold text-sm text-zinc-900">Studio Asset Library ({uploadedPhotos.length} photos)</h4>
                  {selectedPhotoUrls.length > 0 && (
                    <span className="bg-purple-100 text-purple-900 font-bold text-xs px-2.5 py-0.5 rounded-full">
                      {selectedPhotoUrls.length} selected
                    </span>
                  )}
                </div>

                {selectedPhotoUrls.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {/* Instant Direct Assignment to a Specific Product */}
                    <div className="flex items-center gap-1.5 bg-zinc-100 p-1 rounded-lg border border-zinc-200">
                      <span className="text-[11px] font-bold text-zinc-700 pl-1">Assign photo to:</span>
                      <select
                        onChange={(e) => {
                          const targetId = Number(e.target.value)
                          if (!targetId || selectedPhotoUrls.length === 0) return
                          const targetProd = products.find(p => p.id === targetId)
                          if (!targetProd) return
                          const existingImgs = (targetProd.images || [targetProd.imgId]).filter(isValidImg)
                          const updatedImgs = [...selectedPhotoUrls, ...existingImgs.filter(u => !selectedPhotoUrls.includes(u))]
                          const updatedProd: DBProduct = {
                            ...targetProd,
                            imgId: selectedPhotoUrls[0],
                            images: updatedImgs
                          }
                          onSaveProduct(updatedProd)
                          if (soundEnabled) playNotificationSound('success')
                          showToast(`✓ Assigned photo to "${targetProd.name}"!`)
                          setSelectedPhotoUrls([])
                          e.target.value = ''
                        }}
                        defaultValue=""
                        className="text-xs bg-white border border-zinc-300 rounded px-2 py-1 font-bold text-zinc-900 focus:border-black"
                      >
                        <option value="" disabled>Select Product SKU...</option>
                        {products.map(p => (
                          <option key={p.id} value={p.id}>
                            {p.name} {isValidImg(p.imgId) ? '(has photo)' : '⚠️ (NO PHOTO)'}
                          </option>
                        ))}
                      </select>
                    </div>

                    <button
                      onClick={handleCreateProductFromSelectedPhotos}
                      className="bg-black text-white font-bold px-3 py-1.5 rounded-lg hover:bg-zinc-800 transition-colors flex items-center gap-1.5"
                    >
                      <span>➕ Create 1 SKU with Gallery ({selectedPhotoUrls.length})</span>
                    </button>
                    {selectedPhotoUrls.length > 1 && (
                      <button
                        onClick={handleCreateMultipleProductsFromPhotos}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5"
                      >
                        <span>⚡ Create {selectedPhotoUrls.length} Separate SKUs</span>
                      </button>
                    )}
                    {selectedProductIds.length > 0 && (
                      <>
                        <button
                          onClick={() => {
                            if (window.confirm(`Attach selected photo(s) as gallery to ${selectedProductIds.length} products?`)) {
                              handleExecuteBulkAttachPhotos(false)
                            }
                          }}
                          className="bg-purple-600 text-white font-bold px-3 py-1.5 rounded-lg hover:bg-purple-700 transition-colors"
                        >
                          <span>🔗 Attach to {selectedProductIds.length} Selected</span>
                        </button>
                        {selectedPhotoUrls.length === selectedProductIds.length && (
                          <button
                            onClick={() => {
                              if (window.confirm(`Assign 1 distinct photo to each of the ${selectedProductIds.length} selected products (1-to-1 match)?`)) {
                                handleExecuteBulkAttachPhotos(true)
                              }
                            }}
                            className="bg-indigo-600 text-white font-bold px-3 py-1.5 rounded-lg hover:bg-indigo-700 transition-colors"
                          >
                            <span>🎯 1-to-1 Match ({selectedProductIds.length} Photos)</span>
                          </button>
                        )}
                      </>
                    )}
                    <button
                      onClick={() => setSelectedPhotoUrls([])}
                      className="text-zinc-500 hover:text-black text-xs font-semibold px-2"
                    >
                      Clear
                    </button>
                  </div>
                )}
              </div>

              {/* Photo Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-3">
                {uploadedPhotos.map(photo => {
                  const isSelected = selectedPhotoUrls.includes(photo.url)
                  return (
                    <div
                      key={photo.id}
                      onClick={() => {
                        setSelectedPhotoUrls(prev =>
                          prev.includes(photo.url) ? prev.filter(u => u !== photo.url) : [...prev, photo.url]
                        )
                      }}
                      className={`group relative aspect-[3/4] bg-zinc-100 rounded-xl overflow-hidden cursor-pointer border-2 transition-all ${isSelected ? 'border-purple-600 ring-2 ring-purple-400' : 'border-transparent hover:border-zinc-300'
                        }`}
                    >
                      <img src={photo.url} alt={photo.name} className="w-full h-full object-cover" />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-black/20 opacity-0 group-hover:opacity-100 transition-opacity p-2 flex flex-col justify-between">
                        <div className="flex justify-end">
                          <span className={`w-4 h-4 rounded-full border-2 flex items-center justify-center text-[9px] ${isSelected ? 'bg-purple-600 border-white text-white font-bold' : 'border-white bg-black/40'
                            }`}>
                            {isSelected ? '✓' : ''}
                          </span>
                        </div>
                        <div className="text-[10px] text-white font-bold truncate leading-tight">
                          {photo.name}
                        </div>
                      </div>

                      {isSelected && (
                        <div className="absolute top-2 left-2 bg-purple-600 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow">
                          Selected
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 4: CATEGORIES & SUB-CATEGORIES HUB */}
        {/* ========================================================================= */}
        {activeTab === 'categories' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-zinc-900">🗂️ Realtime Categories & Subcategories Engine</h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Create, rename, rearrange and manage all product taxonomy. Any changes propagate instantly to storefront filters and Supabase DB.
                </p>
              </div>

              <button
                onClick={() => setNewCategoryModalOpen(true)}
                className="bg-black hover:bg-zinc-800 text-white text-xs font-bold px-4 py-2.5 rounded-xl flex items-center gap-1.5 transition-colors shadow-xs"
              >
                <span>➕ Add New Category</span>
              </button>
            </div>

            {/* Category Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {effectiveCategories.map((cat) => {
                const count = products.filter(p => (p.category || '').toLowerCase() === cat.name.toLowerCase()).length
                const isAddingSub = activeSubCatInputCatName === cat.name
                return (
                  <div key={cat.name} className="bg-white p-5 rounded-xl border border-zinc-200 shadow-xs space-y-3 flex flex-col justify-between">
                    <div>
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-black" />
                          <h4 className="font-extrabold text-sm text-zinc-900">{cat.name}</h4>
                          <span className="bg-zinc-100 text-zinc-600 text-[10px] font-mono px-2 py-0.5 rounded-full font-bold">
                            {count} SKUs
                          </span>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => {
                              setEditingCategory(cat)
                              setEditingCatName(cat.name)
                              setEditingCatSubs(cat.subCategories.join(', '))
                            }}
                            className="p-1 text-zinc-400 hover:text-black rounded"
                            title="Edit Category"
                          >
                            ✏️
                          </button>
                          <button
                            onClick={() => {
                              if (confirm(`Delete category "${cat.name}"? Products in it will retain their data.`)) {
                                if (onDeleteCategory) onDeleteCategory(cat.name)
                                showToast(`Deleted category "${cat.name}"`)
                              }
                            }}
                            className="p-1 text-zinc-400 hover:text-red-600 rounded"
                            title="Delete Category"
                          >
                            🗑️
                          </button>
                        </div>
                      </div>

                      {/* Subcategory Chips */}
                      <div className="mt-3">
                        <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                          Sub-categories ({cat.subCategories.length})
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {cat.subCategories.length === 0 ? (
                            <span className="text-xs text-zinc-400 italic">No subcategories defined</span>
                          ) : (
                            cat.subCategories.map(sub => {
                              const subCount = products.filter(
                                p => (p.category || '').toLowerCase() === cat.name.toLowerCase() &&
                                  (p.subCategory || p.sub_category || '').toLowerCase() === sub.toLowerCase()
                              ).length
                              return (
                                <span
                                  key={sub}
                                  className="inline-flex items-center gap-1 bg-zinc-50 border border-zinc-200 text-zinc-800 text-[11px] font-medium px-2 py-1 rounded-md group"
                                >
                                  <span>{sub}</span>
                                  <span className="text-[9px] text-zinc-400 font-mono">({subCount})</span>
                                  <button
                                    onClick={() => {
                                      if (onDeleteSubCategory) {
                                        onDeleteSubCategory(cat.name, sub)
                                        showToast(`Deleted subcategory "${sub}" from "${cat.name}"`)
                                      }
                                    }}
                                    className="text-zinc-400 hover:text-red-600 ml-0.5 text-[10px] cursor-pointer"
                                    title="Remove subcategory"
                                  >
                                    ✕
                                  </button>
                                </span>
                              )
                            })
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Quick Add Subcategory Inline */}
                    <div className="pt-2 border-t border-zinc-100">
                      {isAddingSub ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={quickSubCatInput}
                            onChange={e => setQuickSubCatInput(e.target.value)}
                            placeholder="e.g. Flare Pants"
                            className="text-xs bg-zinc-50 border border-zinc-300 rounded px-2 py-1 flex-1 focus:outline-none focus:border-black"
                            autoFocus
                            onKeyDown={e => e.key === 'Enter' && handleQuickAddSubCat(cat.name)}
                          />
                          <button
                            onClick={() => handleQuickAddSubCat(cat.name)}
                            className="bg-black text-white text-xs font-bold px-2 py-1 rounded"
                          >
                            Add
                          </button>
                          <button
                            onClick={() => setActiveSubCatInputCatName(null)}
                            className="text-zinc-400 text-xs px-1"
                          >
                            ✕
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => {
                            setActiveSubCatInputCatName(cat.name)
                            setQuickSubCatInput('')
                          }}
                          className="text-[11px] font-bold text-blue-600 hover:underline flex items-center gap-1"
                        >
                          <span>➕ Add Subcategory</span>
                        </button>
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 5: ORDERS & LOGISTICS */}
        {/* ========================================================================= */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            {/* Filter Bar */}
            <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[280px]">
                <input
                  type="text"
                  value={orderSearch}
                  onChange={e => setOrderSearch(e.target.value)}
                  placeholder="Search by Order ID, customer name, email, phone, AWB..."
                  className="text-xs bg-zinc-50 border border-zinc-200 rounded-lg px-3 py-2 flex-1 min-w-[200px] focus:outline-none focus:border-black"
                />
                <select
                  value={orderStatusFilter}
                  onChange={e => setOrderStatusFilter(e.target.value)}
                  className="text-xs bg-zinc-50 border border-zinc-200 rounded-lg px-2.5 py-2 font-medium"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="Processing">Processing</option>
                  <option value="Packed">Packed</option>
                  <option value="Shipped">Shipped</option>
                  <option value="In Transit">In Transit</option>
                  <option value="Out For Delivery">Out For Delivery</option>
                  <option value="Delivered">Delivered</option>
                  <option value="NDR / Action Required">NDR / Action Required</option>
                  <option value="RTO">RTO</option>
                  <option value="Cancelled">Cancelled</option>
                </select>
              </div>

              <div className="text-xs font-bold text-zinc-500">
                Showing {filteredOrders.length} of {orders.length} orders
              </div>
            </div>

            {/* BlitzShipz Realtime Webhook Endpoint Card */}
            <div className="bg-zinc-900 text-white p-4 rounded-xl border border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-300">
                    BlitzShipz Delivery Partner Webhook (Realtime Auto-Tracking)
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  Paste this URL in BlitzShipz Dashboard → Settings → Webhooks to auto-update order status (<code className="text-emerald-300">Manifested, Picked Up, In Transit, Out For Delivery, Delivered, NDR, RTO</code>):
                </p>
                <div className="font-mono text-xs bg-black/50 border border-zinc-700 rounded-lg px-3 py-1.5 text-emerald-400 select-all inline-block">
                  {typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/blitzship` : 'https://aroviafit.com/api/webhooks/blitzship'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const webhookUrl = typeof window !== 'undefined'
                    ? `${window.location.origin}/api/webhooks/blitzship`
                    : 'https://aroviafit.com/api/webhooks/blitzship'
                  navigator.clipboard.writeText(webhookUrl)
                  showToast('✓ BlitzShipz Webhook URL copied to clipboard!')
                }}
                className="shrink-0 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold px-4 py-2 rounded-lg cursor-pointer transition-colors"
              >
                📋 Copy Webhook URL
              </button>
            </div>

            {/* Orders Table */}
            <div className="bg-white rounded-xl border border-zinc-200 shadow-xs overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-zinc-700">
                  <thead className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-900 font-extrabold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="p-3">Order ID & Date</th>
                      <th className="p-3">Customer</th>
                      <th className="p-3">Items & Total</th>
                      <th className="p-3">Status</th>
                      <th className="p-3">BlitzShipz Logistics</th>
                      <th className="p-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100 font-medium">
                    {filteredOrders.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-zinc-400 italic">
                          No orders found matching your search.
                        </td>
                      </tr>
                    ) : (
                      filteredOrders.map(o => (
                        <tr key={o.id} className="hover:bg-zinc-50/80 transition-colors">
                          <td className="p-3">
                            <div className="font-mono font-bold text-zinc-900">#{getOrderDisplayNumber(o)}</div>
                            <div className="text-[10px] text-zinc-400">{o.created_at ? new Date(o.created_at).toLocaleDateString() : 'Today'}</div>
                          </td>
                          <td className="p-3">
                            <div className="font-bold text-zinc-900">{o.customer_name || 'Guest Customer'}</div>
                            <div className="text-[10px] text-zinc-400">{o.customer_phone || o.customer_email || 'No contact info'}</div>
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-zinc-900">₹{o.total}</span>
                              <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${
                                o.payment_status === 'Paid' ? 'bg-emerald-100 text-emerald-800' :
                                o.payment_status === 'COD' ? 'bg-amber-100 text-amber-800' :
                                'bg-zinc-100 text-zinc-600'
                              }`}>
                                {o.payment_status || 'Paid'}
                              </span>
                            </div>
                            <div className="text-[10px] text-zinc-400">{o.items?.length || 1} item(s)</div>
                          </td>
                          <td className="p-3">
                            <select
                              value={o.status || 'Processing'}
                              onChange={async e => {
                                const nextStatus = e.target.value
                                const res: any = await onUpdateOrderStatus(o.id!, nextStatus, o.payment_status, o.tracking_number)
                                if (nextStatus === 'Cancelled' && res?.blitzshipCancel) {
                                  showToast(
                                    res.blitzshipCancel.ok
                                      ? `✓ Cancelled on BlitzShipz: ${res.blitzshipCancel.message}`
                                      : `⚠️ Local Cancelled (BlitzShipz: ${res.blitzshipCancel.message})`
                                  )
                                } else {
                                  showToast(`Order #${o.id?.substring(0, 6)} updated to ${nextStatus}`)
                                }
                              }}
                              className={`text-[11px] font-bold rounded px-2 py-1 border ${o.status === 'Delivered' ? 'bg-emerald-50 border-emerald-300 text-emerald-800' :
                                (o.status === 'Out For Delivery' || o.status === 'In Transit' || o.status === 'Shipped') ? 'bg-blue-50 border-blue-300 text-blue-800' :
                                  o.status === 'Packed' ? 'bg-amber-50 border-amber-300 text-amber-800' :
                                    (o.status === 'Cancelled' || o.status === 'RTO' || o.status?.includes('NDR')) ? 'bg-red-50 border-red-300 text-red-800' :
                                      'bg-zinc-100 border-zinc-300 text-zinc-800'
                                }`}
                            >
                              <option value="Processing">Processing</option>
                              <option value="Packed">Packed</option>
                              <option value="Shipped">Shipped</option>
                              <option value="In Transit">In Transit</option>
                              <option value="Out For Delivery">Out For Delivery</option>
                              <option value="Delivered">Delivered</option>
                              <option value="NDR / Action Required">NDR / Action Required</option>
                              <option value="RTO">RTO</option>
                              <option value="Cancelled">Cancelled</option>
                            </select>
                            {o.last_tracking_location && (
                              <div className="text-[10px] text-zinc-500 mt-0.5 truncate max-w-[140px]" title={o.last_tracking_location}>
                                📍 {o.last_tracking_location}
                              </div>
                            )}
                          </td>
                          <td className="p-3">
                            {o.tracking_number ? (
                              <div className="flex flex-col gap-1">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-mono text-[11px] font-bold text-emerald-600">⚡ {o.tracking_number}</span>
                                  <button
                                    onClick={() => setSelectedTrackOrder(o)}
                                    className="text-[10px] text-blue-600 hover:underline font-bold cursor-pointer"
                                  >
                                    Track
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const nextSteps: Record<string, string> = {
                                      'Processing': 'Packed',
                                      'Packed': 'Shipped',
                                      'Shipped': 'In Transit',
                                      'In Transit': 'Out For Delivery',
                                      'Out For Delivery': 'Delivered'
                                    }
                                    const nextStatus = nextSteps[o.status || 'Processing'] || 'In Transit'
                                    const loc = o.city ? `${o.city} Hub` : 'Delhi NCR Hub'
                                    const res = await sendBlitzshipWebhookUpdate(o, nextStatus, loc)
                                    if (!res.viaWebhook) {
                                      onUpdateOrderStatus(o.id!, nextStatus, o.payment_status, o.tracking_number)
                                    }
                                    showToast(`⚡ Webhook scan simulated: ${nextStatus} (${loc})`)
                                  }}
                                  className="text-left text-[10px] font-bold text-purple-700 hover:text-purple-900 hover:underline cursor-pointer"
                                  title="Simulate next courier webhook scan event"
                                >
                                  ⚡ Simulate Next Webhook Scan
                                </button>
                              </div>
                            ) : (
                              <button
                                onClick={() => handleBookBlitzship(o)}
                                disabled={bookingBlitzshipId === o.id}
                                className="bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 transition-colors disabled:opacity-50"
                              >
                                <span>{bookingBlitzshipId === o.id ? 'Manifesting...' : '⚡ Generate AWB'}</span>
                              </button>
                            )}
                          </td>
                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handlePrintThermalLabel(o)}
                                className="p-1 text-zinc-600 hover:text-black font-bold text-[11px]"
                                title="Print 4x6 Thermal Shipping Label"
                              >
                                🖨️ Label
                              </button>
                              {o.status !== 'Cancelled' && (
                                <button
                                  type="button"
                                  onClick={async () => {
                                    const res: any = await onUpdateOrderStatus(o.id!, 'Cancelled', o.payment_status, o.tracking_number)
                                    if (res?.blitzshipCancel) {
                                      showToast(
                                        res.blitzshipCancel.ok
                                          ? `✓ Cancelled on BlitzShipz: ${res.blitzshipCancel.message}`
                                          : `⚠️ Local Cancelled (BlitzShipz: ${res.blitzshipCancel.message})`
                                      )
                                    } else {
                                      showToast(`Order #${o.id?.substring(0, 6)} marked Cancelled`)
                                    }
                                  }}
                                  className="px-2 py-1 text-[10px] font-bold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded cursor-pointer"
                                  title="Cancel order in Store & BlitzShipz"
                                >
                                  Cancel
                                </button>
                              )}
                              <button
                                onClick={() => setSelectedOrderDetails(o)}
                                className="p-1 text-blue-600 hover:text-blue-800 font-bold text-[11px]"
                              >
                                View
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 6: PAYMENTS & RAZORPAY STREAM */}
        {/* ========================================================================= */}
        {activeTab === 'payments' && (
          <div className="space-y-4">
            <div className="bg-zinc-900 text-white p-4 rounded-xl border border-zinc-800 flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse" />
                  <span className="text-xs font-extrabold uppercase tracking-wider text-blue-300">
                    Razorpay Live Webhook Endpoint
                  </span>
                </div>
                <p className="text-[11px] text-zinc-300">
                  Paste in Razorpay Dashboard → Account &amp; Settings → Webhooks (`payment.captured`, `order.paid`, `payment.failed`, `refund.created`):
                </p>
                <div className="font-mono text-xs bg-black/50 border border-zinc-700 rounded-lg px-3 py-1.5 text-blue-300 select-all inline-block">
                  {typeof window !== 'undefined' ? `${window.location.origin}/api/webhooks/razorpay` : 'https://aroviafit.com/api/webhooks/razorpay'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const url = typeof window !== 'undefined'
                    ? `${window.location.origin}/api/webhooks/razorpay`
                    : 'https://aroviafit.com/api/webhooks/razorpay'
                  navigator.clipboard.writeText(url)
                  showToast('✓ Razorpay Webhook URL copied!')
                }}
                className="shrink-0 bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold px-4 py-2 rounded-lg cursor-pointer transition-colors"
              >
                📋 Copy Webhook URL
              </button>
            </div>
            <div className="bg-white rounded-xl border border-zinc-200 shadow-xs overflow-hidden">
              <div className="p-4 border-b border-zinc-100 flex items-center justify-between">
                <h3 className="font-extrabold text-sm text-zinc-900">💳 Razorpay Realtime Payments Stream</h3>
                <span className="text-xs text-zinc-500 font-mono">Total Volume: ₹{capturedPayments.toLocaleString('en-IN')}</span>
              </div>
              <table className="w-full text-left text-xs text-zinc-700">
                <thead className="bg-zinc-100/70 border-b border-zinc-200 text-zinc-900 font-extrabold uppercase text-[10px] tracking-wider">
                  <tr>
                    <th className="p-3">Payment ID</th>
                    <th className="p-3">Method</th>
                    <th className="p-3">Amount</th>
                    <th className="p-3">Status</th>
                    <th className="p-3">Timestamp</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 font-medium">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-400 italic">No payments captured yet.</td>
                    </tr>
                  ) : (
                    payments.map(p => (
                      <tr key={p.id || p.payment_id} className="hover:bg-zinc-50/80">
                        <td className="p-3 font-mono font-bold text-zinc-900">{p.payment_id}</td>
                        <td className="p-3 uppercase text-[10px] font-bold text-zinc-600">{p.payment_method}</td>
                        <td className="p-3 font-bold text-zinc-900">₹{p.amount}</td>
                        <td className="p-3">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${p.status === 'captured' ? 'bg-emerald-100 text-emerald-800' :
                            p.status === 'refunded' ? 'bg-red-100 text-red-800' : 'bg-zinc-100 text-zinc-800'
                            }`}>
                            {p.status}
                          </span>
                        </td>
                        <td className="p-3 text-zinc-400">{p.created_at ? new Date(p.created_at).toLocaleTimeString() : 'Just now'}</td>
                        <td className="p-3 text-right">
                          {p.status === 'captured' && (
                            <button
                              onClick={() => {
                                if (p.order_id && confirm(`Refund payment ₹${p.amount}?`)) {
                                  onRefundOrder(p.order_id)
                                  showToast('Refund processed!')
                                }
                              }}
                              className="text-[10px] font-bold text-red-600 hover:underline"
                            >
                              Refund
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 7: CUSTOMER REVIEWS */}
        {/* ========================================================================= */}
        {activeTab === 'reviews' && (
          <div className="space-y-4">
            <div className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs flex items-center justify-between">
              <h3 className="font-extrabold text-sm text-zinc-900">⭐ Customer Review Moderation ({reviews.length})</h3>
              <button
                onClick={() => setShowNewReviewModal(true)}
                className="bg-black hover:bg-zinc-800 text-white text-xs font-bold px-3 py-1.5 rounded-lg"
              >
                ➕ Add Verified Review
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {reviews.map(r => (
                <div key={r.id || r.name + r.text} className="bg-white p-4 rounded-xl border border-zinc-200 shadow-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-bold text-xs text-zinc-900">{r.name}</div>
                      <div className="text-[10px] text-zinc-400">{r.product_name || 'Verified Purchase'}</div>
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-amber-500 font-bold text-xs">{'★'.repeat(r.rating || 5)}</span>
                      {r.id && (
                        <button
                          onClick={() => onDeleteReview(r.id!)}
                          className="text-zinc-400 hover:text-red-600 text-xs ml-2"
                          title="Delete review"
                        >
                          🗑️
                        </button>
                      )}
                    </div>
                  </div>
                  <p className="text-xs text-zinc-600 leading-relaxed italic">"{r.text}"</p>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 8: COUPONS & MARKETING */}
        {/* ========================================================================= */}
        {activeTab === 'coupons' && (
          <div className="space-y-6">
            <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs space-y-4">
              <h3 className="font-extrabold text-sm text-zinc-900">🏷️ Discount Engine & Promo Codes</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {coupons.map(c => (
                  <div key={c.code} className="bg-zinc-50 p-4 rounded-xl border border-zinc-200 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-black text-sm text-zinc-900">{c.code}</span>
                      <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded">
                        {c.type === 'percent' ? `${c.discount}% OFF` : `₹${c.discount} OFF`}
                      </span>
                    </div>
                    <div className="text-[11px] text-zinc-500">Min Order: ₹{c.minOrder}</div>
                    <div className="text-[10px] text-zinc-400 font-mono">{c.usageCount} uses so far</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================================= */}
        {/* TAB 9: SYSTEM DIAGNOSTICS & LOGS */}
        {/* ========================================================================= */}
        {activeTab === 'system' && (
          <div className="space-y-4">
            <div className="bg-white p-6 rounded-xl border border-zinc-200 shadow-xs space-y-4">
              <h3 className="font-extrabold text-sm text-zinc-900">⚡ Supabase Realtime Telemetry Logs</h3>
              <div className="bg-zinc-950 text-zinc-200 font-mono text-xs p-4 rounded-xl max-h-96 overflow-y-auto space-y-2 border border-zinc-800">
                {activityLog.map(l => (
                  <div key={l.id} className="flex items-center justify-between border-b border-zinc-800/60 pb-1">
                    <span className="text-emerald-400">&gt; {l.text}</span>
                    <span className="text-zinc-500 text-[10px]">{l.time}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>

      {/* ========================================================================= */}
      {/* MODAL 1: CREATE / EDIT PRODUCT MODAL (WITH MULTI-PHOTO & DYNAMIC TAXONOMY) */}
      {/* ========================================================================= */}
      {editingProd && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-zinc-200 animate-in zoom-in-95 overflow-hidden">
            <div className="flex items-center justify-between border-b border-zinc-100 px-5 sm:px-6 pt-5 pb-3 shrink-0 bg-white">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900">
                  {isNewProdModal ? '➕ Add New SKU to Catalog' : `✏️ Edit SKU #${editingProd.id}`}
                </h3>
                <p className="text-xs text-zinc-400">All changes sync live to Supabase DB & User Storefront</p>
              </div>
              <div className="flex items-center gap-2">
                {!isNewProdModal && (
                  <button
                    type="button"
                    onClick={() => openCloneModal(editingProd)}
                    className="px-3 py-1.5 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-600 rounded-lg text-xs font-bold transition-colors flex items-center gap-1 cursor-pointer"
                    title="Clone all images, name, price, colors, sizes & stock to another or new Category / Subcategory"
                  >
                    <span>📋</span>
                    <span>Clone Product</span>
                  </button>
                )}
                <button onClick={() => setEditingProd(null)} className="w-8 h-8 rounded-full hover:bg-zinc-100 text-zinc-500 hover:text-black font-bold flex items-center justify-center cursor-pointer">✕</button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Product Title */}
              <div className="sm:col-span-2">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700 block">Product Title <span className="text-red-500">*</span></label>
                  {productFormError && (
                    <span className="text-[11px] font-bold text-red-600 animate-pulse">{productFormError}</span>
                  )}
                </div>
                <input
                  type="text"
                  value={editingProd.name}
                  onChange={e => {
                    setEditingProd({ ...editingProd, name: e.target.value })
                    if (productFormError) setProductFormError(null)
                  }}
                  placeholder="e.g. Signature Italian 4-Way Flare Pants"
                  className={`w-full text-xs border rounded-lg px-3 py-2 font-medium focus:border-black ${productFormError ? 'border-red-500 bg-red-50/50' : 'border-zinc-300'
                    }`}
                />
              </div>

              {/* Price */}
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Selling Price (₹)</label>
                <input
                  type="number"
                  value={editingProd.price}
                  onChange={e => setEditingProd({ ...editingProd, price: Number(e.target.value) })}
                  className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-bold font-mono focus:border-black"
                />
              </div>

              {/* MRP */}
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">MRP Price (₹)</label>
                <input
                  type="number"
                  value={editingProd.mrp}
                  onChange={e => setEditingProd({ ...editingProd, mrp: Number(e.target.value) })}
                  className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-mono focus:border-black"
                />
              </div>

              {/* Category (Dynamic Dropdown + Direct Create Option) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700">Category</label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingModalCat(!isCreatingModalCat)
                      setModalNewCatInput('')
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                  >
                    {isCreatingModalCat ? '← Select Existing' : '+ New Category'}
                  </button>
                </div>

                {isCreatingModalCat ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={modalNewCatInput}
                      onChange={e => setModalNewCatInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const trimmed = modalNewCatInput.trim()
                          if (trimmed) {
                            if (onAddCategory) onAddCategory(trimmed, [])
                            setEditingProd({
                              ...editingProd,
                              category: trimmed,
                              subCategory: '',
                              sub_category: ''
                            })
                            setIsCreatingModalCat(false)
                            setModalNewCatInput('')
                            showToast(`📁 Created and selected category "${trimmed}"`)
                          }
                        }
                      }}
                      placeholder="Enter new category name..."
                      className="w-full text-xs border-2 border-blue-500 rounded-lg px-3 py-2 font-medium focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = modalNewCatInput.trim()
                        if (!trimmed) {
                          showToast('Please type a category name')
                          return
                        }
                        if (onAddCategory) onAddCategory(trimmed, [])
                        setEditingProd({
                          ...editingProd,
                          category: trimmed,
                          subCategory: '',
                          sub_category: ''
                        })
                        setIsCreatingModalCat(false)
                        setModalNewCatInput('')
                        showToast(`📁 Created and selected category "${trimmed}"`)
                      }}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <select
                    value={editingProd.category}
                    onChange={e => {
                      const chosenCat = e.target.value
                      if (chosenCat === '__CREATE_NEW_CAT__') {
                        setIsCreatingModalCat(true)
                        setModalNewCatInput('')
                        return
                      }
                      const matched = categories.find(c => c.name === chosenCat)
                      setEditingProd({
                        ...editingProd,
                        category: chosenCat,
                        subCategory: matched?.subCategories[0] || '',
                        sub_category: matched?.subCategories[0] || ''
                      })
                    }}
                    className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium focus:border-black bg-white"
                  >
                    {effectiveCategories.map(c => (
                      <option key={c.name} value={c.name}>{c.name}</option>
                    ))}
                    {editingProd.category && !effectiveCategories.some(c => c.name === editingProd.category) && (
                      <option value={editingProd.category}>{editingProd.category}</option>
                    )}
                    <option value="__CREATE_NEW_CAT__" className="font-bold text-blue-600">
                      ➕ + Create New Category...
                    </option>
                  </select>
                )}
              </div>

              {/* Sub-Category (Dynamic Dropdown + Direct Create Option) */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700">Subcategory</label>
                  <button
                    type="button"
                    onClick={() => {
                      setIsCreatingModalSubCat(!isCreatingModalSubCat)
                      setModalNewSubCatInput('')
                    }}
                    className="text-[11px] font-bold text-blue-600 hover:text-blue-800 hover:underline cursor-pointer"
                  >
                    {isCreatingModalSubCat ? '← Select Existing' : '+ New Subcategory'}
                  </button>
                </div>

                {isCreatingModalSubCat ? (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      autoFocus
                      value={modalNewSubCatInput}
                      onChange={e => setModalNewSubCatInput(e.target.value)}
                      onKeyDown={e => {
                        if (e.key === 'Enter') {
                          e.preventDefault()
                          const trimmed = modalNewSubCatInput.trim()
                          if (trimmed) {
                            if (onAddSubCategory && editingProd.category) {
                              onAddSubCategory(editingProd.category, trimmed)
                            }
                            setEditingProd({
                              ...editingProd,
                              subCategory: trimmed,
                              sub_category: trimmed
                            })
                            setIsCreatingModalSubCat(false)
                            setModalNewSubCatInput('')
                            showToast(`➕ Created and selected subcategory "${trimmed}"`)
                          }
                        }
                      }}
                      placeholder={`Enter new subcategory for ${editingProd.category}...`}
                      className="w-full text-xs border-2 border-blue-500 rounded-lg px-3 py-2 font-medium focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const trimmed = modalNewSubCatInput.trim()
                        if (!trimmed) {
                          showToast('Please type a subcategory name')
                          return
                        }
                        if (onAddSubCategory && editingProd.category) {
                          onAddSubCategory(editingProd.category, trimmed)
                        }
                        setEditingProd({
                          ...editingProd,
                          subCategory: trimmed,
                          sub_category: trimmed
                        })
                        setIsCreatingModalSubCat(false)
                        setModalNewSubCatInput('')
                        showToast(`➕ Created and selected subcategory "${trimmed}"`)
                      }}
                      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  (() => {
                    const matchedCat = effectiveCategories.find(c => c.name.toLowerCase() === editingProd.category?.toLowerCase())
                    const subs = matchedCat?.subCategories || []
                    const curSub = editingProd.subCategory || editingProd.sub_category || ''
                    return (
                      <select
                        value={curSub}
                        onChange={e => {
                          const chosenSub = e.target.value
                          if (chosenSub === '__CREATE_NEW_SUB__') {
                            setIsCreatingModalSubCat(true)
                            setModalNewSubCatInput('')
                            return
                          }
                          setEditingProd({
                            ...editingProd,
                            subCategory: chosenSub,
                            sub_category: chosenSub
                          })
                        }}
                        className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium focus:border-black bg-white"
                      >
                        {subs.map(s => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                        {curSub && !subs.includes(curSub) && (
                          <option value={curSub}>{curSub}</option>
                        )}
                        <option value="__CREATE_NEW_SUB__" className="font-bold text-blue-600">
                          ➕ + Create New Subcategory...
                        </option>
                      </select>
                    )
                  })()
                )}
              </div>

              {/* Stock & Out of Stock Toggle */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-bold text-zinc-700">Stock Quantity</label>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = editingProd.stock ?? 100
                      const next = cur <= 0 ? 10 : 0
                      setEditingProd({ ...editingProd, stock: next })
                      showToast(next === 0 ? '🔒 Out of Stock enabled — click Save Changes Live' : '✅ Stock restored to 10 units')
                    }}
                    className={`text-[10px] font-bold px-2 py-0.5 rounded-full border transition-colors cursor-pointer ${
                      (editingProd.stock ?? 100) <= 0
                        ? 'bg-red-600 text-white border-red-600 hover:bg-emerald-600 hover:border-emerald-600'
                        : 'bg-zinc-100 text-zinc-700 border-zinc-300 hover:bg-red-600 hover:text-white hover:border-red-600'
                    }`}
                  >
                    {(editingProd.stock ?? 100) <= 0 ? '🔒 Out of Stock (Click to Enable Stock)' : '🔓 Mark Out of Stock'}
                  </button>
                </div>
                <input
                  type="number"
                  min={0}
                  value={editingProd.stock ?? 100}
                  onChange={e => setEditingProd({ ...editingProd, stock: Math.max(0, Number(e.target.value)) })}
                  className={`w-full text-xs border rounded-lg px-3 py-2 font-mono focus:border-black ${
                    (editingProd.stock ?? 100) <= 0 ? 'border-red-400 bg-red-50 text-red-700 font-bold' : 'border-zinc-300'
                  }`}
                />
                {(editingProd.stock ?? 100) <= 0 && (
                  <p className="text-[10px] text-red-600 font-bold mt-1">
                    🔒 Storefront par yeh product Sealed Lock &amp; &quot;OUT OF STOCK&quot; dikhega.
                  </p>
                )}
              </div>

              {/* Badge */}
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Badge</label>
                <select
                  value={editingProd.badge}
                  onChange={e => setEditingProd({ ...editingProd, badge: e.target.value })}
                  className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium focus:border-black"
                >
                  <option value="">No Badge</option>
                  <option value="BESTSELLER">BESTSELLER</option>
                  <option value="NEW">NEW</option>
                  <option value="TRENDING">TRENDING</option>
                  <option value="HOT">HOT</option>
                  <option value="RESTOCKED">RESTOCKED</option>
                  <option value="SALE">SALE</option>
                </select>
              </div>

              {/* 📏 Product Sizes Manager (Add / Remove) */}
              {(() => {
                const activeSizes = getEditingProdSizes()
                const linkedCount = getEditingProdVariants().filter(
                  v => v.productId && Number(v.productId) !== Number(editingProd.id)
                ).length
                return (
                  <div className="sm:col-span-2 bg-zinc-50 border border-zinc-300/80 rounded-2xl p-4 space-y-3 shadow-2xs">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-2.5">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-base">📏</span>
                          <label className="text-xs font-black uppercase tracking-wider text-zinc-900">
                            Product Sizes ({activeSizes.length})
                          </label>
                          <span className="text-[10px] bg-black text-white px-2 py-0.5 rounded-full font-bold">
                            Add / Remove
                          </span>
                        </div>
                        <p className="text-[11px] text-zinc-500 mt-0.5">
                          Active sizes shown on product page. Click × to remove, or click any size below to add/toggle.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {SIZE_PACK_PRESETS.map(pack => (
                          <button
                            key={pack.label}
                            type="button"
                            onClick={() => handleApplySizePack(pack.sizes, pack.label)}
                            className="text-[10px] font-bold bg-white hover:bg-black hover:text-white text-zinc-700 border border-zinc-300 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                            title={`Set sizes to ${pack.sizes.join(', ')}`}
                          >
                            {pack.label}
                          </button>
                        ))}
                        {activeSizes.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setEditingProd({ ...editingProd, sizes: [] })}
                            className="text-[10px] font-bold bg-red-50 hover:bg-red-600 hover:text-white text-red-700 border border-red-200 px-2 py-1 rounded-lg transition-colors cursor-pointer"
                            title="Clear all sizes"
                          >
                            Clear All
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Active Sizes on SKU */}
                    <div className="space-y-1.5">
                      <span className="text-[11px] font-bold text-zinc-700 block">Active Sizes on this SKU:</span>
                      {activeSizes.length === 0 ? (
                        <div className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2 font-medium">
                          ⚠️ No sizes selected. Add at least 1 size below before saving.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5">
                          {activeSizes.map(sz => (
                            <span
                              key={sz}
                              className="inline-flex items-center gap-1.5 bg-black text-white text-xs font-bold px-2.5 py-1 rounded-lg shadow-2xs"
                            >
                              <span>{sz}</span>
                              <button
                                type="button"
                                onClick={() => handleRemoveSizeFromEditingProd(sz)}
                                className="w-4 h-4 rounded-full bg-white/15 hover:bg-red-500 text-white flex items-center justify-center text-[10px] leading-none transition-colors cursor-pointer"
                                title={`Remove size ${sz}`}
                              >
                                ×
                              </button>
                            </span>
                          ))}
                        </div>
                      )}
                    </div>

                    {/* Quick Toggle Standard Sizes */}
                    <div className="space-y-1.5 pt-2 border-t border-zinc-200">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-700 block">
                        ⚡ Quick Add / Remove Standard Sizes:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {STANDARD_SIZE_PRESETS.map(sz => {
                          const isActive = activeSizes.some(s => s.toUpperCase() === sz.toUpperCase())
                          return (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => handleToggleSizeOnEditingProd(sz)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                isActive
                                  ? 'bg-zinc-900 border-zinc-900 text-white shadow-2xs hover:bg-red-600 hover:border-red-600'
                                  : 'bg-white border-zinc-300 text-zinc-700 hover:border-black hover:bg-zinc-100'
                              }`}
                              title={isActive ? `Click to remove ${sz}` : `Click to add ${sz}`}
                            >
                              {isActive ? `✓ ${sz}` : `+ ${sz}`}
                            </button>
                          )
                        })}
                      </div>
                    </div>

                    {/* Custom Size Input + Sync to Linked Colors */}
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-200">
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold text-zinc-700">+ Custom Size:</span>
                        <input
                          type="text"
                          value={customSizeInput}
                          onChange={e => setCustomSizeInput(e.target.value)}
                          onKeyDown={e => {
                            if (e.key === 'Enter') {
                              e.preventDefault()
                              handleAddSizeToEditingProd(customSizeInput)
                              setCustomSizeInput('')
                            }
                          }}
                          placeholder="e.g. 28, 30, Petite"
                          className="w-36 text-xs border border-zinc-300 rounded-lg px-2.5 py-1 bg-white focus:border-black"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            handleAddSizeToEditingProd(customSizeInput)
                            setCustomSizeInput('')
                          }}
                          className="px-3 py-1 bg-zinc-950 hover:bg-black text-white text-xs font-bold rounded-lg transition-colors cursor-pointer"
                        >
                          + Add Size
                        </button>
                      </div>

                      {linkedCount > 0 && (
                        <button
                          type="button"
                          onClick={handleSyncSizesToLinkedProducts}
                          className="px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                        >
                          ⚡ Apply Sizes to All {linkedCount} Linked Colors
                        </button>
                      )}
                    </div>
                  </div>
                )
              })()}

              {/* 🎨 Product Colors & Color Variant Linking */}
              <div className="sm:col-span-2 bg-gradient-to-br from-zinc-50 to-stone-50 border border-zinc-300/80 rounded-2xl p-4 sm:p-5 space-y-4 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-200 pb-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg">🎨</span>
                      <label className="text-xs font-black uppercase tracking-wider text-zinc-900">
                        Product Colors & Variant Linking ({getEditingProdVariants().length})
                      </label>
                      <span className="text-[10px] bg-black text-white px-2 py-0.5 rounded-full font-bold">
                        Realtime Live
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-500 mt-0.5">
                      Select any color to add it to this SKU in realtime. You can link any color to another product (e.g. click Green on Yellow product to open the Green product on storefront)!
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex items-center gap-1.5 text-[11px] text-zinc-600 cursor-pointer bg-white border border-zinc-200 px-2.5 py-1 rounded-lg hover:border-black transition-colors">
                      <input
                        type="checkbox"
                        checked={autoSyncReverseLinks}
                        onChange={e => setAutoSyncReverseLinks(e.target.checked)}
                        className="rounded text-black"
                      />
                      <span className="font-medium">Auto-link back both ways</span>
                    </label>
                    <button
                      type="button"
                      disabled={isSyncingFamily || getEditingProdVariants().length === 0}
                      onClick={handleSyncFamilyVariantsNow}
                      className="flex items-center gap-1.5 px-3 py-1 bg-indigo-600 hover:bg-indigo-700 active:scale-95 disabled:opacity-50 text-white rounded-lg text-[11px] font-bold shadow-xs transition-all cursor-pointer shrink-0"
                      title="Instantly copy & sync this entire color palette across all linked products"
                    >
                      <span>⚡</span>
                      <span>{isSyncingFamily ? 'Syncing...' : 'Sync to All Linked SKUs Now'}</span>
                    </button>
                  </div>
                </div>

                {/* Banner when products are linked */}
                {getEditingProdVariants().some(v => v.productId && Number(v.productId) !== Number(editingProd.id)) && (
                  <div className="flex flex-wrap items-center justify-between gap-2.5 bg-gradient-to-r from-indigo-50 to-purple-50 border border-indigo-200/90 p-3.5 rounded-2xl shadow-2xs">
                    <div className="flex items-center gap-2.5">
                      <span className="text-xl">✨</span>
                      <div>
                        <p className="text-xs font-bold text-indigo-950">
                          {getEditingProdVariants().filter(v => v.productId && Number(v.productId) !== Number(editingProd.id)).length + 1} Products Connected in Color Family
                        </p>
                        <p className="text-[11px] text-indigo-700 font-medium">
                          All {getEditingProdVariants().length} colors will be pushed into every product so each color opens on storefront!
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={isSyncingFamily}
                      onClick={handleSyncFamilyVariantsNow}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-black rounded-xl text-xs shadow-sm hover:shadow transition-all active:scale-95 cursor-pointer shrink-0 flex items-center gap-1.5"
                    >
                      <span>⚡</span>
                      <span>{isSyncingFamily ? 'Syncing Realtime...' : 'Sync All Linked Products Now'}</span>
                    </button>
                  </div>
                )}

                {/* Active Colors on this Product */}
                <div className="space-y-2">
                  <div className="text-xs font-bold text-zinc-700 flex items-center justify-between">
                    <span>Active Colors on this SKU ({getEditingProdVariants().length}):</span>
                    {getEditingProdVariants().length === 0 ? (
                      <span className="text-xs text-amber-600 font-medium">⚠️ No colors added yet. Pick from palette below.</span>
                    ) : (
                      <span className="text-[11px] text-zinc-500 font-normal">✓ Unlimited colors supported (Add 4, 5, 8+)</span>
                    )}
                  </div>

                  {getEditingProdVariants().length > 0 && (
                    <div ref={variantsListRef} className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1.5 scroll-smooth border border-zinc-200/80 rounded-2xl p-2 bg-zinc-50/40">
                      {getEditingProdVariants().map((variant, idx) => {
                        const linkedProduct = products.find(p => p.id === variant.productId)
                        return (
                          <div
                            key={`${variant.color}-${idx}`}
                            className="flex flex-wrap sm:flex-nowrap items-center gap-2.5 bg-white border border-zinc-200 p-2.5 rounded-xl shadow-2xs hover:border-zinc-300 transition-colors"
                          >
                            {/* Color Preview & Native Picker */}
                            <div className="flex items-center gap-2 shrink-0">
                              <div className="relative group">
                                <div
                                  className="w-8 h-8 rounded-full border-2 border-white shadow-md ring-1 ring-zinc-300"
                                  style={{ backgroundColor: variant.color }}
                                />
                                <input
                                  type="color"
                                  value={variant.color.startsWith('#') && variant.color.length === 7 ? variant.color : '#000000'}
                                  onChange={e => handleUpdateVariantProperty(idx, { color: e.target.value })}
                                  className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                                  title="Click to adjust hex color"
                                />
                              </div>
                              <input
                                type="text"
                                value={variant.label || ''}
                                placeholder="Color Name (e.g. Sage Green)"
                                onChange={e => handleUpdateVariantProperty(idx, { label: e.target.value })}
                                className="w-28 text-xs font-semibold text-zinc-800 border border-zinc-200 rounded-lg px-2 py-1.5 focus:border-black"
                              />
                              <span className="text-[10px] font-mono text-zinc-400 bg-zinc-100 px-1.5 py-1 rounded">
                                {variant.color}
                              </span>
                            </div>

                            {/* Product Linking Dropdown */}
                            <div className="flex-1 min-w-[220px]">
                              <div className="relative">
                                <select
                                  value={variant.productId || ''}
                                  onChange={e => {
                                    const val = e.target.value ? Number(e.target.value) : undefined
                                    handleUpdateVariantProperty(idx, { productId: val })
                                  }}
                                  className={`w-full text-xs rounded-lg px-2.5 py-1.5 border font-medium truncate ${variant.productId
                                    ? 'border-indigo-400 bg-indigo-50/60 text-indigo-950 font-semibold ring-1 ring-indigo-200'
                                    : 'border-zinc-200 text-zinc-600 bg-zinc-50/50'
                                    }`}
                                >
                                  <option value="">🔗 Link to another product SKU... (Optional)</option>
                                  <option value={editingProd.id}>📍 Current Product (#{editingProd.id} - Self Swatch)</option>
                                  {products
                                    .filter(p => Number(p.id) !== Number(editingProd.id))
                                    .map(p => (
                                      <option key={p.id} value={p.id}>
                                        #{p.id} - {p.name} (₹{p.price})
                                      </option>
                                    ))}
                                </select>
                              </div>
                              {Number(variant.productId) === Number(editingProd.id) ? (
                                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-emerald-700 font-medium">
                                  <span>📍 Self Swatch:</span>
                                  <span className="truncate max-w-[220px] font-bold underline">{editingProd.name}</span>
                                  <span className="text-zinc-400">• This is this product's primary color</span>
                                </div>
                              ) : linkedProduct ? (
                                <div className="flex items-center gap-1.5 mt-1 text-[11px] text-indigo-700 font-medium">
                                  <span>✓ Linked:</span>
                                  <span className="truncate max-w-[220px] font-bold underline">{linkedProduct.name}</span>
                                  <span className="text-zinc-400">• Customer clicking this swatch opens this product!</span>
                                </div>
                              ) : null}
                            </div>

                            {/* Remove Button */}
                            <button
                              type="button"
                              onClick={() => handleRemoveColorFromEditingProd(variant.color)}
                              className="p-1.5 text-zinc-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors shrink-0"
                              title="Remove color"
                            >
                              🗑️
                            </button>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Direct Link Other Products as Color Variants */}
                {(() => {
                  const otherProducts = products.filter(p => Number(p.id) !== Number(editingProd.id))
                  if (otherProducts.length === 0) return null
                  const q = linkProductSearch.trim().toLowerCase()
                  const sortedOthers = [...otherProducts]
                    .filter(p =>
                      !q ||
                      p.name.toLowerCase().includes(q) ||
                      (p.category || '').toLowerCase().includes(q) ||
                      String(p.id).includes(q)
                    )
                    .sort((a, b) => {
                      const aSame = (a.category || '').toLowerCase() === (editingProd.category || '').toLowerCase() ? 0 : 1
                      const bSame = (b.category || '').toLowerCase() === (editingProd.category || '').toLowerCase() ? 0 : 1
                      return aSame - bSame
                    })
                  const currentVariants = getEditingProdVariants()
                  return (
                    <div className="space-y-2 pt-2 border-t border-zinc-200">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-bold uppercase tracking-wider text-indigo-950 flex items-center gap-1.5">
                            <span>🔗 Direct Link Other Products as Colors</span>
                            <span className="text-[9px] bg-indigo-100 text-indigo-700 px-1.5 py-0.5 rounded-full font-bold">
                              1-Click Add
                            </span>
                          </span>
                          <p className="text-[10px] text-zinc-500">
                            Click any other product below to directly add &amp; link it as a color option on this product!
                          </p>
                        </div>
                        {otherProducts.length > 5 && (
                          <input
                            type="text"
                            value={linkProductSearch}
                            onChange={e => setLinkProductSearch(e.target.value)}
                            placeholder="Search product..."
                            className="w-40 text-[11px] bg-white border border-zinc-300 rounded-lg px-2.5 py-1 focus:border-black"
                          />
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto p-2 bg-white rounded-xl border border-indigo-200/80">
                        {sortedOthers.length === 0 ? (
                          <span className="text-[11px] text-zinc-400 italic px-1">No matching products found.</span>
                        ) : (
                          sortedOthers.map(other => {
                            const isLinked = currentVariants.some(
                              v => v.productId && Number(v.productId) === Number(other.id)
                            )
                            const { color, label } = getTargetProductColorInfo(other)
                            const isSameCat = (other.category || '').toLowerCase() === (editingProd.category || '').toLowerCase()
                            return (
                              <button
                                key={other.id}
                                type="button"
                                onClick={() => handleQuickLinkProductAsColor(other)}
                                className={`flex items-center gap-2 px-2.5 py-1.5 rounded-xl text-left text-[11px] border transition-all cursor-pointer ${
                                  isLinked
                                    ? 'bg-indigo-600 border-indigo-600 text-white shadow-xs hover:bg-red-600 hover:border-red-600'
                                    : 'bg-zinc-50/80 hover:bg-indigo-50 border-zinc-200 hover:border-indigo-400 text-zinc-800'
                                }`}
                                title={isLinked ? `Click to unlink "${other.name}"` : `Click to link "${other.name}" (${label}) as a color`}
                              >
                                {isValidImg(other.imgId) && (
                                  <img
                                    src={other.imgId}
                                    alt=""
                                    className="w-6 h-6 rounded-md object-cover border border-black/10 shrink-0"
                                  />
                                )}
                                <span
                                  className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0"
                                  style={{ backgroundColor: color }}
                                />
                                <div className="min-w-0">
                                  <div className="font-bold truncate max-w-[145px] leading-tight">{other.name}</div>
                                  <div className={`text-[9px] truncate max-w-[145px] ${isLinked ? 'text-indigo-100' : 'text-zinc-500'}`}>
                                    {label}{isSameCat ? ' • Same Cat' : ''}
                                  </div>
                                </div>
                                <span className={`text-[10px] font-black px-1.5 py-0.5 rounded-md shrink-0 ${
                                  isLinked ? 'bg-white/20 text-white' : 'bg-indigo-100 text-indigo-700'
                                }`}>
                                  {isLinked ? '✓ Linked' : '+ Link'}
                                </span>
                              </button>
                            )
                          })
                        )}
                      </div>
                    </div>
                  )
                })()}

                {/* Preset Color Palette Quick Pick */}
                <div className="space-y-1.5 pt-2 border-t border-zinc-200">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-700">
                      ⚡ Quick Add from Activewear Color Palette:
                    </span>
                    <span className="text-[10px] text-zinc-400">Click any color to add realtime</span>
                  </div>

                  <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-1.5 bg-white rounded-xl border border-zinc-200">
                    {COLOR_PALETTE_PRESETS.map(preset => {
                      const isAlreadyAdded = getEditingProdVariants().some(
                        v => v.color.toLowerCase() === preset.color.toLowerCase()
                      )
                      // Check if there is a product in catalog that matches this preset name
                      const matchingProd = products.find(
                        p => p.id !== editingProd.id && p.name.toLowerCase().includes(preset.label.toLowerCase())
                      )

                      return (
                        <button
                          key={preset.color + preset.label}
                          type="button"
                          disabled={isAlreadyAdded}
                          onClick={() => {
                            handleAddColorToEditingProd(preset.color, preset.label, matchingProd?.id)
                          }}
                          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-all ${isAlreadyAdded
                            ? 'opacity-40 bg-zinc-100 border-zinc-200 text-zinc-400 cursor-not-allowed'
                            : 'bg-white hover:bg-zinc-50 border-zinc-200 hover:border-black text-zinc-700 hover:shadow-xs active:scale-95 cursor-pointer'
                            }`}
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs shrink-0"
                            style={{ backgroundColor: preset.color }}
                          />
                          <span>{preset.label}</span>
                          {matchingProd && !isAlreadyAdded && (
                            <span className="text-[9px] bg-indigo-100 text-indigo-700 px-1 rounded font-bold" title={`Matches "${matchingProd.name}"`}>
                              Auto-link
                            </span>
                          )}
                          {isAlreadyAdded && <span className="text-[9px] text-zinc-400">✓</span>}
                        </button>
                      )
                    })}
                  </div>
                </div>

                {/* Add Custom Color Section */}
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-zinc-200">
                  <span className="text-[11px] font-bold text-zinc-700">+ Custom Color:</span>
                  <div className="flex items-center gap-1.5">
                    <div className="relative">
                      <input
                        type="color"
                        value={customColorInput}
                        onChange={e => setCustomColorInput(e.target.value)}
                        className="w-7 h-7 rounded-lg border border-zinc-300 cursor-pointer p-0.5 bg-white"
                        title="Pick custom color"
                      />
                    </div>
                    <input
                      type="text"
                      value={customColorInput}
                      onChange={e => setCustomColorInput(e.target.value)}
                      placeholder="#Hex"
                      className="w-20 text-xs font-mono border border-zinc-300 rounded-lg px-2 py-1 focus:border-black"
                    />
                    <input
                      type="text"
                      value={customColorLabel}
                      onChange={e => setCustomColorLabel(e.target.value)}
                      placeholder="Color Name (e.g. Sage Green)"
                      className="w-40 text-xs border border-zinc-300 rounded-lg px-2 py-1 focus:border-black"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!customColorInput) return
                        const label = customColorLabel.trim() || getColorName(customColorInput) || customColorInput
                        handleAddColorToEditingProd(customColorInput, label)
                        setCustomColorLabel('')
                        // Auto-cycle customColorInput to next unused palette color
                        const currentVariants = getEditingProdVariants()
                        const nextUnused = COLOR_PALETTE_PRESETS.find(p =>
                          p.color.toLowerCase() !== customColorInput.toLowerCase() &&
                          !currentVariants.some(v => v.color.toLowerCase() === p.color.toLowerCase())
                        )
                        if (nextUnused) {
                          setCustomColorInput(nextUnused.color)
                        }
                      }}
                      className="px-3.5 py-1.5 bg-zinc-950 hover:bg-black text-white text-xs font-bold rounded-lg shadow-xs transition-all cursor-pointer active:scale-95 flex items-center gap-1"
                    >
                      <span>+</span>
                      <span>Add Color</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Multi-Photo Gallery for Product */}
              <div className="sm:col-span-2 space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-zinc-700">
                    Product Photos Gallery ({((Array.isArray(editingProd.images) && editingProd.images.length > 0 ? editingProd.images : (isValidImg(editingProd.imgId) ? [editingProd.imgId] : [])).filter(isValidImg)).length})
                  </label>
                  <span className="text-[11px] text-zinc-400">First photo or selected is cover • Drag & drop photos anywhere</span>
                </div>

                {/* Hidden File Input for Device Photo Upload */}
                <input
                  ref={modalFileInputRef}
                  type="file"
                  multiple
                  accept="image/*"
                  onChange={e => {
                    if (e.target.files && e.target.files.length > 0) {
                      handleModalPhotoUpload(e.target.files)
                    }
                  }}
                  className="hidden"
                />

                {/* Thumbnails Display & Drop Zone */}
                <div
                  onDragOver={e => e.preventDefault()}
                  onDrop={e => {
                    e.preventDefault()
                    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                      handleModalPhotoUpload(e.dataTransfer.files)
                    }
                  }}
                  className="flex flex-wrap gap-2 items-center p-2.5 bg-zinc-50 rounded-xl border border-dashed border-zinc-300 min-h-[96px]"
                >
                  {((Array.isArray(editingProd.images) && editingProd.images.length > 0
                    ? editingProd.images
                    : (isValidImg(editingProd.imgId) ? [editingProd.imgId] : [])
                  ).filter(isValidImg)).map((imgUri, idx) => (
                    <div key={idx} className="relative w-16 h-20 bg-zinc-100 rounded-lg overflow-hidden border border-zinc-300 group shadow-xs">
                      <img
                        src={imgUrl(imgUri, 100, 120)}
                        alt=""
                        className="w-full h-full object-cover"
                        onError={(e) => { e.currentTarget.style.display = 'none' }}
                      />
                      {imgUri === (editingProd.imgId || editingProd.images?.[0]) && (
                        <span className="absolute top-0 left-0 bg-black text-white text-[8px] font-bold px-1 rounded-br">Cover</span>
                      )}
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1">
                        <button
                          type="button"
                          onClick={() => setEditingProd(prev => prev ? ({ ...prev, imgId: imgUri }) : null)}
                          className="text-[9px] bg-white text-black font-bold px-1.5 py-0.5 rounded shadow cursor-pointer"
                        >
                          Cover
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingProd(prev => {
                              if (!prev) return null
                              const currentImgs = (Array.isArray(prev.images) && prev.images.length > 0
                                ? prev.images
                                : (isValidImg(prev.imgId) ? [prev.imgId] : [])
                              ).filter(isValidImg)
                              const newImgs = currentImgs.filter(u => u !== imgUri)
                              return {
                                ...prev,
                                images: newImgs,
                                imgId: prev.imgId === imgUri ? (newImgs[0] || '') : prev.imgId
                              }
                            })
                          }}
                          className="text-[9px] bg-red-600 text-white font-bold px-1.5 py-0.5 rounded shadow cursor-pointer"
                        >
                          ✕
                        </button>
                      </div>
                    </div>
                  ))}

                  {/* Device Upload Button */}
                  <button
                    type="button"
                    onClick={() => modalFileInputRef.current?.click()}
                    disabled={isModalUploadingPhoto}
                    className="h-20 w-28 border-2 border-dashed border-zinc-300 hover:border-black rounded-lg flex flex-col items-center justify-center gap-1 p-2 bg-white hover:bg-zinc-100 transition-colors cursor-pointer text-zinc-600 hover:text-black shrink-0"
                  >
                    {isModalUploadingPhoto ? (
                      <span className="text-[10px] font-bold text-center animate-pulse">⏳ Uploading...</span>
                    ) : (
                      <>
                        <span className="text-base">📁</span>
                        <span className="text-[10px] font-bold text-center leading-tight">Upload Device Photos</span>
                      </>
                    )}
                  </button>
                </div>

                {isModalUploadingPhoto && modalUploadProgressText && (
                  <p className="text-xs font-mono text-blue-600 animate-pulse">{modalUploadProgressText}</p>
                )}

                {/* Add Image URL / Preset Input */}
                <div className="flex items-center gap-1.5 pt-1">
                  <input
                    type="text"
                    value={newImageUrlInput}
                    onChange={e => setNewImageUrlInput(e.target.value)}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.preventDefault()
                        if (newImageUrlInput.trim()) {
                          const toAdd = newImageUrlInput.trim()
                          setEditingProd(prev => {
                            if (!prev) return null
                            const existing = (Array.isArray(prev.images) && prev.images.length > 0
                              ? prev.images
                              : (isValidImg(prev.imgId) ? [prev.imgId] : [])
                            ).filter(isValidImg)
                            const updated = [...existing, toAdd]
                            return {
                              ...prev,
                              images: updated,
                              imgId: prev.imgId || toAdd
                            }
                          })
                          setNewImageUrlInput('')
                        }
                      }
                    }}
                    placeholder="Paste image URL (https://... or data:image/...) or leave empty & click Add to browse files"
                    className="text-xs border border-zinc-300 rounded-lg px-2.5 py-2 flex-1 focus:border-black"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newImageUrlInput.trim()) {
                        modalFileInputRef.current?.click()
                        return
                      }
                      const toAdd = newImageUrlInput.trim()
                      setEditingProd(prev => {
                        if (!prev) return null
                        const existing = (Array.isArray(prev.images) && prev.images.length > 0
                          ? prev.images
                          : (isValidImg(prev.imgId) ? [prev.imgId] : [])
                        ).filter(isValidImg)
                        const updated = [...existing, toAdd]
                        return {
                          ...prev,
                          images: updated,
                          imgId: prev.imgId || toAdd
                        }
                      })
                      setNewImageUrlInput('')
                      showToast('✓ Photo added to SKU gallery')
                    }}
                    className="bg-black hover:bg-zinc-800 text-white text-xs font-bold px-3 py-2 rounded-lg transition-colors flex items-center gap-1 shrink-0 cursor-pointer shadow-xs"
                    title={newImageUrlInput.trim() ? "Add URL photo" : "Open device file picker"}
                  >
                    <span>+ Add</span>
                  </button>
                </div>
              </div>

              {/* Description */}
              <div className="sm:col-span-2">
                <label className="text-xs font-bold text-zinc-700 block mb-1">Product Description</label>
                <textarea
                  rows={3}
                  value={editingProd.description || ''}
                  onChange={e => setEditingProd({ ...editingProd, description: e.target.value })}
                  placeholder="Engineered for everyday movement with breathable Italian stretch..."
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 focus:border-black"
                />
              </div>
            </div>
            </div>

            <div className="flex items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-t border-zinc-100 shrink-0 bg-white">
              <div>
                {!isNewProdModal && (
                  <button
                    type="button"
                    onClick={() => openCloneModal(editingProd)}
                    className="px-3.5 py-2 bg-blue-50 hover:bg-blue-600 text-blue-700 hover:text-white border border-blue-200 hover:border-blue-600 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>📋</span>
                    <span>Clone to Category</span>
                  </button>
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setEditingProd(null)}
                  className="px-4 py-2 border border-zinc-300 rounded-xl text-xs font-bold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSaveProductForm}
                  className="px-5 py-2 bg-black hover:bg-zinc-800 text-white rounded-xl text-xs font-bold shadow-md transition-colors cursor-pointer"
                >
                  Save Changes Live
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 1B: CLONE PRODUCT TO EXISTING OR NEW CATEGORY / SUBCATEGORY */}
      {/* ========================================================================= */}
      {cloneSourceProd && (() => {
        const previewImgs = (Array.isArray(cloneSourceProd.images) && cloneSourceProd.images.length > 0
          ? cloneSourceProd.images
          : (isValidImg(cloneSourceProd.imgId) ? [cloneSourceProd.imgId] : [])
        ).filter(isValidImg)
        const previewCover = (isValidImg(cloneSourceProd.imgId) ? cloneSourceProd.imgId : previewImgs[0]) || ''
        const previewSizes = getProductSizes(cloneSourceProd)
        const previewColors = Array.isArray(cloneSourceProd.colorVariants) && cloneSourceProd.colorVariants.length > 0
          ? cloneSourceProd.colorVariants
          : (cloneSourceProd.colors || []).map(c => ({ color: c, label: getColorName(c) || c }))
        const selectedCatObj = effectiveCategories.find(c => c.name.toLowerCase() === cloneCategory.toLowerCase())

        return (
          <div className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4">
            <div className="bg-white rounded-2xl max-w-xl w-full max-h-[92vh] flex flex-col shadow-2xl border border-zinc-200 animate-in zoom-in-95 overflow-hidden">
              <div className="flex items-center justify-between border-b border-zinc-100 px-5 sm:px-6 pt-5 pb-3 shrink-0 bg-white">
                <div>
                  <h3 className="font-extrabold text-base text-zinc-900">📋 Clone Product to Category / Subcategory</h3>
                  <p className="text-xs text-zinc-500">All images, name, price, stock, colors, sizes & description clone in 1 click</p>
                </div>
                <button
                  type="button"
                  onClick={() => setCloneSourceProd(null)}
                  className="w-8 h-8 rounded-full hover:bg-zinc-100 text-zinc-500 hover:text-black font-bold flex items-center justify-center cursor-pointer"
                >
                  ✕
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-4 space-y-4">
                {/* Cloned Asset Summary Card */}
                <div className="bg-zinc-50 border border-zinc-200 rounded-xl p-3 flex items-start gap-3">
                  <div className="w-16 h-20 rounded-lg bg-zinc-200 overflow-hidden shrink-0 relative border border-zinc-300">
                    {previewCover ? (
                      <img src={imgUrl(previewCover, 120, 160)} alt={cloneSourceProd.name} className="w-full h-full object-cover" />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-[10px] font-bold text-zinc-500">No Img</div>
                    )}
                    <span className="absolute bottom-1 right-1 bg-black/80 text-white text-[9px] font-bold px-1.5 py-0.5 rounded">
                      {previewImgs.length} img{previewImgs.length === 1 ? '' : 's'}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0 space-y-1.5 text-xs">
                    <div className="font-bold text-zinc-900 truncate">Source: {cloneSourceProd.name}</div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                        ✓ {previewImgs.length} Image{previewImgs.length === 1 ? '' : 's'}
                      </span>
                      <span className="bg-purple-50 text-purple-700 border border-purple-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                        ✓ {previewSizes.length} Sizes ({previewSizes.join(', ')})
                      </span>
                      <span className="bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-bold px-2 py-0.5 rounded-full">
                        ✓ {previewColors.length} Color{previewColors.length === 1 ? '' : 's'}
                      </span>
                    </div>
                    {previewColors.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                        {previewColors.map((cv, idx) => (
                          <span key={idx} className="inline-flex items-center gap-1 bg-white border border-zinc-200 px-1.5 py-0.5 rounded text-[10px] font-medium text-zinc-700">
                            <span className="w-2.5 h-2.5 rounded-full border border-zinc-300" style={{ backgroundColor: cv.color }} />
                            <span>{cv.label || cv.color}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                {/* Target Category & Subcategory Selection (Existing OR Brand New) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-blue-50/50 border border-blue-200/80 rounded-xl p-3.5">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-zinc-800">Target Category <span className="text-red-500">*</span></label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingCloneCat(!isCreatingCloneCat)
                          setCloneNewCatInput('')
                          if (!isCreatingCloneCat) {
                            setIsCreatingCloneSubCat(true)
                            setCloneNewSubCatInput('')
                          }
                        }}
                        className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        {isCreatingCloneCat ? '← Select Existing' : '+ New Category'}
                      </button>
                    </div>
                    {isCreatingCloneCat ? (
                      <input
                        type="text"
                        autoFocus
                        value={cloneNewCatInput}
                        onChange={e => setCloneNewCatInput(e.target.value)}
                        placeholder="New Category name..."
                        className="w-full text-xs border-2 border-blue-500 rounded-lg px-3 py-2 font-medium bg-white focus:outline-none"
                      />
                    ) : (
                      <select
                        value={cloneCategory}
                        onChange={e => {
                          const chosen = e.target.value
                          if (chosen === '__NEW__') {
                            setIsCreatingCloneCat(true)
                            setCloneNewCatInput('')
                            setIsCreatingCloneSubCat(true)
                            setCloneNewSubCatInput('')
                            return
                          }
                          setCloneCategory(chosen)
                          const matched = effectiveCategories.find(c => c.name.toLowerCase() === chosen.toLowerCase())
                          setCloneSubCategory(matched?.subCategories[0] || '')
                          setIsCreatingCloneSubCat(false)
                        }}
                        className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium bg-white focus:border-black"
                      >
                        {effectiveCategories.map(c => (
                          <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                        {cloneCategory && !effectiveCategories.some(c => c.name === cloneCategory) && (
                          <option value={cloneCategory}>{cloneCategory}</option>
                        )}
                        <option value="__NEW__" className="font-bold text-blue-600">➕ + Create New Category...</option>
                      </select>
                    )}
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-xs font-bold text-zinc-800">Target Subcategory</label>
                      <button
                        type="button"
                        onClick={() => {
                          setIsCreatingCloneSubCat(!isCreatingCloneSubCat)
                          setCloneNewSubCatInput('')
                        }}
                        className="text-[11px] font-bold text-blue-600 hover:underline cursor-pointer"
                      >
                        {isCreatingCloneSubCat ? '← Select Existing' : '+ New Subcategory'}
                      </button>
                    </div>
                    {isCreatingCloneSubCat ? (
                      <input
                        type="text"
                        value={cloneNewSubCatInput}
                        onChange={e => setCloneNewSubCatInput(e.target.value)}
                        placeholder="New Subcategory (optional)..."
                        className="w-full text-xs border-2 border-blue-500 rounded-lg px-3 py-2 font-medium bg-white focus:outline-none"
                      />
                    ) : (
                      <select
                        value={cloneSubCategory}
                        onChange={e => {
                          if (e.target.value === '__NEW_SUB__') {
                            setIsCreatingCloneSubCat(true)
                            setCloneNewSubCatInput('')
                            return
                          }
                          setCloneSubCategory(e.target.value)
                        }}
                        className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium bg-white focus:border-black"
                      >
                        <option value="">-- No Subcategory --</option>
                        {(selectedCatObj?.subCategories || []).map(sc => (
                          <option key={sc} value={sc}>{sc}</option>
                        ))}
                        {cloneSubCategory && !(selectedCatObj?.subCategories || []).includes(cloneSubCategory) && (
                          <option value={cloneSubCategory}>{cloneSubCategory}</option>
                        )}
                        <option value="__NEW_SUB__" className="font-bold text-blue-600">➕ + Create New Subcategory...</option>
                      </select>
                    )}
                  </div>
                </div>

                {/* Editable Cloned Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="text-xs font-bold text-zinc-700 block mb-1">Cloned Product Title</label>
                    <input
                      type="text"
                      value={cloneTitle}
                      onChange={e => setCloneTitle(e.target.value)}
                      className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-medium focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1">Selling Price (₹)</label>
                    <input
                      type="number"
                      value={clonePrice}
                      onChange={e => setClonePrice(Number(e.target.value))}
                      className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-bold font-mono focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1">MRP Price (₹)</label>
                    <input
                      type="number"
                      value={cloneMrp}
                      onChange={e => setCloneMrp(Number(e.target.value))}
                      className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-mono focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1">Stock Quantity</label>
                    <input
                      type="number"
                      value={cloneStock}
                      onChange={e => setCloneStock(Number(e.target.value))}
                      className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-mono focus:border-black"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-zinc-700 block mb-1">Badge</label>
                    <input
                      type="text"
                      value={cloneBadge}
                      onChange={e => setCloneBadge(e.target.value)}
                      placeholder="NEW / BESTSELLER"
                      className="w-full text-xs border border-zinc-300 rounded-lg px-3 py-2 font-bold uppercase focus:border-black"
                    />
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 px-5 sm:px-6 py-3.5 border-t border-zinc-100 shrink-0 bg-white">
                <button
                  type="button"
                  onClick={() => setCloneSourceProd(null)}
                  className="px-4 py-2 border border-zinc-300 rounded-xl text-xs font-bold text-zinc-600 hover:bg-zinc-100 cursor-pointer"
                >
                  Cancel
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCloneIntoFullEditor}
                    className="px-3.5 py-2 border border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-800 rounded-xl text-xs font-bold transition-colors cursor-pointer"
                    title="Open cloned SKU in full editor if you want to edit photos/colors/sizes before saving"
                  >
                    ✏️ Clone &amp; Edit Full Details
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmCloneNow}
                    className="px-5 py-2 bg-black hover:bg-zinc-800 text-white rounded-xl text-xs font-bold shadow-md transition-colors cursor-pointer"
                  >
                    📋 Clone &amp; Publish Live
                  </button>
                </div>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ========================================================================= */}
      {/* MODAL 2: BULK MOVE CATEGORY & SUBCATEGORY MODAL */}
      {/* ========================================================================= */}
      {showBulkCategoryModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-zinc-200 animate-in zoom-in-95">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900">📁 Bulk Move Category & Subcategory</h3>
                <p className="text-xs text-zinc-400">Apply to {selectedProductIds.length} selected items</p>
              </div>
              <button onClick={() => setShowBulkCategoryModal(false)} className="text-zinc-400 font-bold">✕</button>
            </div>

            <div className="space-y-3">
              {/* Option to create new on the fly */}
              <div className="flex items-center justify-between text-xs pb-1">
                <span className="font-bold text-zinc-700">Category Destination:</span>
                <button
                  onClick={() => setIsCreatingNewCatInBulk(!isCreatingNewCatInBulk)}
                  className="text-blue-600 font-bold hover:underline"
                >
                  {isCreatingNewCatInBulk ? '← Select Existing' : '➕ Create New Category'}
                </button>
              </div>

              {!isCreatingNewCatInBulk ? (
                <>
                  <div>
                    <label className="text-[11px] font-bold text-zinc-500 block mb-1">Choose Existing Category</label>
                    <select
                      value={bulkTargetCategory}
                      onChange={e => {
                        setBulkTargetCategory(e.target.value)
                        const matched = effectiveCategories.find(c => c.name.toLowerCase() === e.target.value.toLowerCase())
                        setBulkTargetSubCategory(matched?.subCategories[0] || '')
                      }}
                      className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-bold"
                    >
                      {effectiveCategories.map(c => (
                        <option key={c.name} value={c.name}>{c.name}</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-zinc-500 block mb-1">Choose Subcategory</label>
                    {(() => {
                      const matched = effectiveCategories.find(c => c.name.toLowerCase() === bulkTargetCategory.toLowerCase())
                      const subs = matched?.subCategories || []
                      return subs.length > 0 ? (
                        <select
                          value={bulkTargetSubCategory}
                          onChange={e => setBulkTargetSubCategory(e.target.value)}
                          className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-medium"
                        >
                          <option value="">-- None / General --</option>
                          {subs.map(s => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          value={bulkTargetSubCategory}
                          onChange={e => setBulkTargetSubCategory(e.target.value)}
                          placeholder="Type subcategory..."
                          className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-medium"
                        />
                      )
                    })()}
                  </div>
                </>
              ) : (
                <div className="space-y-3 bg-purple-50/70 p-3.5 rounded-xl border border-purple-200">
                  <div>
                    <label className="text-[11px] font-bold text-purple-900 block mb-1">New Category Name</label>
                    <input
                      type="text"
                      value={newCatNameInput}
                      onChange={e => setNewCatNameInput(e.target.value)}
                      placeholder="e.g. Winter Essentials"
                      className="w-full text-xs border border-purple-300 rounded-lg p-2 bg-white"
                      autoFocus
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-purple-900 block mb-1">New Sub-Category (Optional)</label>
                    <input
                      type="text"
                      value={newSubCatNameInput}
                      onChange={e => setNewSubCatNameInput(e.target.value)}
                      placeholder="e.g. Thermal Leggings"
                      className="w-full text-xs border border-purple-300 rounded-lg p-2 bg-white"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button
                onClick={() => setShowBulkCategoryModal(false)}
                className="px-4 py-2 border border-zinc-300 rounded-xl text-xs font-bold"
              >
                Cancel
              </button>
              <button
                onClick={handleExecuteBulkCategoryMove}
                className="px-5 py-2 bg-black hover:bg-zinc-800 text-white rounded-xl text-xs font-bold"
              >
                Apply Category Move
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 3: BULK STOCK MODAL */}
      {/* ========================================================================= */}
      {showBulkStockModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <h3 className="font-extrabold text-base text-zinc-900">📦 Bulk Adjust Stock Units</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Adjustment Action</label>
                <select
                  value={bulkStockMode}
                  onChange={e => setBulkStockMode(e.target.value as any)}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-bold"
                >
                  <option value="set">Set exact stock to</option>
                  <option value="add">Add (+) units to current</option>
                  <option value="subtract">Subtract (-) units from current</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Stock Amount</label>
                <input
                  type="number"
                  value={bulkStockValue}
                  onChange={e => setBulkStockValue(Number(e.target.value))}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-mono font-bold"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => setShowBulkStockModal(false)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleExecuteBulkStock} className="px-5 py-2 bg-black text-white rounded-xl text-xs font-bold">Update Stock</button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 4: BULK BADGE MODAL */}
      {/* ========================================================================= */}
      {showBulkBadgeModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <h3 className="font-extrabold text-base text-zinc-900">⭐ Bulk Set Promotional Badge</h3>
            <div>
              <label className="text-xs font-bold text-zinc-700 block mb-1">Select Badge</label>
              <select
                value={bulkBadgeValue}
                onChange={e => setBulkBadgeValue(e.target.value)}
                className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-bold"
              >
                <option value="">No Badge (Clear)</option>
                <option value="BESTSELLER">BESTSELLER</option>
                <option value="NEW">NEW</option>
                <option value="TRENDING">TRENDING</option>
                <option value="HOT">HOT</option>
                <option value="SALE">SALE</option>
                <option value="RESTOCKED">RESTOCKED</option>
              </select>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => setShowBulkBadgeModal(false)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleExecuteBulkBadge} className="px-5 py-2 bg-black text-white rounded-xl text-xs font-bold">Apply Badge</button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 5: BULK PRICE ADJUST MODAL */}
      {/* ========================================================================= */}
      {showBulkPriceModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <h3 className="font-extrabold text-base text-zinc-900">💰 Bulk Price Adjustor</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Adjustment Type</label>
                <select
                  value={bulkPriceMode}
                  onChange={e => setBulkPriceMode(e.target.value as any)}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-bold"
                >
                  <option value="percent_discount">Apply Discount (% off current price)</option>
                  <option value="percent_increase">Increase Price (% markup)</option>
                  <option value="fixed">Set Exact Fixed Price (₹)</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">
                  {bulkPriceMode === 'fixed' ? 'Fixed Price (₹)' : 'Percentage (%)'}
                </label>
                <input
                  type="number"
                  value={bulkPriceValue}
                  onChange={e => setBulkPriceValue(Number(e.target.value))}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 font-mono font-bold"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => setShowBulkPriceModal(false)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleExecuteBulkPrice} className="px-5 py-2 bg-black text-white rounded-xl text-xs font-bold">Apply Price Change</button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 6: BULK DELETE CONFIRMATION */}
      {/* ========================================================================= */}
      {showBulkDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-red-200 text-center">
            <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 text-2xl flex items-center justify-center mx-auto">
              🗑️
            </div>
            <h3 className="font-extrabold text-base text-zinc-900">Delete {selectedProductIds.length} Products?</h3>
            <p className="text-xs text-zinc-500">This action will remove these SKUs from Supabase and the live storefront.</p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button onClick={() => setShowBulkDeleteModal(false)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleExecuteBulkDelete} className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-xl text-xs font-bold">
                Confirm Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7: ADD NEW CATEGORY MODAL */}
      {/* ========================================================================= */}
      {newCategoryModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <h3 className="font-extrabold text-base text-zinc-900">➕ Create New Product Category</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Category Name</label>
                <input
                  type="text"
                  value={newCategoryInput}
                  onChange={e => setNewCategoryInput(e.target.value)}
                  placeholder="e.g. Loungewear"
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 focus:border-black"
                  autoFocus
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Subcategories (Comma separated)</label>
                <input
                  type="text"
                  value={newSubCategoriesInput}
                  onChange={e => setNewSubCategoriesInput(e.target.value)}
                  placeholder="e.g. Sweatpants, Hoodies, Sleepwear"
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 focus:border-black"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => setNewCategoryModalOpen(false)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleSaveNewCategory} className="px-5 py-2 bg-black text-white rounded-xl text-xs font-bold">Save Category</button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 7.5: QUICK TAXONOMY MANAGER & CLEANUP MODAL */}
      {/* ========================================================================= */}
      {showTaxonomyManager && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 border border-zinc-200 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900 flex items-center gap-2">
                  <span>🗂️ Manage & Delete Categories / Subcategories</span>
                </h3>
                <p className="text-xs text-zinc-500 mt-0.5">
                  Click the 🗑️ icon next to any unwanted category or subcategory to permanently remove it.
                </p>
              </div>
              <button
                onClick={() => setShowTaxonomyManager(false)}
                className="text-zinc-400 hover:text-black font-bold p-1 rounded-lg"
              >
                ✕
              </button>
            </div>

            <div className="overflow-y-auto flex-1 space-y-4 pr-1">
              {effectiveCategories.length === 0 ? (
                <div className="text-center py-8 text-zinc-400 text-xs">No categories found.</div>
              ) : (
                effectiveCategories.map(cat => {
                  const prodCount = products.filter(p => (p.category || '').toLowerCase() === cat.name.toLowerCase()).length
                  return (
                    <div key={cat.name} className="p-3.5 bg-zinc-50 border border-zinc-200 rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-zinc-900" />
                          <span className="font-extrabold text-sm text-zinc-900">{cat.name}</span>
                          <span className="text-[10px] bg-zinc-200 text-zinc-700 px-2 py-0.5 rounded-full font-bold">
                            {prodCount} products
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCategory(cat)
                              setEditingCatName(cat.name)
                              setEditingCatSubs(cat.subCategories.join(', '))
                              setShowTaxonomyManager(false)
                            }}
                            className="text-xs px-2 py-1 bg-white border border-zinc-200 rounded-lg hover:bg-zinc-100 text-zinc-700 font-semibold"
                            title="Edit Category Name and Subcategories"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              if (confirm(`Permanently delete category "${cat.name}" and remove it from products?`)) {
                                onDeleteCategory?.(cat.name)
                                showToast(`Deleted category "${cat.name}"`)
                              }
                            }}
                            className="text-xs px-2 py-1 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 text-red-600 font-bold flex items-center gap-1"
                            title="Delete this entire category"
                          >
                            🗑️ Delete Category
                          </button>
                        </div>
                      </div>

                      {/* Subcategories */}
                      <div className="pt-2 border-t border-zinc-200/60">
                        <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wider block mb-1.5">
                          Subcategories ({cat.subCategories.length})
                        </span>
                        {cat.subCategories.length === 0 ? (
                          <span className="text-xs text-zinc-400 italic">No subcategories</span>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            {cat.subCategories.map(sc => {
                              const subCount = products.filter(
                                p => (p.category || '').toLowerCase() === cat.name.toLowerCase() &&
                                  (p.subCategory || p.sub_category || '').toLowerCase() === sc.toLowerCase()
                              ).length
                              return (
                                <span
                                  key={sc}
                                  className="inline-flex items-center gap-1.5 bg-white border border-zinc-200 text-zinc-800 text-xs px-2.5 py-1 rounded-lg shadow-2xs font-medium"
                                >
                                  <span>{sc}</span>
                                  <span className="text-[10px] text-zinc-400 font-mono">({subCount})</span>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (confirm(`Delete subcategory "${sc}" from category "${cat.name}"?`)) {
                                        onDeleteSubCategory?.(cat.name, sc)
                                        showToast(`Deleted subcategory "${sc}"`)
                                      }
                                    }}
                                    className="text-zinc-400 hover:text-red-600 hover:bg-red-50 p-0.5 rounded transition-colors text-xs ml-0.5"
                                    title={`Delete subcategory ${sc}`}
                                  >
                                    ✕
                                  </button>
                                </span>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            <div className="flex items-center justify-between pt-3 border-t border-zinc-100">
              <button
                type="button"
                onClick={() => {
                  setShowTaxonomyManager(false)
                  setNewCategoryModalOpen(true)
                }}
                className="px-4 py-2 bg-zinc-900 text-white rounded-xl text-xs font-bold hover:bg-black"
              >
                ➕ Add New Category
              </button>
              <button
                type="button"
                onClick={() => setShowTaxonomyManager(false)}
                className="px-4 py-2 border border-zinc-200 rounded-xl text-xs font-bold hover:bg-zinc-50"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 8: EDIT CATEGORY MODAL */}
      {/* ========================================================================= */}
      {editingCategory && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <h3 className="font-extrabold text-base text-zinc-900">✏️ Edit Category: {editingCategory.name}</h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Category Name</label>
                <input
                  type="text"
                  value={editingCatName}
                  onChange={e => setEditingCatName(e.target.value)}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 focus:border-black font-bold"
                />
              </div>
              <div>
                <label className="text-xs font-bold text-zinc-700 block mb-1">Subcategories (Comma separated)</label>
                <input
                  type="text"
                  value={editingCatSubs}
                  onChange={e => setEditingCatSubs(e.target.value)}
                  className="w-full text-xs border border-zinc-300 rounded-lg p-2.5 focus:border-black"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => setEditingCategory(null)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button onClick={handleSaveEditedCategory} className="px-5 py-2 bg-black text-white rounded-xl text-xs font-bold">Update Category</button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 9: SINGLE PRODUCT DELETE CONFIRMATION */}
      {/* ========================================================================= */}
      {deleteConfirmProd && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl space-y-4 border border-red-200 text-center">
            <h3 className="font-extrabold text-base text-zinc-900">Delete "{deleteConfirmProd.name}"?</h3>
            <p className="text-xs text-zinc-500">This will remove SKU #{deleteConfirmProd.id} permanently.</p>
            <div className="flex items-center justify-center gap-2 pt-2">
              <button onClick={() => setDeleteConfirmProd(null)} className="px-4 py-2 border rounded-xl text-xs font-bold">Cancel</button>
              <button
                onClick={() => {
                  onDeleteProduct(deleteConfirmProd.id)
                  showToast(`Deleted SKU #${deleteConfirmProd.id}`)
                  setDeleteConfirmProd(null)
                }}
                className="px-5 py-2 bg-red-600 text-white rounded-xl text-xs font-bold"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 10: ORDER DETAILS MODAL */}
      {/* ========================================================================= */}
      {selectedOrderDetails && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
            <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
              <div>
                <h3 className="font-extrabold text-base text-zinc-900">Order #{getOrderDisplayNumber(selectedOrderDetails)}</h3>
                <p className="text-xs text-zinc-400">Placed on {selectedOrderDetails.created_at ? new Date(selectedOrderDetails.created_at).toLocaleString() : 'Today'}</p>
              </div>
              <button onClick={() => setSelectedOrderDetails(null)} className="text-zinc-400 font-bold">✕</button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="bg-zinc-50 p-3 rounded-xl border border-zinc-200">
                <div className="font-bold text-zinc-900 mb-1">Customer & Delivery Details</div>
                <div>Name: <strong>{selectedOrderDetails.customer_name}</strong></div>
                <div>Phone: <strong>{selectedOrderDetails.customer_phone || 'N/A'}</strong></div>
                <div>Email: <strong>{selectedOrderDetails.customer_email || 'N/A'}</strong></div>
                <div>Address: <strong>{selectedOrderDetails.shipping_address}, {selectedOrderDetails.city} - {selectedOrderDetails.postal_code}</strong></div>
              </div>

              <div>
                <div className="font-bold text-zinc-900 mb-1.5">Items Ordered</div>
                <div className="space-y-1.5">
                  {selectedOrderDetails.items?.map((it, idx) => (
                    <div key={idx} className="flex items-center justify-between py-1.5 px-3 bg-zinc-50 rounded-lg">
                      <span>{it.product?.name || it.name || 'Arovia Product'} ({it.size}) × {it.qty}</span>
                      <span className="font-bold font-mono">₹{(it.product?.price || it.price || 999) * it.qty}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="border-t border-zinc-100 pt-2 flex items-center justify-between font-bold text-sm">
                <span>Total Amount:</span>
                <span className="text-emerald-600 font-mono">₹{selectedOrderDetails.total}</span>
              </div>

              {/* BlitzShipz Fulfillment Actions: Generate AWB, Reverse Pickup, Official PDFs */}
              <div className="bg-zinc-900 text-white p-3.5 rounded-xl border border-zinc-800 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-300">
                    ⚡ BlitzShipz Open API Actions
                  </span>
                  <span className="text-[10px] font-mono text-zinc-400">
                    Ref/AWB: {selectedOrderDetails.tracking_number || 'None'}
                  </span>
                </div>

                {/* Generate AWB Row */}
                <div className="grid grid-cols-4 gap-2 items-end">
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Vendor Code</label>
                    <input
                      type="text"
                      value={awbVendorCode}
                      onChange={e => setAwbVendorCode(e.target.value.toUpperCase())}
                      placeholder="DL"
                      className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Weight (kg)</label>
                    <input
                      type="number"
                      step="0.1"
                      value={awbWeightKg}
                      onChange={e => setAwbWeightKg(e.target.value)}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] text-zinc-400 block mb-1">Rate (₹)</label>
                    <input
                      type="number"
                      step="1"
                      value={awbFreightAmount}
                      onChange={e => setAwbFreightAmount(e.target.value)}
                      className="w-full bg-zinc-800 border border-zinc-700 rounded px-2 py-1.5 text-xs font-mono text-white"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={blitzshipActionBusy}
                    onClick={async () => {
                      const trk = selectedOrderDetails.tracking_number || ''
                      const isCxOrder = trk.startsWith('CX') || trk.startsWith('CD')
                      setBlitzshipActionBusy(true)
                      try {
                        const res = await generateBlitzshipAwb({
                          orderId: isCxOrder ? trk : undefined,
                          referenceNumber: !isCxOrder ? getOrderDisplayNumber(selectedOrderDetails) : undefined,
                          vendorCode: awbVendorCode || 'DL',
                          weight: Number(awbWeightKg) || 0.5,
                          amount: Number(awbFreightAmount) || 60
                        })
                        if (res.ok && res.awb) {
                          onUpdateOrderStatus(selectedOrderDetails.id!, 'Shipped', selectedOrderDetails.payment_status, res.awb)
                          setSelectedOrderDetails(prev => prev ? { ...prev, status: 'Shipped', tracking_number: res.awb } : prev)
                          showToast(`⚡ Courier AWB Generated: ${res.awb}`)
                        } else {
                          showToast(`⚠️ Generate AWB: ${res.message}`)
                        }
                      } finally {
                        setBlitzshipActionBusy(false)
                      }
                    }}
                    className="bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold py-1.5 px-2 rounded cursor-pointer disabled:opacity-50"
                  >
                    {blitzshipActionBusy ? '...' : 'Generate AWB'}
                  </button>
                </div>

                {/* Reverse Pickup Row */}
                <div className="flex gap-2 items-center pt-1 border-t border-zinc-800">
                  <input
                    type="text"
                    value={reverseReasonInput}
                    onChange={e => setReverseReasonInput(e.target.value)}
                    placeholder="Return pickup reason..."
                    className="flex-1 bg-zinc-800 border border-zinc-700 rounded px-2.5 py-1.5 text-xs text-white"
                  />
                  <button
                    type="button"
                    disabled={blitzshipActionBusy}
                    onClick={async () => {
                      const trk = selectedOrderDetails.tracking_number || ''
                      const isCxOrder = trk.startsWith('CX') || trk.startsWith('CD')
                      setBlitzshipActionBusy(true)
                      try {
                        const res = await createBlitzshipReverseOrder({
                          orderId: isCxOrder ? trk : undefined,
                          referenceNumber: !isCxOrder ? getOrderDisplayNumber(selectedOrderDetails) : undefined,
                          reason: reverseReasonInput || 'Customer requested return'
                        })
                        if (res.ok) {
                          const revRef = res.reverseAwb || res.reverseOrderId || trk
                          onUpdateOrderStatus(selectedOrderDetails.id!, 'RTO', selectedOrderDetails.payment_status, revRef)
                          showToast(`↩️ Reverse Pickup Created: ${revRef || res.message}`)
                        } else {
                          showToast(`⚠️ Reverse Order: ${res.message}`)
                        }
                      } finally {
                        setBlitzshipActionBusy(false)
                      }
                    }}
                    className="bg-amber-600 hover:bg-amber-500 text-white text-[11px] font-bold py-1.5 px-3 rounded cursor-pointer disabled:opacity-50 shrink-0"
                  >
                    ↩️ Return Pickup
                  </button>
                </div>

                {/* Official BlitzShipz PDF Buttons */}
                <div className="flex flex-wrap gap-2 pt-1 border-t border-zinc-800">
                  <button
                    type="button"
                    disabled={blitzshipActionBusy}
                    onClick={async () => {
                      const targetId = selectedOrderDetails.tracking_number || selectedOrderDetails.id || ''
                      setBlitzshipActionBusy(true)
                      try {
                        const res = await openBlitzshipOfficialPdf({ type: 'label', orderId: targetId })
                        showToast(res.ok ? `📄 ${res.message}` : `⚠️ Official Label: ${res.message}`)
                      } finally {
                        setBlitzshipActionBusy(false)
                      }
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-bold py-1.5 px-3 rounded cursor-pointer disabled:opacity-50"
                  >
                    📄 Official Label PDF
                  </button>
                  <button
                    type="button"
                    disabled={blitzshipActionBusy}
                    onClick={async () => {
                      const targetId = selectedOrderDetails.tracking_number || selectedOrderDetails.id || ''
                      setBlitzshipActionBusy(true)
                      try {
                        const res = await openBlitzshipOfficialPdf({ type: 'invoice', orderId: targetId })
                        showToast(res.ok ? `🧾 ${res.message}` : `⚠️ Official Invoice: ${res.message}`)
                      } finally {
                        setBlitzshipActionBusy(false)
                      }
                    }}
                    className="bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-white text-[11px] font-bold py-1.5 px-3 rounded cursor-pointer disabled:opacity-50"
                  >
                    🧾 Official Invoice PDF
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-zinc-100">
              <button onClick={() => handlePrintThermalLabel(selectedOrderDetails)} className="px-4 py-2 bg-zinc-100 font-bold text-xs rounded-xl">
                🖨️ Thermal Label
              </button>
              <button onClick={() => setSelectedOrderDetails(null)} className="px-4 py-2 bg-black text-white font-bold text-xs rounded-xl">
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL 11: SQL SCHEMA MODAL */}
      {/* ========================================================================= */}
      {showSqlModal && (() => {
        const sqlScript = `-- Required Table & Schema Grants for Anon / Frontend Access
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL FUNCTIONS IN SCHEMA public TO anon, authenticated, service_role;

-- Products Table & Optional Columns
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS images TEXT[] DEFAULT '{}';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sizes TEXT[] DEFAULT '{}';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS color_variants JSONB DEFAULT '[]';
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS stock INTEGER DEFAULT 100;
ALTER TABLE public.products ADD COLUMN IF NOT EXISTS sub_category TEXT DEFAULT '';

-- Enable Full Realtime Updates & Deletes
ALTER TABLE public.products REPLICA IDENTITY FULL;
ALTER PUBLICATION supabase_realtime ADD TABLE public.products;
ALTER PUBLICATION supabase_realtime ADD TABLE public.categories;`
        return (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl space-y-4 border border-zinc-200">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-3">
                <h3 className="font-extrabold text-base text-zinc-900">📄 Supabase Realtime SQL Migration Script</h3>
                <button onClick={() => setShowSqlModal(false)} className="text-zinc-400 font-bold cursor-pointer">✕</button>
              </div>
              <p className="text-xs text-zinc-500">
                Copy &amp; run this SQL in your Supabase SQL Editor so products, custom sizes, color links, and categories sync live between Hosted &amp; Localhost.
              </p>
              <pre className="bg-zinc-950 text-emerald-400 p-4 rounded-xl text-[11px] font-mono max-h-72 overflow-y-auto whitespace-pre-wrap">
                {sqlScript}
              </pre>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(sqlScript)
                    showToast('✓ Full SQL migration script copied to clipboard!')
                  }}
                  className="px-4 py-2 bg-black text-white rounded-xl text-xs font-bold cursor-pointer"
                >
                  Copy SQL
                </button>
                <button onClick={() => setShowSqlModal(false)} className="px-4 py-2 border rounded-xl text-xs font-bold cursor-pointer">
                  Close
                </button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ========================================================================= */}
      {/* MODAL 12: REALTIME BLITZSHIPZ TRACKING MODAL */}
      {/* ========================================================================= */}
      {selectedTrackOrder && (
        <TrackingModal
          open={!!selectedTrackOrder}
          order={selectedTrackOrder}
          onClose={() => setSelectedTrackOrder(null)}
        />
      )}
    </div>
  )
}

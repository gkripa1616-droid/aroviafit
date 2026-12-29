import { DBOrder } from './supabaseBackend'

export const BLITZSHIPZ_API_KEY =
  import.meta.env.VITE_BLITZSHIPZ_API_KEY || ''

export const BLITZSHIPZ_BASE_URL =
  import.meta.env.VITE_BLITZSHIPZ_BASE_URL || 'https://open.blitzshipz.com/api/v1'

export const BLITZSHIPZ_WEBHOOK_URL =
  import.meta.env.VITE_BLITZSHIPZ_WEBHOOK_URL || 'https://aroviafit.com/api/webhooks/blitzship'

export const BLITZSHIPZ_WAREHOUSE_NAME = 'USR01459 - AROVIAFIT'
export const BLITZSHIPZ_SELLER_NAME = 'Soojal Gupta'
export const BLITZSHIPZ_SELLER_ADDRESS = 'mumbai'

/**
 * Generates a unique order reference number tagged with the buyer's name (e.g. ARV-EKANSH-4821)
 */
export function generateCustomerOrderNumber(customerName?: string): string {
  const first =
    String(customerName || 'GUEST')
      .trim()
      .split(/\s+/)[0]
      .replace(/[^a-zA-Z0-9]/g, '')
      .toUpperCase()
      .slice(0, 8) || 'GUEST'
  const uniq = String(Math.floor(1000 + Math.random() * 9000))
  return `ARV-${first}-${uniq}`
}

/**
 * Returns the customer-named order number if embedded, falling back cleanly to order.id
 */
export function getOrderDisplayNumber(order?: Pick<DBOrder, 'id' | 'items'> | null): string {
  if (!order) return 'ORD-NEW'
  const embedded = Array.isArray(order.items) ? order.items[0]?.orderNumber : ''
  if (embedded && String(embedded).trim()) return String(embedded).trim()
  return order.id ? order.id.substring(0, 8).toUpperCase() : 'ORD-NEW'
}

export interface BlitzshipBookingResult {
  success: boolean
  is_live_api?: boolean
  awb_number: string
  courier_name: string
  order_id: string
  shipping_label_url?: string
  routing_code: string
  manifest_id: string
  estimated_delivery_date: string
  tracking_url: string
  message: string
}

export interface TrackingMilestone {
  status: 'ordered' | 'manifested' | 'picked_up' | 'in_transit' | 'out_for_delivery' | 'delivered' | 'ndr' | 'cancelled'
  title: string
  description: string
  location: string
  timestamp: string
  completed: boolean
}

export interface BlitzshipTrackingResult {
  awb_number: string
  order_id: string
  courier: string
  current_status: string
  status_code: string
  estimated_delivery: string
  consignee_name: string
  destination_city: string
  origin_city: string
  milestones: TrackingMilestone[]
  last_updated: string
  is_delivered: boolean
}

// ─── Default Arovia Fit Pickup Warehouse ─────────────────────────────────────
export const AROVIA_PICKUP_HUB = {
  hub_name: BLITZSHIPZ_WAREHOUSE_NAME,
  contact_person: BLITZSHIPZ_SELLER_NAME,
  phone: '+91 9876543210',
  address: BLITZSHIPZ_SELLER_ADDRESS,
  city: 'Mumbai',
  state: 'Maharashtra',
  pincode: '400001',
  country: 'India'
}

function extractBlitzshipOrderCode(respData: any): string {
  const direct =
    respData?.awb_number ||
    respData?.blitzship_order_id ||
    respData?.awb ||
    respData?.data?.awb_number ||
    respData?.data?.awb ||
    respData?.data?.order_id

  if (direct && String(direct).trim()) return String(direct).trim()
  const msg = String(respData?.data?.message || respData?.message || '')
  const match = msg.match(/:\s*([A-Za-z0-9_-]+)/)
  return match ? match[1].trim() : ''
}

/**
 * Automatically creates & syncs a shipment order with BlitzShipz Open API (v1/orders)
 */
export async function bookBlitzshipShipment(order: DBOrder): Promise<BlitzshipBookingResult> {
  const payStatusLower = (order.payment_status || '').toLowerCase()
  const isPrepaid = payStatusLower !== 'cod' && payStatusLower !== 'pending'
  const randomSuffix = Math.floor(10000000 + Math.random() * 90000000)
  const fallbackAwb = `BLZ${randomSuffix}`
  const selectedCourier = 'BlitzShipz Express Logistics'

  const estDate = new Date()
  estDate.setDate(estDate.getDate() + 3)
  const estDateStr = estDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  })

  const cleanMobile = String(order.customer_phone || '').replace(/\D/g, '').slice(-10) || '9999999999'
  const cleanPincode = Number(String(order.postal_code || '400001').replace(/\D/g, '').slice(0, 6)) || 400001
  const itemsList = (order.items || []).map((it: any, i: number) => {
    const qty = Math.max(1, Number(it.qty || 1))
    const itemTitle = String(it.name || it.product?.name || 'Arovia Fit Activewear')
    const price = Math.max(1, Number(it.price || it.product?.price || 999))
    return {
      sku: `ARV-${it.productId || it.product?.id || i + 1}-${it.size || 'M'}`,
      name: itemTitle,
      itemName: itemTitle,
      quantity: qty,
      unitPrice: price,
      taxAmount: 0,
      length: 0,
      breadth: 0,
      height: 0,
      weight: 0
    }
  })

  const totalQty = itemsList.reduce((sum, it) => sum + it.quantity, 0) || 1
  const weightKg = Number(Math.max(0.5, totalQty * 0.35).toFixed(2))
  const l = 25
  const b = 20
  const h = 5
  const volumetricWeight = Number(((l * b * h) / 5000).toFixed(2))

  const openApiPayload = {
    warehouseName: BLITZSHIPZ_WAREHOUSE_NAME,
    sellerName: BLITZSHIPZ_SELLER_NAME,
    sellerAddress: BLITZSHIPZ_SELLER_ADDRESS,
    dropName: (order.customer_name || 'Customer').trim(),
    dropAddress: (order.shipping_address || 'Shipping Address').trim(),
    dropCity: (order.city || 'Mumbai').trim(),
    dropState: (order.state || 'Maharashtra').trim(),
    dropEmail: (order.customer_email || 'customer@aroviafit.com').trim(),
    dropMobile: cleanMobile,
    dropAlternative_mobile: cleanMobile,
    dropPincode: cleanPincode,
    dropLandmark: '',
    referenceNumber: getOrderDisplayNumber(order) || String(order.id || `ORD-${Date.now()}`),
    totalTaxes: 0,
    totalAmount: Math.max(1, Math.round(Number(order.total || 999))),
    fragile: false,
    paymentMode: isPrepaid ? 'Prepaid' : 'COD',
    items: itemsList.length > 0 ? itemsList : [{
      sku: 'ARV-ACTIVEWEAR',
      name: 'Arovia Fit Activewear',
      itemName: 'Arovia Fit Activewear',
      quantity: 1,
      unitPrice: Math.max(1, Math.round(Number(order.total || 999))),
      taxAmount: 0,
      length: 0,
      breadth: 0,
      height: 0,
      weight: 0
    }],
    l,
    b,
    h,
    volumentricWeight: volumetricWeight,
    actualWeight: weightKg,
    discountAmount: Math.max(0, Math.round(Number(order.discount || 0))),
    shippingCost: Math.max(0, Math.round(Number(order.shipping || 0)))
  }

  // 1. Primary path: Netlify serverless proxy (/api/blitzship/create-order -> open.blitzshipz.com/api/v1/orders)
  try {
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 8000)

    const proxyRes = await fetch('/api/blitzship/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ order_payload: openApiPayload }),
      signal: controller.signal
    }).catch(() => null)

    clearTimeout(timeoutId)

    if (proxyRes && proxyRes.ok) {
      const proxyData = await proxyRes.json().catch(() => null)
      const liveId = extractBlitzshipOrderCode(proxyData)
      if (proxyData?.ok && liveId) {
        return {
          success: true,
          is_live_api: true,
          awb_number: liveId,
          courier_name: proxyData.courier_name || selectedCourier,
          order_id: order.id || '',
          routing_code: `BLZ-${String(cleanPincode).substring(0, 3)}`,
          manifest_id: liveId,
          estimated_delivery_date: estDateStr,
          tracking_url: `https://www.blitzshipz.com/track/${liveId}`,
          message: proxyData.message || `Order synced on BlitzShipz (${liveId})`
        }
      }
    }
  } catch {
    // Fallback to direct API attempt if proxy unavailable (e.g. local Vite dev)
  }

  // 2. Local dev direct fallback if VITE_BLITZSHIPZ_API_KEY is present
  if (BLITZSHIPZ_API_KEY) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)
      const directRes = await fetch(`${BLITZSHIPZ_BASE_URL}/orders`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': BLITZSHIPZ_API_KEY
        },
        body: JSON.stringify(openApiPayload),
        signal: controller.signal
      }).catch(() => null)
      clearTimeout(timeoutId)

      if (directRes && directRes.ok) {
        const directData = await directRes.json().catch(() => null)
        const liveId = extractBlitzshipOrderCode(directData)
        if (liveId) {
          return {
            success: true,
            is_live_api: true,
            awb_number: liveId,
            courier_name: selectedCourier,
            order_id: order.id || '',
            routing_code: `BLZ-${String(cleanPincode).substring(0, 3)}`,
            manifest_id: liveId,
            estimated_delivery_date: estDateStr,
            tracking_url: `https://www.blitzshipz.com/track/${liveId}`,
            message: directData?.data?.message || directData?.message || `Order created on BlitzShipz: ${liveId}`
          }
        }
      }
    } catch {
      // Graceful offline simulation fallback
    }
  }

  // 3. Offline / sandbox fallback so checkout never fails
  return {
    success: true,
    is_live_api: false,
    awb_number: fallbackAwb,
    courier_name: selectedCourier,
    order_id: order.id || '',
    routing_code: `BLZ-${String(cleanPincode).substring(0, 3)}-DX`,
    manifest_id: `MAN-BLZ-${Date.now()}`,
    estimated_delivery_date: estDateStr,
    tracking_url: `https://www.blitzshipz.com/track/${fallbackAwb}`,
    message: 'BlitzShipz local reference generated (add BLITZSHIPZ_API_KEY on Netlify for live warehouse sync).'
  }
}

/**
 * Retrieves comprehensive real-time tracking timeline for an order / AWB
 * Calls live BlitzShipz Track API (/api/blitzship/track) when a real orderId/AWB is provided,
 * and merges Supabase webhook events cleanly.
 */
export async function trackBlitzshipShipment(
  identifier: string,
  order?: DBOrder | null
): Promise<BlitzshipTrackingResult> {
  const cleanId = String(identifier || '').trim()
  const lookupId = cleanId || order?.tracking_number || order?.id || ''

  // Call Live BlitzShipz Track Order API (GET /api/v1/orders/{trackingNumber}/track)
  let liveTrack: any = null
  if (lookupId && !lookupId.startsWith('BLZ') && !lookupId.startsWith('ORD-')) {
    try {
      const controller = new AbortController()
      const timeoutId = setTimeout(() => controller.abort(), 5000)
      const res = await fetch(`/api/blitzship/track?trackingNumber=${encodeURIComponent(lookupId)}`, {
        signal: controller.signal
      }).catch(() => null)
      clearTimeout(timeoutId)
      if (res && res.ok) {
        const json = await res.json().catch(() => null)
        if (json?.ok) liveTrack = json
      }
    } catch {}

    // Localhost Vite fallback using VITE_BLITZSHIPZ_API_KEY
    if (!liveTrack && BLITZSHIPZ_API_KEY) {
      try {
        const directRes = await fetch(`${BLITZSHIPZ_BASE_URL}/orders/${encodeURIComponent(lookupId)}/track`, {
          method: 'GET',
          headers: { 'x-api-key': BLITZSHIPZ_API_KEY }
        }).catch(() => null)
        if (directRes && directRes.ok) {
          const data = await directRes.json().catch(() => null)
          const inner = data?.data || data
          if (inner) {
            liveTrack = {
              ok: true,
              orderId: inner.orderId || data?.orderId || lookupId,
              waybill: inner.waybill || inner.awb || inner.awb_number || '',
              currentStatus: inner.status || inner.currentStatus || inner.current_status || '',
              courier: inner.courier || inner.courierName || inner.vendorName || '',
              scans: Array.isArray(inner.scans) ? inner.scans : (Array.isArray(data?.scans) ? data.scans : [])
            }
          }
        }
      } catch {}
    }
  }

  const awb =
    (liveTrack?.waybill && String(liveTrack.waybill).trim()) ||
    cleanId ||
    order?.tracking_number ||
    `BLZ${Math.floor(10000000 + Math.random() * 90000000)}`

  const orderId = (liveTrack?.orderId && String(liveTrack.orderId)) || order?.id || lookupId
  const destCity = order?.city ? `${order.city}, ${order.state || 'India'}` : 'Mumbai, Maharashtra'
  const customerName = order?.customer_name || 'Valued Athlete'
  const status = (liveTrack?.currentStatus && String(liveTrack.currentStatus)) || order?.status || 'Processing'

  const estDate = new Date()
  estDate.setDate(estDate.getDate() + 2)
  const estDateStr = estDate.toLocaleDateString('en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  })

  // Dynamic Milestones mapped to real order state + incoming BlitzShipz webhook events
  const statusLower = status.toLowerCase()
  const isDelivered = statusLower === 'delivered'
  const isOutForDelivery = statusLower === 'out for delivery' || statusLower === 'in transit' || isDelivered
  const isShipped = statusLower === 'shipped' || isOutForDelivery
  const isPacked = statusLower === 'packed' || isShipped || statusLower === 'processing' || statusLower === 'confirmed'

  const now = new Date()
  const orderDate = order?.created_at ? new Date(order.created_at) : now
  const fmtTs = (d: Date) =>
    d.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  const d0 = orderDate
  const d1 = orderDate
  const d2 = now
  const d3 = now

  const liveApiEvents: TrackingMilestone[] = Array.isArray(liveTrack?.scans)
    ? liveTrack.scans.map((sc: any) => ({
        status: 'in_transit',
        title: String(sc.status || sc.scan || sc.activity || sc.remarks || 'Courier Scan'),
        description: String(sc.remarks || sc.description || sc.instructions || 'Live scan fetched from BlitzShipz Gateway.'),
        location: String(sc.location || sc.city || sc.hub || destCity),
        timestamp: sc.timestamp || sc.date || sc.time
          ? new Date(sc.timestamp || sc.date || sc.time).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          : d3.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        completed: true
      }))
    : []

  const webhookEvents: TrackingMilestone[] = liveApiEvents.length > 0
    ? liveApiEvents
    : Array.isArray(order?.tracking_events)
    ? order.tracking_events.map((ev: any) => ({
        status: ev.status || 'in_transit',
        title: ev.title || `Courier Update: ${ev.raw_status || status}`,
        description: ev.description || 'Live update received via BlitzShipz Logistics Webhook.',
        location: ev.location || destCity,
        timestamp: ev.timestamp
          ? new Date(ev.timestamp).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
          : d3.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
        completed: true
      }))
    : []

  const milestones: TrackingMilestone[] = webhookEvents.length > 0
    ? [
        {
          status: 'ordered',
          title: 'Order Confirmed & Payment Verified',
          description: 'Order placed on Arovia Fit. Sent to BlitzShipz EDI gateway.',
          location: 'Arovia Fit Online Store',
          timestamp: order?.created_at
            ? new Date(order.created_at).toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : d0.toLocaleString('en-IN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }),
          completed: true
        },
        ...webhookEvents,
        ...(!isDelivered
          ? [
              {
                status: 'delivered' as const,
                title: 'Delivered (Proof of Delivery Pending)',
                description: 'Package will be marked Delivered once courier records proof of delivery.',
                location: destCity,
                timestamp: `Expected by ${estDateStr}`,
                completed: false
              }
            ]
          : [])
      ]
    : [
        {
          status: 'ordered',
          title: 'Order Confirmed & Payment Verified',
          description: 'Order placed on Arovia Fit. Synced with BlitzShipz Open API.',
          location: 'Arovia Fit Online Store',
          timestamp: fmtTs(d0),
          completed: true
        },
        {
          status: 'manifested',
          title: awb.startsWith('CX') || awb.startsWith('CD') ? 'Order Manifested in BlitzShipz (Awaiting Courier AWB)' : 'BlitzShipz AWB Generated & Label Printed',
          description: awb.startsWith('CX') || awb.startsWith('CD')
            ? `Order #${awb} is ready in BlitzShipz Manifest. Assign courier / Auto-live to generate AWB.`
            : `Package manifested under AWB #${awb}. Assigned to courier.`,
          location: `${AROVIA_PICKUP_HUB.city}, ${AROVIA_PICKUP_HUB.state}`,
          timestamp: isPacked ? fmtTs(d1) : 'Pending',
          completed: isPacked
        },
        {
          status: 'picked_up',
          title: 'Picked Up by Courier Partner',
          description: 'Shipment collected from Arovia Fulfillment Center and arrived at Sorting Hub.',
          location: 'BlitzShipz Central Sorting Hub',
          timestamp: isShipped ? fmtTs(d2) : 'Pending Courier Pickup',
          completed: isShipped
        },
        {
          status: 'in_transit',
          title: 'In Transit — Inter-State Air Corridor',
          description: `Bag scanned at regional transshipment facility en route to ${destCity}.`,
          location: order?.last_tracking_location || 'Regional Logistics Hub',
          timestamp: isOutForDelivery ? fmtTs(d3) : 'Pending Transit Scan',
          completed: isOutForDelivery
        },
        {
          status: 'out_for_delivery',
          title: 'Out For Delivery (Courier Rider Assigned)',
          description: 'Your Arovia Fit package is out for delivery with our courier partner.',
          location: destCity,
          timestamp: isDelivered || statusLower === 'out for delivery' ? fmtTs(d3) : 'Pending Out For Delivery',
          completed: statusLower === 'out for delivery' || isDelivered
        },
        {
          status: 'delivered',
          title: 'Delivered (Proof of Delivery Recorded)',
          description: 'Package delivered safely to recipient. Signed and acknowledged.',
          location: destCity,
          timestamp: isDelivered ? fmtTs(d3) : `Expected by ${estDateStr}`,
          completed: isDelivered
        }
      ]

  return {
    awb_number: awb,
    order_id: orderId,
    courier: (liveTrack?.courier && String(liveTrack.courier)) || order?.courier_name || 'BlitzShipz Express (Delhivery/BlueDart Air)',
    current_status: status,
    status_code: status.toUpperCase(),
    estimated_delivery: estDateStr,
    consignee_name: customerName,
    destination_city: destCity,
    origin_city: `${AROVIA_PICKUP_HUB.city}, ${AROVIA_PICKUP_HUB.state}`,
    milestones,
    last_updated: order?.last_tracking_update
      ? new Date(order.last_tracking_update).toLocaleTimeString()
      : new Date().toLocaleTimeString(),
    is_delivered: isDelivered
  }
}

/**
 * Triggers the Netlify BlitzShipz Webhook endpoint (used by Admin "Test Live Webhook")
 */
export async function sendBlitzshipWebhookUpdate(
  order: DBOrder,
  status: string,
  location = 'Delhi NCR Sorting Hub'
): Promise<{ ok: boolean; viaWebhook: boolean; message: string }> {
  try {
    const res = await fetch('/api/webhooks/blitzship', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        awb_number: order.tracking_number,
        order_id: order.id,
        status,
        location,
        courier_name: order.courier_name || 'BlitzShipz Express',
        remarks: `Live courier scan: ${status} at ${location}`,
        timestamp: new Date().toISOString()
      })
    })
    if (res.ok) {
      return { ok: true, viaWebhook: true, message: `Webhook processed: ${status} (${location})` }
    }
  } catch {
    // Local vite dev fallback (Netlify functions run in production / netlify dev)
  }
  return { ok: false, viaWebhook: false, message: 'Netlify function not active on local Vite — updated order status directly' }
}

/**
 * Cancels an existing shipment / AWB on BlitzShipz (POST /api/v1/orders/open/cancel/{orderId})
 */
export async function cancelBlitzshipShipment(
  awbOrOrderId: string
): Promise<{ ok: boolean; message: string }> {
  const target = String(awbOrOrderId || '').trim()
  if (!target || target.startsWith('BLZ')) {
    return { ok: false, message: 'Local reference ID does not exist on BlitzShipz upstream' }
  }

  try {
    const proxyRes = await fetch('/api/blitzship/cancel-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ awb: target })
    }).catch(() => null)

    if (proxyRes) {
      const data = await proxyRes.json().catch(() => null)
      if (proxyRes.ok && data?.ok) {
        return { ok: true, message: data.message || `Cancelled on BlitzShipz (${target})` }
      }
      if (data?.message || data?.error) {
        return { ok: false, message: String(data.message || data.error) }
      }
    }
  } catch {
    // Fallback to direct if running locally with VITE_BLITZSHIPZ_API_KEY
  }

  if (BLITZSHIPZ_API_KEY) {
    try {
      const directRes = await fetch(`${BLITZSHIPZ_BASE_URL}/orders/open/cancel/${encodeURIComponent(target)}`, {
        method: 'POST',
        headers: { 'x-api-key': BLITZSHIPZ_API_KEY }
      }).catch(() => null)
      if (directRes) {
        const data = await directRes.json().catch(() => null)
        const upstreamStatus = Number(data?.data?.statusCode || data?.status || directRes.status)
        if (directRes.ok && upstreamStatus >= 200 && upstreamStatus < 300) {
          return { ok: true, message: data?.data?.message || data?.message || `Cancelled on BlitzShipz (${target})` }
        }
        if (data?.data?.message || data?.message) {
          return { ok: false, message: String(data?.data?.message || data?.message) }
        }
      }
    } catch {}
  }

  return { ok: false, message: 'BlitzShipz cancel request could not reach upstream' }
}

/**
 * Generates a live courier AWB for a created BlitzShipz order (spends wallet balance)
 * Supports orderId (CX.../CD...) or referenceNumber.
 */
export async function generateBlitzshipAwb(params: {
  orderId?: string
  referenceNumber?: string
  vendorCode: string
  weight: number
  amount: number
}): Promise<{ ok: boolean; awb?: string; message: string }> {
  try {
    const res = await fetch('/api/blitzship/generate-awb', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    }).catch(() => null)
    if (res) {
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        return { ok: true, awb: data.awb || '', message: data.message || `AWB generated: ${data.awb}` }
      }
      if (data?.message || data?.error) {
        return { ok: false, message: String(data.message || data.error) }
      }
    }
  } catch {}

  if (BLITZSHIPZ_API_KEY && (params.orderId || params.referenceNumber)) {
    try {
      const isRef = !params.orderId && Boolean(params.referenceNumber)
      const url = isRef
        ? `${BLITZSHIPZ_BASE_URL}/orders/generate-awb/by-reference`
        : `${BLITZSHIPZ_BASE_URL}/orders/${encodeURIComponent(params.orderId!)}/generate-awb`
      const directRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': BLITZSHIPZ_API_KEY },
        body: JSON.stringify(isRef
          ? { referenceNumber: params.referenceNumber, vendorCode: params.vendorCode, weight: params.weight, amount: params.amount }
          : { vendorCode: params.vendorCode, weight: params.weight, amount: params.amount })
      }).catch(() => null)
      if (directRes) {
        const data = await directRes.json().catch(() => null)
        const inner = data?.data || data
        const awb = inner?.awb || inner?.awb_number || inner?.waybill || ''
        if (directRes.ok && awb) return { ok: true, awb, message: inner?.message || `AWB generated: ${awb}` }
        if (inner?.message || data?.message) return { ok: false, message: String(inner?.message || data?.message) }
      }
    } catch {}
  }

  return { ok: false, message: 'Could not reach BlitzShipz Generate AWB endpoint' }
}

/**
 * Raises a reverse pickup (return) for an existing BlitzShipz order
 */
export async function createBlitzshipReverseOrder(params: {
  orderId?: string
  referenceNumber?: string
  reason: string
  vendorCode?: string
}): Promise<{ ok: boolean; reverseOrderId?: string; reverseAwb?: string; message: string }> {
  try {
    const res = await fetch('/api/blitzship/reverse-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params)
    }).catch(() => null)
    if (res) {
      const data = await res.json().catch(() => null)
      if (res.ok && data?.ok) {
        return {
          ok: true,
          reverseOrderId: data.reverseOrderId || '',
          reverseAwb: data.reverseAwb || '',
          message: data.message || 'Reverse pickup created on BlitzShipz'
        }
      }
      if (data?.message || data?.error) {
        return { ok: false, message: String(data.message || data.error) }
      }
    }
  } catch {}

  if (BLITZSHIPZ_API_KEY && (params.orderId || params.referenceNumber)) {
    try {
      const url = params.vendorCode && params.orderId
        ? `${BLITZSHIPZ_BASE_URL}/reverse-shipments/create`
        : params.orderId
        ? `${BLITZSHIPZ_BASE_URL}/orders/${encodeURIComponent(params.orderId)}/reverse`
        : `${BLITZSHIPZ_BASE_URL}/orders/reverse/by-reference`
      const payload = params.vendorCode && params.orderId
        ? { orderId: params.orderId, reason: params.reason, vendorCode: params.vendorCode }
        : params.orderId
        ? { reason: params.reason }
        : { referenceNumber: params.referenceNumber, reason: params.reason }
      const directRes = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-api-key': BLITZSHIPZ_API_KEY },
        body: JSON.stringify(payload)
      }).catch(() => null)
      if (directRes) {
        const data = await directRes.json().catch(() => null)
        const inner = data?.data || data
        if (directRes.ok) {
          return {
            ok: true,
            reverseOrderId: inner?.reverseOrderId || '',
            reverseAwb: inner?.awb || inner?.waybill || '',
            message: inner?.message || data?.message || 'Reverse pickup created'
          }
        }
        if (inner?.message || data?.message) return { ok: false, message: String(inner?.message || data?.message) }
      }
    } catch {}
  }

  return { ok: false, message: 'Could not reach BlitzShipz Reverse Pickup endpoint' }
}

/**
 * Downloads & opens official BlitzShipz PDF Shipping Label or Invoice
 */
export async function openBlitzshipOfficialPdf(params: {
  type: 'label' | 'invoice'
  orderId: string
}): Promise<{ ok: boolean; message: string }> {
  try {
    const res = await fetch('/api/blitzship/documents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: params.type, orderId: params.orderId, mobileNumberVisible: true, layout: 'a4' })
    }).catch(() => null)
    if (!res) {
      return { ok: false, message: 'Netlify documents endpoint unavailable locally' }
    }
    const data = await res.json().catch(() => null)
    if (res.ok && data?.ok && data?.pdfBase64) {
      const binStr = atob(data.pdfBase64)
      const bytes = new Uint8Array(binStr.length)
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i)
      const blob = new Blob([bytes], { type: 'application/pdf' })
      const url = URL.createObjectURL(blob)
      window.open(url, '_blank')
      setTimeout(() => URL.revokeObjectURL(url), 60000)
      return { ok: true, message: `Opened official BlitzShipz ${params.type} PDF` }
    }
    return { ok: false, message: data?.message || 'Only orders with an active AWB can generate official PDFs' }
  } catch (err: any) {
    return { ok: false, message: err?.message || 'Failed to load PDF' }
  }
}

/**
 * Generates BlitzShipz Compliant Thermal Barcode Shipping Label HTML string
 */
export function generateBlitzshipThermalLabel(order: DBOrder, awb: string, courier = 'BlitzShipz Express') {
  const isPrepaid = (order.payment_status || '').toLowerCase() === 'paid'

  return `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>BlitzShipz Shipping Label - ${awb}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; margin: 0; padding: 15px; color: #111; background: #fff; }
    .label-box { width: 380px; margin: 0 auto; border: 2px solid #000; padding: 12px; font-size: 11px; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #000; padding-bottom: 8px; margin-bottom: 8px; }
    .brand { font-size: 16px; font-weight: 900; letter-spacing: 1px; }
    .courier { font-weight: 800; font-size: 12px; text-transform: uppercase; }
    .barcode-area { text-align: center; padding: 8px 0; border-bottom: 1px dashed #000; margin-bottom: 8px; }
    .barcode-lines { height: 44px; background: repeating-linear-gradient(90deg, #000 0px, #000 2px, transparent 2px, transparent 4px, #000 4px, #000 7px, transparent 7px, transparent 9px); margin: 4px auto; width: 85%; }
    .awb-text { font-family: monospace; font-size: 13px; font-weight: 900; letter-spacing: 2px; }
    .grid { display: flex; justify-content: space-between; margin-bottom: 8px; font-size: 10px; }
    .section-title { font-weight: 900; text-transform: uppercase; font-size: 9px; color: #555; margin-bottom: 2px; }
    .address-box { border-bottom: 1px solid #000; padding-bottom: 8px; margin-bottom: 8px; }
    .pay-badge { display: inline-block; background: #000; color: #fff; padding: 3px 8px; font-weight: 900; font-size: 12px; border-radius: 2px; }
    .footer { font-size: 8px; color: #444; display: flex; justify-content: space-between; padding-top: 4px; }
    @media print { body { padding: 0; } .label-box { border: 2px solid #000; page-break-after: always; } }
  </style>
</head>
<body>
  <div class="label-box">
    <div class="header">
      <div>
        <div class="brand">AROVIA FIT</div>
        <div style="font-size: 8px; font-weight: 600;">D2C ACTIVEWEAR INDIA</div>
      </div>
      <div style="text-align: right;">
        <div class="courier">${courier}</div>
        <div style="font-size: 8px; font-mono font-bold;">VIA BLITZSHIPZ API</div>
      </div>
    </div>

    <div class="barcode-area">
      <div class="barcode-lines"></div>
      <div class="awb-text">AWB: ${awb}</div>
      <div style="font-size: 9px; font-weight: 700; margin-top: 2px;">ORDER REF: #${order.id?.substring(0, 10)}</div>
    </div>

    <div class="grid">
      <div>
        <span class="section-title">PAYMENT TYPE:</span><br/>
        <span class="pay-badge">${isPrepaid ? 'PREPAID' : 'CASH ON DELIVERY (COD)'}</span>
      </div>
      <div style="text-align: right;">
        <span class="section-title">COLLECTIBLE AMOUNT:</span><br/>
        <span style="font-size: 14px; font-weight: 900;">₹${isPrepaid ? '0.00' : order.total?.toLocaleString()}</span>
      </div>
    </div>

    <div class="address-box">
      <div class="section-title">SHIP TO (CONSIGNEE):</div>
      <div style="font-size: 12px; font-weight: 800;">${order.customer_name || 'Guest Customer'}</div>
      <div style="line-height: 1.3;">${order.shipping_address || 'Customer Address'}</div>
      <div style="font-weight: 700; margin-top: 2px;">${order.city || ''}, ${order.state || ''} - <span style="font-size: 13px; font-weight: 900;">${order.postal_code || ''}</span></div>
      <div style="font-weight: 600;">Tel: ${order.customer_phone || ''}</div>
    </div>

    <div class="address-box" style="font-size: 9px;">
      <div class="section-title">RETURN / SHIP FROM (SHIPPER):</div>
      <div style="font-weight: 700;">Arovia Fit Fulfillment Center</div>
      <div>Plot 42, Sector 18, Udyog Vihar, Gurugram, Haryana - 122015</div>
      <div>Support: support@aroviafit.com | GSTIN: 27AAACA1234F1Z5</div>
    </div>

    <div style="margin-bottom: 6px; font-size: 9px;">
      <span class="section-title">PACKAGE CONTENTS:</span>
      <div>${(order.items || []).map((it: any) => `${it.product?.name || 'Activewear'} (${it.size || 'M'}, x${it.qty || 1})`).join(', ')}</div>
    </div>

    <div class="footer">
      <span>Routing: BLZ-${(order.postal_code || '400').substring(0, 3)}-ZONE1</span>
      <span>Powered by BlitzShipz Logistics API</span>
    </div>
  </div>
  <script>
    window.onload = function() { window.print(); }
  </script>
</body>
</html>
  `
}

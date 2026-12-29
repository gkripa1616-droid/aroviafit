// Netlify Serverless Function: BlitzShipz Open API Order Sync Proxy
// Endpoint URL: https://aroviafit.com/api/blitzship/create-order -> POST https://open.blitzshipz.com/api/v1/orders

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
}

const DEFAULT_OPEN_API_URL = 'https://open.blitzshipz.com/api/v1/orders'

function extractBlitzshipOrderId(respData) {
  const direct =
    respData?.awb_number ||
    respData?.awb ||
    respData?.tracking_number ||
    respData?.data?.awb_number ||
    respData?.data?.awb ||
    respData?.data?.order_id ||
    respData?.data?.orderId

  if (direct && String(direct).trim()) return String(direct).trim()

  const nestedMsg = String(respData?.data?.message || respData?.message || '')
  const match = nestedMsg.match(/:\s*([A-Za-z0-9_-]+)/)
  return match ? match[1].trim() : ''
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' }
  }

  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        service: 'Arovia Fit BlitzShipz Open API Order Proxy',
        endpoint: '/api/blitzship/create-order',
        upstream: process.env.BLITZSHIPZ_OPEN_URL || DEFAULT_OPEN_API_URL,
        api_key_configured: Boolean(process.env.BLITZSHIPZ_API_KEY || process.env.VITE_BLITZSHIPZ_API_KEY)
      })
    }
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) }
  }

  const apiKey = process.env.BLITZSHIPZ_API_KEY || process.env.VITE_BLITZSHIPZ_API_KEY || ''
  if (!apiKey) {
    return {
      statusCode: 503,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: 'BLITZSHIPZ_API_KEY is not configured in Netlify Environment Variables.'
      })
    }
  }

  let body = {}
  try {
    body = event.body ? JSON.parse(event.body) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ ok: false, error: 'Invalid JSON request body' }) }
  }

  const rawPayload = body.order_payload || body
  const dropMobile = String(rawPayload.dropMobile || '').replace(/\D/g, '').slice(-10) || '9999999999'
  const dropAltMobile = String(rawPayload.dropAlternative_mobile || dropMobile).replace(/\D/g, '').slice(-10) || dropMobile
  const pincodeNum = Number(String(rawPayload.dropPincode || '400001').replace(/\D/g, '').slice(0, 6)) || 400001

  const itemsList = Array.isArray(rawPayload.items) && rawPayload.items.length > 0
    ? rawPayload.items.map((it, idx) => ({
        sku: String(it.sku || `ARV-SKU-${idx + 1}`),
        name: String(it.name || it.itemName || 'Arovia Fit Activewear'),
        itemName: String(it.itemName || it.name || 'Arovia Fit Activewear'),
        quantity: Math.max(1, Number(it.quantity || 1)),
        unitPrice: Math.max(1, Number(it.unitPrice || 999)),
        taxAmount: Math.max(0, Number(it.taxAmount || 0)),
        length: Number(it.length || 0),
        breadth: Number(it.breadth || 0),
        height: Number(it.height || 0),
        weight: Number(it.weight || 0)
      }))
    : [
        {
          sku: 'ARV-DEFAULT',
          name: 'Arovia Fit Activewear',
          itemName: 'Arovia Fit Activewear',
          quantity: 1,
          unitPrice: Math.max(1, Number(rawPayload.totalAmount || 999)),
          taxAmount: 0,
          length: 0,
          breadth: 0,
          height: 0,
          weight: 0
        }
      ]

  const upstreamPayload = {
    warehouseName: String(rawPayload.warehouseName || process.env.BLITZSHIPZ_WAREHOUSE_NAME || 'USR01459 - AROVIAFIT'),
    sellerName: String(rawPayload.sellerName || process.env.BLITZSHIPZ_SELLER_NAME || 'Soojal Gupta'),
    sellerAddress: String(rawPayload.sellerAddress || process.env.BLITZSHIPZ_SELLER_ADDRESS || 'mumbai'),
    dropName: String(rawPayload.dropName || 'Customer').trim(),
    dropAddress: String(rawPayload.dropAddress || 'Shipping Address').trim(),
    dropCity: String(rawPayload.dropCity || 'Mumbai').trim(),
    dropState: String(rawPayload.dropState || 'Maharashtra').trim(),
    dropEmail: String(rawPayload.dropEmail || 'customer@aroviafit.com').trim(),
    dropMobile,
    dropAlternative_mobile: dropAltMobile,
    dropPincode: pincodeNum,
    dropLandmark: String(rawPayload.dropLandmark || '').trim(),
    referenceNumber: String(rawPayload.referenceNumber || `ORD-${Date.now()}`).trim(),
    totalTaxes: Math.max(0, Number(rawPayload.totalTaxes || 0)),
    totalAmount: Math.max(1, Number(rawPayload.totalAmount || 999)),
    fragile: Boolean(rawPayload.fragile),
    paymentMode: String(rawPayload.paymentMode || 'Prepaid').toUpperCase() === 'COD' ? 'COD' : 'Prepaid',
    items: itemsList,
    l: Math.max(1, Number(rawPayload.l || 25)),
    b: Math.max(1, Number(rawPayload.b || 20)),
    h: Math.max(1, Number(rawPayload.h || 5)),
    volumentricWeight: Number(rawPayload.volumentricWeight || 0.5),
    actualWeight: Number(rawPayload.actualWeight || 0.5),
    discountAmount: Math.max(0, Number(rawPayload.discountAmount || 0)),
    shippingCost: Math.max(0, Number(rawPayload.shippingCost || 0))
  }

  const upstreamUrl = process.env.BLITZSHIPZ_OPEN_URL || DEFAULT_OPEN_API_URL

  try {
    const res = await fetch(upstreamUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      body: JSON.stringify(upstreamPayload)
    })

    const text = await res.text()
    let data = {}
    try {
      data = text ? JSON.parse(text) : {}
    } catch {
      data = { raw_text: text }
    }

    const upstreamStatus = Number(data?.data?.statusCode || data?.status || res.status)
    const ok = res.ok && upstreamStatus >= 200 && upstreamStatus < 300
    const blitzshipOrderId = extractBlitzshipOrderId(data)

    return {
      statusCode: ok ? 200 : res.status || 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok,
        status: upstreamStatus,
        blitzship_order_id: blitzshipOrderId,
        awb_number: blitzshipOrderId,
        courier_name: 'BlitzShipz Logistics',
        message: data?.data?.message || data?.message || (ok ? 'Order created on BlitzShipz' : 'BlitzShipz API error'),
        raw: data
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: err?.message || 'Failed to connect to BlitzShipz Open API'
      })
    }
  }
}

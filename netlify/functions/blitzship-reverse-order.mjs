// Netlify Serverless Function: BlitzShipz Reverse Pickup / Return Order Proxy
// Supports:
// - POST /api/v1/orders/{orderId}/reverse
// - POST /api/v1/orders/reverse/by-reference
// - POST /api/v1/reverse-shipments/create (when vendorCode is passed)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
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
        service: 'Arovia Fit BlitzShipz Reverse Pickup Proxy',
        endpoint: '/api/blitzship/reverse-order'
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
      body: JSON.stringify({ ok: false, error: 'BLITZSHIPZ_API_KEY is not configured in Netlify Environment Variables.' })
    }
  }

  let body = {}
  try {
    body = event.body ? JSON.parse(event.body) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ ok: false, error: 'Invalid JSON request body' }) }
  }

  const orderId = String(body.orderId || body.order_id || '').trim()
  const referenceNumber = String(body.referenceNumber || body.reference_number || '').trim()
  const vendorCode = String(body.vendorCode || '').trim().toUpperCase()
  const reason = String(body.reason || 'Customer requested return pickup').trim()

  if (!orderId && !referenceNumber) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'Provide either orderId (CX...) or referenceNumber.' })
    }
  }

  let targetUrl = ''
  let upstreamPayload = {}

  if (vendorCode && orderId) {
    targetUrl = 'https://open.blitzshipz.com/api/v1/reverse-shipments/create'
    upstreamPayload = { orderId, reason, vendorCode }
  } else if (orderId) {
    targetUrl = `https://open.blitzshipz.com/api/v1/orders/${encodeURIComponent(orderId)}/reverse`
    upstreamPayload = { reason }
  } else {
    targetUrl = 'https://open.blitzshipz.com/api/v1/orders/reverse/by-reference'
    upstreamPayload = { referenceNumber, reason }
  }

  try {
    const res = await fetch(targetUrl, {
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

    const inner = data?.data || data
    const upstreamStatus = Number(inner?.statusCode || data?.status || res.status)
    const ok = res.ok && upstreamStatus >= 200 && upstreamStatus < 300
    const reverseOrderId = String(inner?.reverseOrderId || data?.reverseOrderId || inner?.orderId || '').trim()
    const reverseAwb = String(inner?.awb || inner?.waybill || inner?.reverseAwb || '').trim()

    return {
      statusCode: ok ? 200 : (res.ok ? 400 : res.status || 502),
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok,
        status: upstreamStatus,
        reverseOrderId,
        reverseAwb,
        message: inner?.message || data?.message || (ok ? 'Reverse pickup created on BlitzShipz' : 'Reverse order failed'),
        raw: data
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Failed to connect to BlitzShipz Reverse API' })
    }
  }
}

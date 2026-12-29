// Netlify Serverless Function: BlitzShipz Cancel Order Proxy
// Endpoint URL: https://aroviafit.com/api/blitzship/cancel-order -> POST https://open.blitzshipz.com/api/v1/orders/open/cancel/{orderId}

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
}

const DEFAULT_CANCEL_BASE = 'https://open.blitzshipz.com/api/v1/orders/open/cancel'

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
        service: 'Arovia Fit BlitzShipz Cancel Order Proxy',
        endpoint: '/api/blitzship/cancel-order',
        upstream: `${DEFAULT_CANCEL_BASE}/{orderId}`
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

  const awbOrOrderId = String(body.awb || body.awb_number || body.orderId || body.order_id || '').trim()
  if (!awbOrOrderId) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'Missing awb / orderId parameter to cancel' })
    }
  }

  try {
    const res = await fetch(`${DEFAULT_CANCEL_BASE}/${encodeURIComponent(awbOrOrderId)}`, {
      method: 'POST',
      headers: {
        'x-api-key': apiKey
      }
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
    return {
      statusCode: ok ? 200 : (res.ok ? 400 : res.status || 502),
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok,
        status: upstreamStatus,
        awb: awbOrOrderId,
        message: data?.data?.message || data?.message || (ok ? 'Shipment cancelled on BlitzShipz' : 'Cancel failed on BlitzShipz'),
        raw: data
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Failed to connect to BlitzShipz cancel API' })
    }
  }
}

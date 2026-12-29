// Netlify Serverless Function: BlitzShipz Generate AWB Proxy
// Supports orderId (POST /api/v1/orders/{orderId}/generate-awb) or referenceNumber (POST /api/v1/orders/generate-awb/by-reference)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
}

const DEFAULT_BASE = 'https://open.blitzshipz.com/api/v1/orders'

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
        service: 'Arovia Fit BlitzShipz Generate AWB Proxy',
        endpoint: '/api/blitzship/generate-awb',
        upstream_patterns: [
          `${DEFAULT_BASE}/{orderId}/generate-awb`,
          `${DEFAULT_BASE}/generate-awb/by-reference`
        ]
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
  const vendorCode = String(body.vendorCode || 'DL').trim().toUpperCase()
  const weight = Number(body.weight || 0.5)
  const amount = Number(body.amount || 60.0)

  if (!orderId && !referenceNumber) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'Provide either orderId (CX...) or referenceNumber.' })
    }
  }

  const isByReference = !orderId && Boolean(referenceNumber)
  const targetUrl = isByReference
    ? `${DEFAULT_BASE}/generate-awb/by-reference`
    : `${DEFAULT_BASE}/${encodeURIComponent(orderId)}/generate-awb`

  const upstreamPayload = isByReference
    ? { referenceNumber, vendorCode, weight, amount }
    : { vendorCode, weight, amount }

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
    const awb = String(
      inner?.awb || inner?.awb_number || inner?.waybill || data?.awb || data?.waybill || ''
    ).trim()

    return {
      statusCode: ok ? 200 : (res.ok ? 400 : res.status || 502),
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok,
        status: upstreamStatus,
        awb,
        orderId: inner?.orderId || orderId || '',
        vendorCode,
        message: inner?.message || data?.message || (ok ? `AWB generated: ${awb}` : 'Generate AWB failed'),
        raw: data
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Failed to connect to BlitzShipz Generate AWB API' })
    }
  }
}

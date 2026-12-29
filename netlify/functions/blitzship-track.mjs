// Netlify Serverless Function: BlitzShipz Live Track Order Proxy
// Endpoint URL: https://aroviafit.com/api/blitzship/track?trackingNumber=... -> GET https://open.blitzshipz.com/api/v1/orders/{trackingNumber}/track

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Content-Type': 'application/json'
}

const DEFAULT_OPEN_ORDERS_BASE = 'https://open.blitzshipz.com/api/v1/orders'

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' }
  }

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ ok: false, error: 'Method Not Allowed' }) }
  }

  const trackingNumber = String(
    event.queryStringParameters?.trackingNumber ||
    event.queryStringParameters?.awb ||
    event.queryStringParameters?.orderId ||
    ''
  ).trim()

  if (!trackingNumber) {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        service: 'Arovia Fit BlitzShipz Live Track Order Proxy',
        endpoint: '/api/blitzship/track?trackingNumber={awbOrOrderId}'
      })
    }
  }

  const apiKey = process.env.BLITZSHIPZ_API_KEY || process.env.VITE_BLITZSHIPZ_API_KEY || ''
  if (!apiKey) {
    return {
      statusCode: 503,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'BLITZSHIPZ_API_KEY is not configured in Netlify Environment Variables.' })
    }
  }

  const upstreamBase = (process.env.BLITZSHIPZ_OPEN_URL || DEFAULT_OPEN_ORDERS_BASE).replace(/\/$/, '')
  const targetUrl = `${upstreamBase}/${encodeURIComponent(trackingNumber)}/track`

  try {
    const res = await fetch(targetUrl, {
      method: 'GET',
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

    const inner = data?.data || data
    const upstreamStatus = Number(inner?.statusCode || data?.status || res.status)
    const ok = res.ok && upstreamStatus >= 200 && upstreamStatus < 300

    return {
      statusCode: ok ? 200 : (res.ok ? 404 : res.status || 502),
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok,
        status: upstreamStatus,
        trackingNumber,
        orderId: inner?.orderId || data?.orderId || trackingNumber,
        waybill: inner?.waybill || inner?.awb || inner?.awb_number || data?.waybill || '',
        currentStatus: inner?.status || inner?.currentStatus || inner?.current_status || data?.status || '',
        courier: inner?.courier || inner?.courierName || inner?.courier_name || inner?.vendorName || '',
        scans: Array.isArray(inner?.scans) ? inner.scans : (Array.isArray(data?.scans) ? data.scans : []),
        message: data?.message || inner?.message || '',
        raw: data
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Failed to connect to BlitzShipz track API' })
    }
  }
}

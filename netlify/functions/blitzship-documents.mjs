// Netlify Serverless Function: BlitzShipz Shipping Labels & Invoices PDF Proxy
// - type: 'label'   -> POST https://open.blitzshipz.com/api/v1/labels/bulk
// - type: 'invoice' -> POST https://open.blitzshipz.com/api/v1/invoices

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
        service: 'Arovia Fit BlitzShipz Labels & Invoices PDF Proxy',
        endpoint: '/api/blitzship/documents',
        types: ['label', 'invoice']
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

  const docType = body.type === 'invoice' ? 'invoice' : 'label'
  const rawOrderIds = Array.isArray(body.orderIds)
    ? body.orderIds
    : body.orderId
    ? [body.orderId]
    : []
  const orderIds = rawOrderIds.map(id => String(id).trim()).filter(Boolean).slice(0, 50)

  if (orderIds.length === 0) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: 'At least one BlitzShipz orderId (e.g. CX...) is required.' })
    }
  }

  const targetUrl =
    docType === 'invoice'
      ? 'https://open.blitzshipz.com/api/v1/invoices'
      : 'https://open.blitzshipz.com/api/v1/labels/bulk'

  const upstreamPayload =
    docType === 'invoice'
      ? { orderIds, layout: body.layout || 'a4' }
      : { orderIds, mobileNumberVisible: body.mobileNumberVisible !== false }

  try {
    const res = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey
      },
      body: JSON.stringify(upstreamPayload)
    })

    const contentType = (res.headers.get('content-type') || '').toLowerCase()
    const buf = Buffer.from(await res.arrayBuffer())
    const isPdf = res.ok && (contentType.includes('pdf') || buf.subarray(0, 4).toString('utf8') === '%PDF')

    if (isPdf) {
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: true,
          contentType: 'application/pdf',
          filename: `${docType === 'invoice' ? 'invoices' : 'labels'}-${orderIds[0]}.pdf`,
          pdfBase64: buf.toString('base64')
        })
      }
    }

    let errData = {}
    const txt = buf.toString('utf8')
    try {
      errData = txt ? JSON.parse(txt) : {}
    } catch {
      errData = { message: txt || 'Upstream did not return a PDF' }
    }

    return {
      statusCode: res.ok ? 400 : res.status || 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        message: errData?.data?.message || errData?.message || 'Only orders with an AWB can print BlitzShipz PDFs.',
        raw: errData
      })
    }
  } catch (err) {
    return {
      statusCode: 502,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Failed to fetch BlitzShipz document PDF' })
    }
  }
}

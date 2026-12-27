import crypto from 'node:crypto'

// Netlify Function: Verify Razorpay Payment Signature (HMAC-SHA256)

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Content-Type': 'application/json'
}

export const handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' }
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) }
  }

  const keyId = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || 'rzp_live_UH5XeP8kucIbt2'
  const keySecret = process.env.RAZORPAY_KEY_SECRET || ''

  let body = {}
  try {
    body = event.body ? JSON.parse(event.body) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid JSON body' }) }
  }

  const { razorpay_payment_id, razorpay_order_id, razorpay_signature } = body
  if (!razorpay_payment_id) {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Missing razorpay_payment_id' }) }
  }

  if (!keySecret) {
    return {
      statusCode: 503,
      headers: CORS_HEADERS,
      body: JSON.stringify({ verified: false, error: 'RAZORPAY_KEY_SECRET not set in Netlify Env Vars' })
    }
  }

  // 1. Verify HMAC-SHA256 signature if order_id & signature were produced
  if (razorpay_order_id && razorpay_signature) {
    const expected = crypto
      .createHmac('sha256', keySecret)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex')

    const expBuf = Buffer.from(expected, 'utf8')
    const sigBuf = Buffer.from(String(razorpay_signature), 'utf8')
    if (expBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expBuf, sigBuf)) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({ verified: false, error: 'Invalid Razorpay signature' })
      }
    }
  }

  // 2. Fetch payment details from Razorpay REST API to get real payment method (upi/card/netbanking)
  let method = 'razorpay'
  let status = 'captured'
  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
    const r = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${auth}` }
    })
    if (r.ok) {
      const p = await r.json()
      method = p.method || 'razorpay'
      status = p.status || 'captured'
    }
  } catch {
    // Non-blocking fallback
  }

  return {
    statusCode: 200,
    headers: CORS_HEADERS,
    body: JSON.stringify({
      verified: true,
      payment_id: razorpay_payment_id,
      order_id: razorpay_order_id || '',
      method,
      status
    })
  }
}

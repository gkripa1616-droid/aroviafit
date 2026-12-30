// Netlify Function: Create Razorpay Order securely using RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET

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

  const keyId = process.env.RAZORPAY_KEY_ID || process.env.VITE_RAZORPAY_KEY_ID || ''
  const keySecret = process.env.RAZORPAY_KEY_SECRET || ''

  if (!keyId || !keySecret) {
    return {
      statusCode: 503,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        error: 'RAZORPAY_KEY_ID or RAZORPAY_KEY_SECRET is not configured in Netlify Environment Variables',
        key_id: keyId
      })
    }
  }

  let body = {}
  try {
    body = event.body ? JSON.parse(event.body) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid JSON body' }) }
  }

  const amountInr = Number(body.amount_inr || body.amount || 0)
  if (!amountInr || amountInr < 1) {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Amount must be at least ₹1' }) }
  }

  const amountPaise = Math.round(amountInr * 100)
  const receipt = String(body.receipt || `arv_${Date.now()}`).slice(0, 40)

  try {
    const auth = Buffer.from(`${keyId}:${keySecret}`).toString('base64')
    const r = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        amount: amountPaise,
        currency: 'INR',
        receipt,
        notes: {
          customer_name: body.customer_name || '',
          customer_email: body.customer_email || '',
          customer_phone: body.customer_phone || ''
        }
      })
    })
    const data = await r.json()
    if (!r.ok) {
      return {
        statusCode: r.status,
        headers: CORS_HEADERS,
        body: JSON.stringify({ error: data?.error?.description || 'Razorpay order creation failed', raw: data })
      }
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        order_id: data.id,
        amount: data.amount,
        currency: data.currency,
        key_id: keyId
      })
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: err?.message || 'Razorpay create-order exception' })
    }
  }
}

import crypto from 'node:crypto'

// Netlify Function: Razorpay Realtime Webhook Receiver
// Endpoint URL: https://aroviafit.com/api/webhooks/razorpay

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://tggtfsewzvvztqlkhjwz.supabase.co'

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_Rvv1CX6-9ZIz-vHJD79XsQ_3yVXtAl7'

const WEBHOOK_SECRET = process.env.RAZORPAY_WEBHOOK_SECRET || ''

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, x-razorpay-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
}

async function supabaseFetch(path, options = {}) {
  return fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${SUPABASE_KEY}`,
      'Content-Type': 'application/json',
      ...(options.headers || {})
    }
  })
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
        service: 'Arovia Fit Razorpay Payment Webhook Receiver',
        endpoint: '/api/webhooks/razorpay',
        supported_events: ['payment.captured', 'order.paid', 'payment.failed', 'refund.created']
      })
    }
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) }
  }

  const rawBodyStr = event.body || ''

  if (WEBHOOK_SECRET) {
    const signature = event.headers['x-razorpay-signature'] || ''
    const expected = crypto.createHmac('sha256', WEBHOOK_SECRET).update(rawBodyStr).digest('hex')
    const expBuf = Buffer.from(expected, 'utf8')
    const sigBuf = Buffer.from(String(signature), 'utf8')
    if (expBuf.length !== sigBuf.length || !crypto.timingSafeEqual(expBuf, sigBuf)) {
      return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid x-razorpay-signature' }) }
    }
  }

  let payload = {}
  try {
    payload = rawBodyStr ? JSON.parse(rawBodyStr) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid JSON body' }) }
  }

  const eventName = payload.event || 'payment.captured'
  const paymentEntity = payload?.payload?.payment?.entity || {}
  const refundEntity = payload?.payload?.refund?.entity || {}
  const paymentId = paymentEntity.id || refundEntity.payment_id || ''
  const amountInr = Number(paymentEntity.amount || refundEntity.amount || 0) / 100
  const method = paymentEntity.method || 'upi'

  try {
    await supabaseFetch('/rest/v1/webhook_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        provider: 'razorpay',
        event_type: eventName,
        awb_number: paymentId,
        order_id: paymentEntity.order_id || '',
        mapped_status: eventName,
        payload
      })
    }).catch(() => null)

    if (paymentId) {
      if (eventName === 'payment.captured' || eventName === 'order.paid') {
        await supabaseFetch(`/rest/v1/payments?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'captured', payment_method: method })
        })
        await supabaseFetch(`/rest/v1/orders?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ payment_status: 'Paid' })
        })
      } else if (eventName === 'payment.failed') {
        await supabaseFetch(`/rest/v1/payments?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'failed' })
        })
        await supabaseFetch(`/rest/v1/orders?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ payment_status: 'Failed' })
        })
      } else if (eventName === 'refund.created') {
        await supabaseFetch(`/rest/v1/payments?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ status: 'refunded' })
        })
        await supabaseFetch(`/rest/v1/orders?payment_id=eq.${encodeURIComponent(paymentId)}`, {
          method: 'PATCH',
          body: JSON.stringify({ payment_status: 'Refunded', status: 'Refunded' })
        })
      }
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: true, event: eventName, payment_id: paymentId, amount_inr: amountInr })
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ ok: false, error: err?.message || 'Razorpay webhook error' })
    }
  }
}

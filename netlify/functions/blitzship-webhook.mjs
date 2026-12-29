// Netlify Serverless Function: BlitzShipz Real-Time Logistics Webhook Receiver
// Endpoint URL: https://aroviafit.com/api/webhooks/blitzship

const SUPABASE_URL =
  process.env.SUPABASE_URL ||
  process.env.VITE_SUPABASE_URL ||
  'https://tggtfsewzvvztqlkhjwz.supabase.co'

const SUPABASE_KEY =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.VITE_SUPABASE_ANON_KEY ||
  'sb_publishable_Rvv1CX6-9ZIz-vHJD79XsQ_3yVXtAl7'

const WEBHOOK_SECRET = process.env.BLITZSHIPZ_WEBHOOK_SECRET || ''

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-api-key, x-webhook-secret, x-blitzship-signature',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json'
}

/**
 * Maps courier scan codes/strings into Arovia Fit canonical order statuses
 */
function normalizeBlitzshipStatus(rawStatus = '') {
  const s = String(rawStatus).trim().toLowerCase()
  if (!s) return { status: 'In Transit', milestoneStatus: 'in_transit', title: 'Shipment Status Updated' }

  if (s === 'dl' || s.includes('deliver') && !s.includes('out') && !s.includes('undeliver') && !s.includes('failed')) {
    return { status: 'Delivered', milestoneStatus: 'delivered', title: 'Delivered (Proof of Delivery Recorded)' }
  }
  if (s === 'ofd' || s.includes('out for delivery') || s.includes('out_for_delivery')) {
    return { status: 'Out For Delivery', milestoneStatus: 'out_for_delivery', title: 'Out For Delivery (Rider Assigned)' }
  }
  if (s === 'ndr' || s.includes('undeliver') || s.includes('failed') || s.includes('exception')) {
    return { status: 'NDR / Action Required', milestoneStatus: 'ndr', title: 'Delivery Attempt Failed (NDR)' }
  }
  if (s === 'rto' || s.includes('return') || s.includes('rto')) {
    return { status: 'RTO', milestoneStatus: 'ndr', title: 'Return To Origin Initiated (RTO)' }
  }
  if (s === 'cn' || s.includes('cancel')) {
    return { status: 'Cancelled', milestoneStatus: 'cancelled', title: 'Shipment Cancelled' }
  }
  if (s === 'it' || s.includes('transit') || s.includes('hub') || s.includes('dispatch') || s.includes('bag')) {
    return { status: 'In Transit', milestoneStatus: 'in_transit', title: 'In Transit — Logistics Hub Scan' }
  }
  if (s === 'pk' || s.includes('pick') || s.includes('ship')) {
    return { status: 'Shipped', milestoneStatus: 'picked_up', title: 'Picked Up by Courier Partner' }
  }
  if (s === 'op' || s.includes('manifest') || s.includes('pack') || s.includes('book') || s.includes('label')) {
    return { status: 'Packed', milestoneStatus: 'manifested', title: 'BlitzShipz AWB Manifested & Ready' }
  }
  return { status: 'In Transit', milestoneStatus: 'in_transit', title: `Courier Scan: ${rawStatus}` }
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

  // Health / verification ping for BlitzShipz dashboard webhook setup
  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        service: 'Arovia Fit BlitzShipz Real-Time Tracking Webhook',
        endpoint: '/api/webhooks/blitzship',
        supported_events: [
          'manifested',
          'picked_up',
          'in_transit',
          'out_for_delivery',
          'delivered',
          'ndr',
          'rto',
          'cancelled'
        ]
      })
    }
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Method Not Allowed' }) }
  }

  // Optional webhook secret check if BLITZSHIPZ_WEBHOOK_SECRET is configured
  if (WEBHOOK_SECRET) {
    const providedSecret =
      event.headers['x-webhook-secret'] ||
      event.headers['x-blitzship-signature'] ||
      event.queryStringParameters?.secret ||
      ''
    if (providedSecret !== WEBHOOK_SECRET) {
      return { statusCode: 401, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid webhook secret' }) }
    }
  }

  let rawBody = {}
  try {
    rawBody = event.body ? JSON.parse(event.body) : {}
  } catch {
    return { statusCode: 400, headers: CORS_HEADERS, body: JSON.stringify({ error: 'Invalid JSON payload' }) }
  }

  const data = rawBody.data || rawBody.shipment || rawBody.payload || rawBody
  const awbNumber = String(
    data.awb_number || data.awb || data.tracking_number || data.waybill || ''
  ).trim()
  const orderId = String(
    data.order_id || data.reference_number || data.referenceNumber || data.client_order_id || data.orderNo || ''
  ).trim()
  const rawStatus = String(
    data.current_status || data.status || data.event || data.scan_type || data.status_code || 'In Transit'
  ).trim()
  const location = String(
    data.location || data.current_location || data.city || data.hub || 'Transit Hub'
  ).trim()
  const remarks = String(
    data.remarks || data.status_description || data.scan_detail || data.message || `Live scan update from courier: ${rawStatus}`
  ).trim()
  const courierName = String(
    data.courier_name || data.courier || 'BlitzShipz Express'
  ).trim()
  const eventTimestamp = data.timestamp || data.event_time || data.updated_at || new Date().toISOString()

  if (!awbNumber && !orderId) {
    return {
      statusCode: 400,
      headers: CORS_HEADERS,
      body: JSON.stringify({ error: 'Missing awb_number / tracking_number or order_id in payload' })
    }
  }

  const mapped = normalizeBlitzshipStatus(rawStatus)

  try {
    // 1. Find order in Supabase by tracking_number (AWB) or id (UUID)
    let matchedOrder = null
    if (awbNumber) {
      const rAwb = await supabaseFetch(`/rest/v1/orders?tracking_number=eq.${encodeURIComponent(awbNumber)}&select=*&limit=1`)
      if (rAwb.ok) {
        const list = await rAwb.json()
        if (Array.isArray(list) && list.length > 0) matchedOrder = list[0]
      }
    }
    if (!matchedOrder && orderId) {
      const rOrd = await supabaseFetch(`/rest/v1/orders?id=eq.${encodeURIComponent(orderId)}&select=*&limit=1`)
      if (rOrd.ok) {
        const list = await rOrd.json()
        if (Array.isArray(list) && list.length > 0) matchedOrder = list[0]
      }
    }
    if (!matchedOrder && orderId) {
      const rOrdTrk = await supabaseFetch(`/rest/v1/orders?tracking_number=eq.${encodeURIComponent(orderId)}&select=*&limit=1`)
      if (rOrdTrk.ok) {
        const list = await rOrdTrk.json()
        if (Array.isArray(list) && list.length > 0) matchedOrder = list[0]
      }
    }

    // 2. Audit log in webhook_logs (non-blocking if table isn't migrated yet)
    await supabaseFetch('/rest/v1/webhook_logs', {
      method: 'POST',
      headers: { Prefer: 'return=minimal' },
      body: JSON.stringify({
        provider: 'blitzshipz',
        event_type: mapped.milestoneStatus,
        awb_number: awbNumber,
        order_id: matchedOrder?.id || orderId,
        mapped_status: mapped.status,
        payload: rawBody
      })
    }).catch(() => null)

    if (!matchedOrder) {
      return {
        statusCode: 404,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          success: false,
          error: 'Order not found for provided AWB / Order ID',
          awb_number: awbNumber,
          order_id: orderId
        })
      }
    }

    // 3. Build new tracking milestone & update orders row (triggers Supabase Realtime!)
    const existingEvents = Array.isArray(matchedOrder.tracking_events) ? matchedOrder.tracking_events : []
    const newEvent = {
      status: mapped.milestoneStatus,
      raw_status: rawStatus,
      title: mapped.title,
      description: remarks,
      location,
      courier: courierName,
      timestamp: eventTimestamp,
      completed: true
    }
    const updatedEvents = [...existingEvents, newEvent]

    const patchPayload = {
      status: mapped.status,
      tracking_number: awbNumber || matchedOrder.tracking_number,
      courier_name: courierName,
      last_tracking_location: location,
      last_tracking_update: new Date().toISOString(),
      tracking_events: updatedEvents
    }

    let rPatch = await supabaseFetch(`/rest/v1/orders?id=eq.${encodeURIComponent(matchedOrder.id)}`, {
      method: 'PATCH',
      headers: { Prefer: 'return=representation' },
      body: JSON.stringify(patchPayload)
    })

    // Graceful fallback if optional tracking_events / courier_name columns haven't been added yet
    if (!rPatch.ok) {
      const errText = await rPatch.text()
      if (errText.includes('tracking_events') || errText.includes('courier_name') || errText.includes('PGRST204')) {
        rPatch = await supabaseFetch(`/rest/v1/orders?id=eq.${encodeURIComponent(matchedOrder.id)}`, {
          method: 'PATCH',
          headers: { Prefer: 'return=representation' },
          body: JSON.stringify({
            status: mapped.status,
            tracking_number: awbNumber || matchedOrder.tracking_number
          })
        })
      }
    }

    if (!rPatch.ok) {
      const errDetail = await rPatch.text()
      return {
        statusCode: 500,
        headers: CORS_HEADERS,
        body: JSON.stringify({ success: false, error: errDetail })
      }
    }

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        success: true,
        order_id: matchedOrder.id,
        awb_number: awbNumber || matchedOrder.tracking_number,
        mapped_status: mapped.status,
        location,
        total_events: updatedEvents.length
      })
    }
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({ success: false, error: err?.message || 'Webhook processing error' })
    }
  }
}

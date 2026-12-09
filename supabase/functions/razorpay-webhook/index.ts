import { getAdminClient, jsonResponse } from '../_shared/http.ts'

function toHex(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function safeEqual(left: string, right: string) {
  if (left.length !== right.length) return false
  let difference = 0
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index)
  }
  return difference === 0
}

async function webhookSignature(body: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body))
  return toHex(new Uint8Array(signature))
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)
  const secret = Deno.env.get('RAZORPAY_WEBHOOK_SECRET')
  if (!secret) return jsonResponse({ error: 'Webhook secret is not configured' }, 503)

  try {
    const rawBody = await request.text()
    const receivedSignature = request.headers.get('x-razorpay-signature')?.toLowerCase() ?? ''
    const expectedSignature = await webhookSignature(rawBody, secret)
    if (!safeEqual(expectedSignature, receivedSignature)) {
      return jsonResponse({ error: 'Invalid webhook signature' }, 401)
    }

    const event = JSON.parse(rawBody)
    const payment = event?.payload?.payment?.entity
    if (!payment?.id || !payment?.order_id) {
      return jsonResponse({ received: true, ignored: true })
    }

    const admin = getAdminClient()
    const { data: purchase, error: purchaseError } = await admin
      .from('payments')
      .select('id,status,amount_minor,currency,provider_payment_id')
      .eq('provider_order_id', payment.order_id)
      .maybeSingle()
    if (purchaseError) throw purchaseError
    if (!purchase) return jsonResponse({ received: true, unmatched: true })

    if (event.event === 'payment.captured') {
      if (payment.amount !== purchase.amount_minor || payment.currency !== purchase.currency) {
        return jsonResponse({ error: 'Captured payment amount does not match the order' }, 409)
      }
      if (purchase.status === 'verified') {
        if (purchase.provider_payment_id === payment.id) {
          return jsonResponse({ received: true, already_verified: true })
        }
        return jsonResponse({ error: 'Order is already verified with a different payment' }, 409)
      }
      if (purchase.status !== 'pending') {
        return jsonResponse({ error: 'Payment order is not pending' }, 409)
      }

      const { error: updateError } = await admin
        .from('payments')
        .update({
          provider_payment_id: payment.id,
          status: 'verified',
          verified_at: new Date().toISOString(),
        })
        .eq('id', purchase.id)
        .eq('status', 'pending')
      if (updateError) throw updateError
    } else if (event.event === 'payment.failed' && purchase.status === 'pending') {
      const { error: updateError } = await admin
        .from('payments')
        .update({ status: 'failed' })
        .eq('id', purchase.id)
        .eq('status', 'pending')
      if (updateError) throw updateError
    }

    return jsonResponse({ received: true })
  } catch (error) {
    console.error('razorpay-webhook failed:', error)
    return jsonResponse({ error: error instanceof Error ? error.message : 'Webhook processing failed' }, 500)
  }
})

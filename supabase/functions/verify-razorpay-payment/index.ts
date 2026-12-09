import { getAdminClient, getUser, handleOptions, jsonResponse, originAllowed } from '../_shared/http.ts'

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

async function signatureFor(orderId: string, paymentId: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    new TextEncoder().encode(`${orderId}|${paymentId}`),
  )
  return toHex(new Uint8Array(signature))
}

Deno.serve(async (request) => {
  const options = handleOptions(request)
  if (options) return options
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  if (!originAllowed(request)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403)
  }

  try {
    const user = await getUser(request)
    const {
      payment_id: paymentId,
      order_id: orderId,
      signature,
    } = await request.json()
    if ([paymentId, orderId, signature].some((value) => typeof value !== 'string' || value.length === 0)) {
      return jsonResponse({ error: 'Payment verification fields are required' }, 400)
    }

    const keyId = Deno.env.get('RAZORPAY_KEY_ID')
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
    if (!keyId || !keySecret) {
      return jsonResponse({ error: 'Razorpay credentials are not configured on the server' }, 503)
    }

    const admin = getAdminClient()
    const { data: purchase, error: purchaseError } = await admin
      .from('payments')
      .select('id,user_id,paper_id,provider_order_id,provider_payment_id,amount_minor,currency,status')
      .eq('provider_order_id', orderId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (purchaseError) throw purchaseError
    if (!purchase) return jsonResponse({ error: 'Payment order not found' }, 404)
    if (purchase.status === 'verified') {
      if (purchase.provider_payment_id === paymentId) {
        return jsonResponse({ verified: true, payment_id: purchase.id })
      }
      return jsonResponse({ error: 'This purchase is already verified with a different payment' }, 409)
    }
    if (purchase.status !== 'pending') return jsonResponse({ error: 'Payment order is not pending' }, 409)

    const expectedSignature = await signatureFor(orderId, paymentId, keySecret)
    if (!safeEqual(expectedSignature, signature.toLowerCase())) {
      return jsonResponse({ error: 'Payment signature is invalid' }, 400)
    }

    const providerResponse = await fetch(
      `https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`,
      {
        headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}` },
      },
    )
    const providerPayment = await providerResponse.json()
    if (!providerResponse.ok) {
      return jsonResponse({ error: 'Razorpay could not verify this payment' }, 502)
    }
    if (providerPayment.order_id !== orderId
      || providerPayment.status !== 'captured'
      || providerPayment.amount !== purchase.amount_minor
      || providerPayment.currency !== purchase.currency) {
      return jsonResponse({ error: 'Payment is not captured for the expected amount and order' }, 409)
    }

    const { data: verified, error: updateError } = await admin
      .from('payments')
      .update({
        provider_payment_id: paymentId,
        status: 'verified',
        verified_at: new Date().toISOString(),
      })
      .eq('id', purchase.id)
      .eq('status', 'pending')
      .select('id')
      .maybeSingle()
    if (updateError) throw updateError
    if (!verified) {
      const { data: current, error: currentError } = await admin.from('payments')
        .select('id,status,provider_payment_id')
        .eq('id', purchase.id)
        .maybeSingle()
      if (currentError) throw currentError
      if (current?.status === 'verified' && current.provider_payment_id === paymentId) {
        return jsonResponse({ verified: true, payment_id: current.id })
      }
      return jsonResponse({ error: 'Payment state changed; refresh purchase history' }, 409)
    }

    return jsonResponse({ verified: true, payment_id: verified.id })
  } catch (error) {
    console.error('verify-razorpay-payment failed:', error)
    return jsonResponse({ error: error instanceof Error ? error.message : 'Unable to verify payment' }, 500)
  }
})

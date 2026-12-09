import { getAdminClient, getUser, handleOptions, jsonResponse, originAllowed } from '../_shared/http.ts'

Deno.serve(async (request) => {
  const options = handleOptions(request)
  if (options) return options
  if (request.method !== 'POST') return jsonResponse({ error: 'Method not allowed' }, 405)

  if (!originAllowed(request)) {
    return jsonResponse({ error: 'Origin not allowed' }, 403)
  }

  let paymentId: string | null = null
  const admin = getAdminClient()

  try {
    const user = await getUser(request)
    const { paper_id: paperId } = await request.json()
    if (typeof paperId !== 'string') return jsonResponse({ error: 'paper_id is required' }, 400)

    const { data: paper, error: paperError } = await admin
      .from('papers')
      .select('id,title,starts_at,ends_at,price_minor,currency,is_published,exams!inner(access_type,is_published)')
      .eq('id', paperId)
      .maybeSingle()
    if (paperError) throw paperError
    const exam = Array.isArray(paper?.exams) ? paper.exams[0] : paper?.exams
    if (!paper || !paper.is_published || !exam?.is_published || exam.access_type !== 'paid') {
      return jsonResponse({ error: 'This paid paper is not available' }, 404)
    }
    if (new Date(paper.starts_at).getTime() > Date.now()
      || (paper.ends_at && new Date(paper.ends_at).getTime() <= Date.now())) {
      return jsonResponse({ error: 'This paper is outside its purchase window' }, 409)
    }
    if (!Number.isInteger(paper.price_minor) || paper.price_minor < 1
      || paper.price_minor >= 10000 || paper.currency !== 'INR') {
      return jsonResponse({ error: 'This paper has no valid price below ₹100 in INR' }, 409)
    }

    const { data: existing, error: existingError } = await admin
      .from('payments')
      .select('id,provider_order_id,status')
      .eq('user_id', user.id)
      .eq('paper_id', paper.id)
      .in('status', ['pending', 'verified'])
      .maybeSingle()
    if (existingError) throw existingError
    if (existing?.status === 'verified') {
      return jsonResponse({ purchased: true, payment_id: existing.id })
    }
    if (existing?.provider_order_id) {
      const keyId = Deno.env.get('RAZORPAY_KEY_ID')
      if (!keyId) return jsonResponse({ error: 'Razorpay key ID is not configured on the server' }, 503)
      return jsonResponse({
        order_id: existing.provider_order_id,
        payment_id: existing.id,
        amount: paper.price_minor,
        currency: paper.currency,
        key_id: Deno.env.get('RAZORPAY_KEY_ID'),
        description: paper.title,
      })
    }
    if (existing) return jsonResponse({ error: 'A payment order is already being prepared. Retry shortly.' }, 409)

    const keyId = Deno.env.get('RAZORPAY_KEY_ID')
    const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
    if (!keyId || !keySecret) {
      return jsonResponse({ error: 'Razorpay test credentials are not configured on the server' }, 503)
    }

    const { data: payment, error: insertError } = await admin
      .from('payments')
      .insert({
        user_id: user.id,
        paper_id: paper.id,
        amount_minor: paper.price_minor,
        currency: paper.currency,
        status: 'pending',
      })
      .select('id')
      .single()
    if (insertError) {
      if (insertError.code === '23505') {
        return jsonResponse({ error: 'A purchase for this paper is already in progress or complete.' }, 409)
      }
      throw insertError
    }
    paymentId = payment.id

    const orderResponse = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: paper.price_minor,
        currency: paper.currency,
        receipt: payment.id,
        notes: { paper_id: paper.id, user_id: user.id },
      }),
    })
    const orderBody = await orderResponse.json()
    if (!orderResponse.ok || typeof orderBody.id !== 'string') {
      const { error: failError } = await admin.from('payments').update({ status: 'failed' }).eq('id', payment.id)
      if (failError) throw failError
      return jsonResponse({ error: 'Razorpay could not create the payment order' }, 502)
    }

    const { error: updateError } = await admin
      .from('payments')
      .update({ provider_order_id: orderBody.id })
      .eq('id', payment.id)
      .eq('status', 'pending')
    if (updateError) throw updateError

    return jsonResponse({
      order_id: orderBody.id,
      payment_id: payment.id,
      amount: paper.price_minor,
      currency: paper.currency,
      key_id: keyId,
      description: paper.title,
    })
  } catch (error) {
    if (paymentId) {
      const { error: failError } = await admin.from('payments').update({ status: 'failed' }).eq('id', paymentId)
      if (failError) console.error('Could not mark incomplete Razorpay order failed:', failError)
    }
    console.error('create-razorpay-order failed:', error)
    return jsonResponse({ error: error instanceof Error ? error.message : 'Unable to create payment order' }, 500)
  }
})

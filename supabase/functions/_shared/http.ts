import { createClient } from 'npm:@supabase/supabase-js@2'

const allowedOrigin = Deno.env.get('APP_ORIGIN') ?? ''

export const corsHeaders = {
  'Access-Control-Allow-Origin': allowedOrigin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
}

export function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  })
}

export function handleOptions(request: Request) {
  if (request.method !== 'OPTIONS') return null
  const origin = request.headers.get('Origin')
  if (!allowedOrigin || origin !== allowedOrigin) {
    return new Response('Origin not allowed', { status: 403 })
  }
  return new Response('ok', { headers: corsHeaders })
}

export function originAllowed(request: Request) {
  return Boolean(allowedOrigin && request.headers.get('Origin') === allowedOrigin)
}

export async function getUser(request: Request) {
  const authorization = request.headers.get('Authorization')
  if (!authorization?.startsWith('Bearer ')) {
    throw new Error('Authentication is required')
  }
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authorization } } },
  )
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) throw new Error('Authentication is required')
  return user
}

export function getAdminClient() {
  return createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    { auth: { autoRefreshToken: false, persistSession: false } },
  )
}

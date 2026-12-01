import Stripe from 'stripe'
import { Hono } from 'hono'
import { get, run, tx } from './db.ts'
import { need } from './auth.ts'
import { body, DEMO, fail, ORIGIN, PROD } from './util.ts'

const E = process.env
export const stripe = E.STRIPE_SECRET_KEY ? new Stripe(E.STRIPE_SECRET_KEY) : null
/** Without Stripe keys, local development can walk through checkout for free. In production this needs DEMO_CODE. */
const demo = !stripe && (!PROD || !!DEMO)
export const prices = { event: E.PRICE_EVENT_LABEL ?? '€15', premium: E.PRICE_PREMIUM_LABEL ?? '€47 a month', demo, live: !!stripe }
export const billing = new Hono()

billing.post('/checkout', async c => {
  const u = need(c), kind = (await body(c)).kind
  if (kind !== 'event' && kind !== 'premium') return fail('Pick a plan.')
  if (kind === 'premium' && u.plan === 'premium') return fail('You’re already premium. Enjoy!')
  if (demo) { run(kind === 'event' ? 'UPDATE users SET credits=credits+1 WHERE id=?' : `UPDATE users SET plan='premium' WHERE id=?`, u.id); return c.json({ demo: true }) }
  const price = kind === 'event' ? E.STRIPE_PRICE_EVENT : E.STRIPE_PRICE_PREMIUM
  if (!stripe || !price) return fail('Payments aren’t open yet. Check back soon.', 503)
  let customer = u.stripe_customer
  if (!customer) {
    customer = (await stripe.customers.create({ email: u.email ?? undefined, phone: u.phone ?? undefined, metadata: { user: u.id } }, { idempotencyKey: 'customer-' + u.id })).id
    run('UPDATE users SET stripe_customer=? WHERE id=?', customer, u.id)
  }
  const s = await stripe.checkout.sessions.create({
    mode: kind === 'event' ? 'payment' : 'subscription', customer, client_reference_id: u.id, line_items: [{ price, quantity: 1 }],
    metadata: { user: u.id, kind }, success_url: `${ORIGIN}/plans?paid=${kind}`, cancel_url: `${ORIGIN}/plans`,
  })
  return c.json({ url: s.url })
})
billing.post('/portal', async c => {
  const u = need(c)
  if (demo && u.plan === 'premium') { run(`UPDATE users SET plan='free' WHERE id=?`, u.id); return c.json({ demo: true }) }
  if (!stripe || !u.stripe_customer) return fail('There’s no subscription to manage.')
  return c.json({ url: (await stripe.billingPortal.sessions.create({ customer: u.stripe_customer, return_url: `${ORIGIN}/profile` })).url })
})
/** Each Stripe event is applied at most once: the id and its effect commit together. */
export function applyStripe(e: Stripe.Event) {
  tx(() => {
    if (!run('INSERT OR IGNORE INTO stripe_events VALUES (?,?)', e.id, Date.now()).changes) return
    if (e.type === 'checkout.session.completed' || e.type === 'checkout.session.async_payment_succeeded') {
      const s = e.data.object as Stripe.Checkout.Session
      if (s.payment_status === 'unpaid') return
      if (s.metadata?.kind === 'event') run('UPDATE users SET credits=credits+1 WHERE id=?', s.metadata.user)
    } else if (e.type === 'customer.subscription.created' || e.type === 'customer.subscription.updated' || e.type === 'customer.subscription.deleted') {
      const s = e.data.object as Stripe.Subscription, on = ['active', 'trialing', 'past_due'].includes(s.status)
      const u = get('SELECT id,stripe_subscription FROM users WHERE stripe_customer=?', String(s.customer))
      // A late notice about an old subscription must not switch off a newer one.
      if (u && (on || !u.stripe_subscription || u.stripe_subscription === s.id)) run('UPDATE users SET plan=?, stripe_subscription=? WHERE id=?', on ? 'premium' : 'free', on ? s.id : null, u.id)
    }
  })
}
billing.post('/webhook', async c => {
  const secret = E.STRIPE_WEBHOOK_SECRET, sig = c.req.header('stripe-signature')
  if (!stripe || !secret || !sig) return c.text('not configured', 400)
  let e: Stripe.Event
  try { e = await stripe.webhooks.constructEventAsync(await c.req.text(), sig, secret) } catch { return c.text('bad signature', 400) }
  applyStripe(e); return c.json({ received: true })
})

// visitor-help: a message from someone who can't log in. They get a reference; the answer goes to
// the email they give. It never says whether that email has an account. Five an hour per network.
// Never logs the email or the message.
import { HttpError, adminClient, clientIp, json, serve } from '../_shared/common.ts'

serve(async (req, body) => {
  const email = typeof body.email === 'string' ? body.email.trim() : ''
  const text = typeof body.body === 'string' ? body.body.trim() : ''
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) throw new HttpError(400, 'bad_email', 'Enter an email we can answer.')
  if (text.length < 5 || text.length > 4000) throw new HttpError(400, 'bad_body', 'Tell us a little more, so we can help.')
  const { data, error } = await adminClient().rpc('svc_visitor_help', { p_category: String(body.category ?? ''), p_email: email, p_body: text, p_ip: clientIp(req) })
  if (error) {
    if (/Choose what/.test(error.message)) throw new HttpError(400, 'bad_category', error.message)
    throw error
  }
  if (data === 'limited') throw new HttpError(429, 'limited', 'Too many messages from this network. Please try again in an hour.')
  return json(200, { ref: data })
})

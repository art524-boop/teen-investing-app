// Makes the sign-in emails (supabase/templates/*.html) from one layout and the app's name.
//   node scripts/email-templates.mjs
// {{ .ConfirmationURL }}, {{ .Token }} and {{ .NewEmail }} are filled in by the sign-in service.
import fs from 'node:fs'
const { name } = JSON.parse(fs.readFileSync(new URL('../app.config.json', import.meta.url), 'utf8'))
const page = ({ title, text, button, code, foot }) => `<!doctype html>
<html lang="en-AU"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title></head>
<body style="margin:0;background:#f3f7f1;font-family:Lexend,Verdana,Arial,sans-serif;color:#13201b"><div style="max-width:520px;margin:0 auto;padding:24px 16px">
<p style="margin:0 0 16px;font-weight:700;color:#1d4a3b">${name}</p>
<div style="background:#fff;border-radius:16px;padding:24px"><h1 style="font-size:20px;line-height:1.3;margin:0 0 12px">${title}</h1>
<p style="font-size:16px;line-height:1.5;margin:0">${text}</p>
${button ? `<p style="margin:20px 0 0"><a href="{{ .ConfirmationURL }}" style="display:inline-block;background:#1d4a3b;color:#fff;text-decoration:none;border-radius:12px;padding:13px 20px;font-weight:600">${button}</a></p>` : ''}${code ? '<p style="margin:20px 0 0;font-size:30px;font-weight:700;letter-spacing:6px">{{ .Token }}</p>' : ''}</div>
<p style="font-size:13px;line-height:1.5;color:#4b5d55;margin:16px 4px 0">${foot} We will never ask for your password, PIN or codes.</p>
</div></body></html>
`
const all = {
  confirmation: { title: 'Confirm your email', text: `Tap the button to finish making your ${name} account. The link works for 1 hour.`, button: 'Confirm my email', foot: 'Didn’t sign up? You can ignore this email.' },
  recovery: { title: 'Set a new password', text: 'Tap the button to choose a new password. You will need the code from your authenticator app too. The link works for 1 hour, once.', button: 'Choose a new password', foot: 'Didn’t ask for this? Your password hasn’t changed, and you can ignore this email.' },
  email_change: { title: 'Confirm your new email', text: 'Someone asked to change the email on this account to {{ .NewEmail }}. To make the change, open the link in both emails: this one and the one sent to the other address.', button: 'Yes, change it', foot: 'Didn’t ask for this? Don’t tap the button. Change your password and tell us from Help.' },
  reauthentication: { title: 'Your code', text: 'Enter this code in the app to carry on.', code: true, foot: 'Didn’t ask for this? Change your password.' },
}
for (const [k, v] of Object.entries(all)) fs.writeFileSync(new URL(`../supabase/templates/${k}.html`, import.meta.url), page(v))
console.log(Object.keys(all).join(', '))

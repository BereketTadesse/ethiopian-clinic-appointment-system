// HTML bodies for transactional emails. User-supplied values are escaped before being inserted.
// `brand` comes from getClinicBrand(): { name, logo, phone }.

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Same values as the design tokens in frontend/src/app/globals.css (email apps don't support CSS variables)
const color = {
  brand: '#0f5e6e', brandDeep: '#0a3540', onDeepMuted: '#a9c8cf', markOnDeep: '#2f535c',
  canvas: '#f4f6f7', surface: '#ffffff', subtle: '#f8fafa', line: '#dde4e7',
  ink: '#14232b', ink2: '#3f515b', muted: '#5f717b',
  warn: '#8a5300', warnSoft: '#fdf3df', warnLine: '#efd7a3'
};
const FONT = "font-family: 'IBM Plex Sans', 'Noto Sans Ethiopic', system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;";

const paragraph = (html) => `<p style="margin: 0 0 16px; ${FONT} font-size: 15px; line-height: 1.6; color: ${color.ink2};">${html}</p>`;

const brandMark = (brand) => (brand.logo
  ? `<img src="${escapeHtml(brand.logo)}" width="38" height="38" alt="" style="display: block; width: 38px; height: 38px; border: 0; border-radius: 6px; background-color: #ffffff; object-fit: contain;">`
  : `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="38" height="38" align="center" valign="middle" bgcolor="${color.markOnDeep}" style="width: 38px; height: 38px; border-radius: 6px; ${FONT} font-size: 28px; font-weight: 700; line-height: 34px; color: #ffffff;">+</td></tr></table>`);

/**
 * Shared layout. `body`, `note` and `after` are HTML: escape any user value before passing it in.
 * The button must stay the first link, because send-email.js prints the first link in development.
 */
const layout = ({ brand, preview, title, body, button, note, after }) => `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="color-scheme" content="light">
  <title>${escapeHtml(title)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: ${color.canvas};">
  <div style="display: none; max-height: 0; overflow: hidden; opacity: 0;">${escapeHtml(preview)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${color.canvas}" style="background-color: ${color.canvas};">
    <tr>
      <td align="center" style="padding: 32px 12px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 560px; border-collapse: separate; background-color: ${color.surface}; border: 1px solid ${color.line}; border-radius: 10px; overflow: hidden;">
          <tr>
            <td bgcolor="${color.brandDeep}" style="padding: 20px 28px; background-color: ${color.brandDeep};">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td valign="middle" style="padding-right: 12px;">${brandMark(brand)}</td>
                  <td valign="middle" style="${FONT}">
                    <div style="font-size: 16px; font-weight: 600; line-height: 1.3; color: #ffffff;">${escapeHtml(brand.name)}</div>
                    <div style="font-size: 13px; line-height: 1.3; color: ${color.onDeepMuted};">Appointments</div>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding: 32px 28px 28px;">
              <h1 style="margin: 0 0 16px; ${FONT} font-size: 24px; font-weight: 600; line-height: 1.25; letter-spacing: -0.4px; color: ${color.ink};">${escapeHtml(title)}</h1>
              ${body}
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin: 24px 0;">
                <tr>
                  <td align="center" bgcolor="${color.brand}" style="border-radius: 6px; background-color: ${color.brand};">
                    <a href="${escapeHtml(button.url)}" target="_blank" style="display: inline-block; padding: 14px 24px; ${FONT} font-size: 15px; font-weight: 500; line-height: 1.2; color: #ffffff; text-decoration: none; border-radius: 6px;">${escapeHtml(button.label)}</a>
                  </td>
                </tr>
              </table>
              ${note ? `<div style="margin: 0 0 16px; padding: 12px 16px; background-color: ${color.warnSoft}; border: 1px solid ${color.warnLine}; border-radius: 6px; ${FONT} font-size: 14px; line-height: 1.5; color: ${color.warn};">${note}</div>` : ''}
              <p style="margin: 0; ${FONT} font-size: 14px; line-height: 1.6; color: ${color.muted};">${after}</p>
              <div style="margin-top: 24px; padding-top: 16px; border-top: 1px solid ${color.line}; ${FONT} font-size: 12px; line-height: 1.6; color: ${color.muted};">
                If the button doesn&#39;t work, copy this link into your browser:<br>
                <a href="${escapeHtml(button.url)}" style="color: ${color.brand}; word-break: break-all;">${escapeHtml(button.url)}</a>
              </div>
            </td>
          </tr>
          <tr>
            <td bgcolor="${color.subtle}" style="padding: 16px 28px; background-color: ${color.subtle}; border-top: 1px solid ${color.line}; ${FONT} font-size: 12px; line-height: 1.6; color: ${color.muted};">
              ${brand.phone ? `Need help? Call ${escapeHtml(brand.phone)}.<br>` : ''}This is an automated message from ${escapeHtml(brand.name)}. Please do not reply.
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

export const verificationEmail = ({ name, verificationUrl, brand }) => layout({
  brand,
  preview: 'Confirm your email address to start booking appointments.',
  title: 'Confirm your email address',
  body: paragraph(`Hello ${escapeHtml(name)},`)
    + paragraph(`Thank you for creating an account with ${escapeHtml(brand.name)}. Confirm your email address, then sign in to book visits for you or your family.`),
  button: { url: verificationUrl, label: 'Confirm email address' },
  after: 'If you did not create this account, you can ignore this email.'
});

export const passwordResetEmail = ({ userName, frontendUrl, brand }) => layout({
  brand,
  preview: 'Choose a new password. This link expires in 60 minutes.',
  title: 'Reset your password',
  body: paragraph(`Hello ${escapeHtml(userName)},`)
    + paragraph(`We received a request to reset the password for your ${escapeHtml(brand.name)} account.`),
  button: { url: frontendUrl, label: 'Choose a new password' },
  note: 'This link expires in 60 minutes.',
  after: 'If you did not ask for this, you can ignore this email. Your current password will keep working.'
});

export const emailChangeEmail = ({ newEmail, frontendUrl, brand }) => layout({
  brand,
  preview: 'Confirm your new email address. This link expires in 30 minutes.',
  title: 'Confirm your new email address',
  body: paragraph(`You asked to change the email address on your ${escapeHtml(brand.name)} account to <strong style="color: ${color.ink}; word-break: break-all;">${escapeHtml(newEmail)}</strong>.`),
  button: { url: frontendUrl, label: 'Confirm new email' },
  note: 'This link expires in 30 minutes.',
  after: 'If you did not ask for this, you can ignore this email and nothing will change.'
});

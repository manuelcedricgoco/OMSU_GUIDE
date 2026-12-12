const escapeHtml = (text) =>
  String(text).replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

const WORDS = {
  en: {
    subject: 'Choose a new OMSU-GUIDE password',
    hello: (name) => (name ? `Hello ${name},` : 'Hello,'),
    reason: 'Someone asked for a new password for your OMSU-GUIDE staff account.',
    action: 'Choose a new password',
    copy: 'If the button does not work, copy this address into your browser:',
    expires: 'This link works once, within one hour.',
    ignore: 'If you did not ask for this, you can ignore this email. Your password stays the same.',
    from: 'OMSU-GUIDE, Occidental Mindoro State University, Mamburao Campus',
  },
  fil: {
    subject: 'Pumili ng bagong password sa OMSU-GUIDE',
    hello: (name) => (name ? `Kumusta ${name},` : 'Kumusta,'),
    reason: 'May humiling ng bagong password para sa staff account mo sa OMSU-GUIDE.',
    action: 'Pumili ng bagong password',
    copy: 'Kung hindi gumagana ang button, kopyahin ang address na ito sa browser mo:',
    expires: 'Isang beses lang magagamit ang link na ito, sa loob ng isang oras.',
    ignore: 'Kung hindi ikaw ang humiling nito, huwag pansinin ang email na ito. Hindi magbabago ang password mo.',
    from: 'OMSU-GUIDE, Occidental Mindoro State University, Mamburao Campus',
  },
};

/** The "forgot password" email, in English or Tagalog. */
export function passwordEmail({ name, link, language }) {
  const words = WORDS[language] ?? WORDS.en;
  const hello = words.hello(name?.trim());
  const address = escapeHtml(link);
  return {
    subject: words.subject,
    text: [hello, words.reason, `${words.action}:\n${link}`, words.expires, words.ignore, words.from].join('\n\n'),
    html: `<!doctype html>
<html lang="${WORDS[language] ? language : 'en'}">
<head><meta charset="utf-8"><title>${words.subject}</title></head>
<body style="margin:0;padding:24px 12px;background:#f7f9fd;color:#24304d;font:16px/1.6 Arial,Helvetica,sans-serif">
<div style="max-width:520px;margin:0 auto;padding:28px;background:#ffffff;border:1px solid #d5dff2;border-radius:10px">
<p style="margin:0 0 16px">${escapeHtml(hello)}</p>
<p style="margin:0 0 24px">${words.reason}</p>
<p style="margin:0 0 24px"><a href="${address}" style="display:inline-block;padding:12px 22px;background:#2f5bd3;color:#ffffff;font-weight:bold;text-decoration:none;border-radius:8px">${words.action}</a></p>
<p style="margin:0 0 16px">${words.expires}</p>
<p style="margin:0 0 24px">${words.ignore}</p>
<p style="margin:0 0 24px;font-size:14px;color:#55607c">${words.copy}<br><a href="${address}" style="color:#2f5bd3;word-break:break-all">${address}</a></p>
<p style="margin:0;padding-top:16px;border-top:1px solid #d5dff2;font-size:14px;color:#55607c">${words.from}</p>
</div>
</body>
</html>`,
  };
}

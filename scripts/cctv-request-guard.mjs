export function isAllowedOfficialRequest(headers, allowedOrigins) {
  const origin = headers.origin || '';
  const referer = headers.referer || '';
  let refererAllowed = false;
  try {
    const page = new URL(referer);
    refererAllowed = allowedOrigins.has(page.origin) && page.pathname === '/official.html';
  } catch (_) {}
  return Boolean(refererAllowed && (!origin || allowedOrigins.has(origin)));
}

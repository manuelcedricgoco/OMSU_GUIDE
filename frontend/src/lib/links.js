/** Where a site search result leads. */
export function searchResultLink(result) {
  const key = encodeURIComponent(result.link_key ?? '');
  switch (result.result_type) {
    case 'program':
      return `/programs/${key}`;
    case 'subject':
      return `/subjects/${result.result_id}`;
    case 'career':
      return `/careers?program=${key}#career-${result.result_id}`;
    case 'department':
      return `/departments/${encodeURIComponent(result.code ?? '')}`;
    case 'office':
      return `/directory#office-${result.result_id}`;
    case 'faq':
      return `/info#faq-${result.result_id}`;
    case 'glossary':
      return `/info#term-${result.result_id}`;
    default:
      return '/';
  }
}

/** Keeps only paths on this site, so a "go back" link taken from the address bar cannot lead elsewhere. */
export function safeReturnPath(value) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.startsWith('/\\')) return '';
  return value.slice(0, 500);
}

const DEFAULT_ADMIN_HOST = 'admin.spineldistribution.com';
const DEFAULT_QUOTE_HOST = 'quote.spineldistribution.com';
const DEFAULT_STOREFRONT_HOST = 'spineldistribution.com';

export function getCurrentHostname(): string {
  if (typeof window === 'undefined') return '';
  return (window.location.hostname || '').trim().toLowerCase();
}

export function isAdminSubdomainHost(hostname?: string): boolean {
  const host = (hostname ?? getCurrentHostname()).toLowerCase();
  if (!host) return false;
  return host === DEFAULT_ADMIN_HOST || host.startsWith('admin.');
}

export function isQuoteSubdomainHost(hostname?: string): boolean {
  const host = (hostname ?? getCurrentHostname()).toLowerCase();
  if (!host) return false;
  return host === DEFAULT_QUOTE_HOST || host.startsWith('quote.');
}

export function isMainProductionStorefrontHost(hostname?: string): boolean {
  const host = (hostname ?? getCurrentHostname()).toLowerCase();
  return host === DEFAULT_STOREFRONT_HOST || host === `www.${DEFAULT_STOREFRONT_HOST}`;
}

export function getAdminSubdomainOrigin(): string {
  if (typeof window === 'undefined') {
    return `https://${DEFAULT_ADMIN_HOST}`;
  }
  const host = getCurrentHostname();
  if (isAdminSubdomainHost(host)) {
    return window.location.origin;
  }
  if (isMainProductionStorefrontHost(host) || host.endsWith(`.${DEFAULT_STOREFRONT_HOST}`)) {
    return `https://${DEFAULT_ADMIN_HOST}`;
  }
  const port = window.location.port ? `:${window.location.port}` : '';
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return `${window.location.protocol}//admin.localhost${port}`;
  }
  return `https://${DEFAULT_ADMIN_HOST}`;
}

export function getQuoteSubdomainOrigin(): string {
  if (typeof window === 'undefined') {
    return `https://${DEFAULT_QUOTE_HOST}`;
  }
  const host = getCurrentHostname();
  if (isQuoteSubdomainHost(host)) {
    return window.location.origin;
  }
  if (isMainProductionStorefrontHost(host) || host.endsWith(`.${DEFAULT_STOREFRONT_HOST}`)) {
    return `https://${DEFAULT_QUOTE_HOST}`;
  }
  const port = window.location.port ? `:${window.location.port}` : '';
  if (host === 'localhost' || host.endsWith('.localhost')) {
    return `${window.location.protocol}//quote.localhost${port}`;
  }
  return `https://${DEFAULT_QUOTE_HOST}`;
}

export function getStorefrontOrigin(): string {
  if (typeof window === 'undefined') {
    return `https://${DEFAULT_STOREFRONT_HOST}`;
  }
  const host = getCurrentHostname();
  if (host === DEFAULT_ADMIN_HOST || host === DEFAULT_QUOTE_HOST || host.endsWith(`.${DEFAULT_STOREFRONT_HOST}`)) {
    return `https://${DEFAULT_STOREFRONT_HOST}`;
  }
  if (host.startsWith('admin.')) {
    const baseHost = host.slice('admin.'.length);
    const port = window.location.port ? `:${window.location.port}` : '';
    return `${window.location.protocol}//${baseHost}${port}`;
  }
  if (host.startsWith('quote.')) {
    const baseHost = host.slice('quote.'.length);
    const port = window.location.port ? `:${window.location.port}` : '';
    return `${window.location.protocol}//${baseHost}${port}`;
  }
  return window.location.origin;
}

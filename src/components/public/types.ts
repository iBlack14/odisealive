export type PublicPageId =
  | 'home'
  | 'capacidades'
  | 'integraciones'
  | 'android'
  | 'planes'
  | 'docs'
  | 'seguridad';

export type DocTopic = 'quickstart' | 'wordpress' | 'embed' | 'api' | 'webhooks' | 'lti' | 'security';

export interface PublicRouteState {
  page: PublicPageId;
  docTopic: DocTopic;
}

const VALID_TOPICS: DocTopic[] = ['quickstart', 'wordpress', 'embed', 'api', 'webhooks', 'lti', 'security'];

export function parsePublicRoute(pathname: string, search: string): PublicRouteState {
  const clean = pathname.replace(/\/+$/, '') || '/';
  const params = new URLSearchParams(search);
  const topicParam = params.get('topic') as DocTopic | null;
  const docTopic: DocTopic = topicParam && VALID_TOPICS.includes(topicParam) ? topicParam : 'quickstart';

  if (clean === '/capacidades') return { page: 'capacidades', docTopic };
  if (clean === '/integraciones') return { page: 'integraciones', docTopic };
  if (clean === '/android') return { page: 'android', docTopic };
  if (clean === '/planes') return { page: 'planes', docTopic };
  if (clean === '/docs') return { page: 'docs', docTopic };
  if (clean === '/seguridad') return { page: 'seguridad', docTopic };
  return { page: 'home', docTopic };
}

export function buildPublicPath(page: PublicPageId, topic?: DocTopic): string {
  if (page === 'home') return '/';
  if (page === 'docs' && topic && topic !== 'quickstart') {
    return `/docs?topic=${encodeURIComponent(topic)}`;
  }
  return `/${page}`;
}

export const WORDPRESS_PLUGIN_URL = '/downloads/odisea-live-wordpress.zip';

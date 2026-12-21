import {getApiOrigin} from '../platform/detect';

const publicReads = new Set(['public_verified_tracks','public_verified_books','public_verified_reciters',
  'public_verified_authors','public_verified_live_streams','home_sections','moderation_rules',
  'remote_app_config','categories','article_categories','articles']);
const publicSearch = new Set(['rpc/search_tracks_paginated','rpc/search_books_paginated']);

// Leave login, refresh, storage and private calls on their separate transport.
// Never forward SDK auth headers, cookies, service credentials or tokens to the catalog.
export const catalogTransport: typeof fetch = async (input,init) => {
  const url = new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  const method = (init?.method || (input instanceof Request?input.method:'GET')).toUpperCase();
  const resource = url.pathname.slice('/rest/v1/'.length);
  if (process.env.EXPO_PUBLIC_DATABASE_PRIMARY!=='aeon' || !url.pathname.startsWith('/rest/v1/') ||
    !((['GET','HEAD'].includes(method) && publicReads.has(resource)) ||
      (method==='POST' && publicSearch.has(resource)))) return fetch(input,init);

  const headers = new Headers(init?.headers || (input instanceof Request?input.headers:undefined));
  const body = method==='POST' ? init?.body ?? (input instanceof Request?await input.text():undefined):undefined;
  return fetch(getApiOrigin()+'/api/catalog/v1/'+resource+url.search,{
    method,body,signal:init?.signal,credentials:'omit',
    headers:{Accept:headers.get('accept')||'application/json',...(method==='POST'?{'Content-Type':'application/json'}:{})}
  });
};

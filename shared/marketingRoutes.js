// Both Pages and the standalone Worker must resolve old public links identically.
export function marketingRedirect(request, url) {
  if (!['GET', 'HEAD'].includes(request.method) || url.searchParams.has('code') || url.searchParams.has('error')) {
    return null;
  }
  const creator = url.hostname.startsWith('creator.');
  const page = url.pathname.replace(/\/+$/, '').replace(/\/index\.html$/, '');
  if (page === '/about-us' || page === '/marketing/about-us' || (creator && page === '/about')) {
    return Response.redirect(`https://taffarus.com/about${url.search}`, 301);
  }
  // /listen on the main domain remains the player shortcut.
  if (page === '/events' || page === '/marketing/events' || page === '/marketing/listen' ||
      (creator && page === '/listen') ||
      (page === '/marketing/web-player' && (!creator || url.pathname !== '/marketing/web-player/'))) {
    return Response.redirect(`https://creator.taffarus.com/marketing/web-player/${url.search}`, 301);
  }
  return null;
}

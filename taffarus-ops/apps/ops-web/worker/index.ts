interface FetcherLike {
  fetch(input: Request | string, init?: RequestInit): Promise<Response>;
}

interface ProxyEnv {
  OPS_API: FetcherLike;
  ASSETS: FetcherLike;
}

export default {
  async fetch(request: Request, env: ProxyEnv): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/v1/ops/")) {
      return env.OPS_API.fetch(request);
    }
    return env.ASSETS.fetch(request);
  },
};

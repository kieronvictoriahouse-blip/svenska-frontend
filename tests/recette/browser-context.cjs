async function isolatedContext(browser, origin, options = {}) {
  const target = new URL(origin);
  if (target.protocol !== 'http:' || target.hostname !== '127.0.0.1' || !target.port ||
      target.origin !== origin) {
    throw new Error('La vitrine de recette doit écouter sur 127.0.0.1 avec un port explicite.');
  }

  const { siteConfig, ...browserOptions } = options;
  const context = await browser.newContext({ ...browserOptions, serviceWorkers: 'block' });

  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    return url.origin === origin ? route.continue() : route.abort('blockedbyclient');
  });
  await context.routeWebSocket('**/*', route => route.close());
  await context.addInitScript(({ origin, siteConfig }) => {
    window.SD_SITE = { ...(window.SD_SITE || {}), ...siteConfig, api: origin, siteUrl: origin };
  }, { origin, siteConfig });

  return context;
}

function chromiumOptions() {
  const channel = process.env.SC_RECETTE_CHROMIUM_CHANNEL;
  return {
    ...(channel ? { channel } : {}),
    args: [
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
      '--dns-prefetch-disable',
      '--disable-background-networking',
    ],
  };
}

module.exports = { chromiumOptions, isolatedContext };

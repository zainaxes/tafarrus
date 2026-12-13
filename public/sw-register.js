(function () {
  var fontSheet = document.getElementById('lawaih-encore-fonts');
  if (fontSheet && fontSheet.media !== 'all') {
    fontSheet.media = 'all';
  }
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  var host = (window.location && window.location.hostname ? window.location.hostname : '').toLowerCase();
  var isCreatorHost = host === 'creator.taffarus.com' || host === 'creators.taffarus.com' || host.indexOf('creator.') === 0;

  window.addEventListener('load', function () {
    if (isCreatorHost) {
      // Never register the listener Service Worker on Creator Studio; purge any stale registration
      navigator.serviceWorker
        .getRegistrations()
        .then(function (registrations) {
          return Promise.all(
            registrations.map(function (reg) {
              return reg.unregister();
            })
          );
        })
        .catch(function (err) {
          console.warn('[sw-register] Failed to unregister stale Creator Studio SW:', err);
        });
      if ('caches' in window) {
        window.caches
          .keys()
          .then(function (keys) {
            return Promise.all(
              keys.map(function (key) {
                return window.caches.delete(key);
              })
            );
          })
          .catch(function (err) {
            console.warn('[sw-register] Failed to clear stale Creator Studio caches:', err);
          });
      }
      return;
    }

    navigator.serviceWorker
      .register('/sw.js')
      .then(function (reg) {
        var activateWaiting = function (worker) {
          try {
            if (worker && typeof worker.postMessage === 'function') {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          } catch (err) {
            console.warn('[sw-register] Failed to activate waiting worker:', err);
          }
        };

        if (reg.waiting) {
          activateWaiting(reg.waiting);
        }

        reg.addEventListener('updatefound', function () {
          var nextWorker = reg.installing;
          if (!nextWorker) return;
          nextWorker.addEventListener('statechange', function () {
            if (nextWorker.state === 'installed' && navigator.serviceWorker.controller) {
              activateWaiting(nextWorker);
            }
          });
        });
      })
      .catch(function (err) {
        console.warn('[sw-register] Service worker registration failed:', err);
      });
  });
})();

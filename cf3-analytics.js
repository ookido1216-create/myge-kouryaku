// Set the GA4 web stream's measurement ID here to start collection.
(() => {
  const measurementId = 'G-2CL5S0M9MY';
  if (!/^G-[A-Z0-9]+$/.test(measurementId)) return;

  const pageLocation = location.origin + location.pathname;
  const referrer = document.referrer ? new URL(document.referrer) : null;
  window.dataLayer = window.dataLayer || [];
  function gtag() {
    window.dataLayer.push(arguments);
  }

  gtag('js', new Date());
  gtag('config', measurementId, {
    page_location: pageLocation,
    page_referrer: referrer ? referrer.origin + referrer.pathname : '',
    allow_google_signals: false,
    allow_ad_personalization_signals: false
  });
  window.CF3Analytics = {
    event(name, parameters) {
      gtag('event', name, {...parameters, page_location: pageLocation, send_to: measurementId});
    }
  };
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://www.googletagmanager.com/gtag/js?id=' + measurementId;
  document.head.append(script);
})();

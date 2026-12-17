/* Shared WF Pundit R2 video playback.
   Uses progressive MP4 delivery with byte-range requests. No paid Stream service
   or third-party HLS library is required. */
(() => {
  "use strict";

  const playbackUrl = id => "/api/fan-voices-featured?id=" + encodeURIComponent(id);
  const playSafely = video => {
    const promise = video.play();
    if (promise && typeof promise.catch === "function") promise.catch(() => {});
  };

  function attach(video, id, options = {}) {
    let destroyed = false;
    let started = false;
    let resolveReady;
    const ready = new Promise(resolve => { resolveReady = resolve; });
    const qualitySelect = options.qualitySelect || null;

    if (qualitySelect) {
      qualitySelect.hidden = true;
      qualitySelect.replaceChildren();
      qualitySelect.onchange = null;
    }

    const controller = {
      get destroyed() { return destroyed; },
      ready,
      start() {
        if (destroyed || started) return;
        started = true;
        video.preload = "auto";
        video.src = playbackUrl(id);
        video.load();
        resolveReady();
      },
      destroy() {
        if (destroyed) return;
        destroyed = true;
        video.pause();
        video.removeAttribute("src");
        video.load();
        if (qualitySelect) {
          qualitySelect.hidden = true;
          qualitySelect.onchange = null;
          qualitySelect.replaceChildren();
        }
        resolveReady();
      }
    };

    if (options.autoplay) {
      const beginPlayback = () => {
        if (!destroyed && !video.paused) return;
        if (!destroyed) playSafely(video);
      };
      video.addEventListener("canplay", beginPlayback, { once: true });
      controller.start();
      if (video.readyState >= 3) beginPlayback();
    } else if (!options.deferLoad) {
      controller.start();
    } else {
      video.preload = "none";
    }

    return controller;
  }

  window.WFAdaptiveVideo = Object.freeze({ attach });
})();

/* Shared WF Pundit adaptive Fan Voices playback.
   Cloudflare Stream delivers multi-rendition HLS; Hls.js selects quality automatically
   from measured bandwidth and can expose manual quality choices where supported. */
(() => {
  "use strict";

  const HLS_MIME = "application/vnd.apple.mpegurl";
  const fallbackFor = id => "/api/fan-voices-featured?id=" + encodeURIComponent(id);
  const playSafely = video => {
    const promise = video.play();
    if (promise && typeof promise.catch === "function") promise.catch(() => {});
  };

  function setQualityOptions(select, levels, instance) {
    if (!select) return;
    const unique = [];
    const seen = new Set();
    (levels || []).forEach((level, index) => {
      const height = Number(level.height) || 0;
      const bitrate = Number(level.bitrate) || 0;
      const label = height ? height + "p" : Math.round(bitrate / 1000) + " kbps";
      const key = label;
      if (!seen.has(key)) {
        seen.add(key);
        unique.push({ index, label, height, bitrate });
      }
    });
    select.replaceChildren();
    const automatic = document.createElement("option");
    automatic.value = "-1";
    automatic.textContent = "Auto quality";
    select.append(automatic);
    unique.sort((a, b) => a.height - b.height || a.bitrate - b.bitrate).forEach(item => {
      const option = document.createElement("option");
      option.value = String(item.index);
      option.textContent = item.label;
      select.append(option);
    });
    select.hidden = unique.length < 2;
    select.value = "-1";
    select.onchange = () => {
      if (instance && !instance.destroyed) {
        const value = Number(select.value);
        instance.currentLevel = Number.isFinite(value) ? value : -1;
      }
    };
  }

  function attach(video, id, options = {}) {
    let hls = null;
    let cancelled = false;
    let destroyed = false;
    let startRequested = !options.deferLoad;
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
      get currentLevel() { return hls ? hls.currentLevel : -1; },
      set currentLevel(value) { if (hls) hls.currentLevel = value; },
      start() {
        startRequested = true;
        if (hls && !destroyed) { try { hls.startLoad(); } catch (_) {} }
      },
      destroy() {
        cancelled = true;
        destroyed = true;
        if (hls) {
          try { hls.destroy(); } catch (_) {}
          hls = null;
        }
        if (qualitySelect) {
          qualitySelect.hidden = true;
          qualitySelect.onchange = null;
          qualitySelect.replaceChildren();
        }
      }
    };

    const useFallback = (url, autoplay) => {
      if (cancelled || destroyed) return;
      if (hls) {
        try { hls.destroy(); } catch (_) {}
        hls = null;
      }
      if (qualitySelect) qualitySelect.hidden = true;
      video.src = url || fallbackFor(id);
      video.load();
      resolveReady();
      if (autoplay) {
        const onReady = () => {
          video.removeEventListener("canplay", onReady);
          if (!cancelled && !destroyed) playSafely(video);
        };
        video.addEventListener("canplay", onReady, { once: true });
        if (video.readyState >= 3) onReady();
      }
    };

    const initialise = async () => {
      let data = null;
      try {
        const response = await fetch("/api/fan-voices-featured?action=playback&id=" + encodeURIComponent(id), {
          credentials: "same-origin",
          cache: "no-store"
        });
        data = await response.json().catch(() => null);
      } catch (_) {}
      if (cancelled || destroyed) { resolveReady(); return; }
      const fallbackUrl = data && data.fallbackUrl ? data.fallbackUrl : fallbackFor(id);
      const hlsUrl = data && data.success && data.ready && data.adaptive ? String(data.hlsUrl || "") : "";
      if (!hlsUrl) {
        useFallback(fallbackUrl, Boolean(options.autoplay));
        return;
      }

      if (video.canPlayType(HLS_MIME)) {
        video.src = hlsUrl;
        video.load();
        resolveReady();
        if (options.autoplay) {
          const onReady = () => {
            video.removeEventListener("canplay", onReady);
            if (!cancelled && !destroyed) playSafely(video);
          };
          video.addEventListener("canplay", onReady, { once: true });
        }
        return;
      }

      if (!window.Hls || !window.Hls.isSupported()) {
        useFallback(fallbackUrl, Boolean(options.autoplay));
        return;
      }

      hls = new window.Hls({
        autoStartLoad: !options.deferLoad,
        startLevel: -1,
        capLevelToPlayerSize: true,
        maxBufferLength: 18,
        maxMaxBufferLength: 40,
        maxBufferSize: 32 * 1000 * 1000,
        abrEwmaDefaultEstimate: 450000,
        abrBandWidthFactor: 0.82,
        abrBandWidthUpFactor: 0.68,
        lowLatencyMode: false,
        enableWorker: true
      });
      hls.attachMedia(video);
      hls.on(window.Hls.Events.MEDIA_ATTACHED, () => {
        if (!cancelled && !destroyed && hls) {
          hls.loadSource(hlsUrl);
          if (startRequested) hls.startLoad();
        }
      });
      hls.on(window.Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled || destroyed || !hls) return;
        setQualityOptions(qualitySelect, hls.levels, controller);
        if (options.autoplay) { startRequested = true; if (hls) hls.startLoad(); playSafely(video); }
        resolveReady();
        if (typeof options.onReady === "function") options.onReady({ adaptive: true, levels: hls.levels });
      });
      hls.on(window.Hls.Events.LEVELS_UPDATED, () => {
        if (!cancelled && !destroyed && hls) setQualityOptions(qualitySelect, hls.levels, controller);
      });
      hls.on(window.Hls.Events.ERROR, (_event, detail) => {
        if (cancelled || destroyed || !detail || !detail.fatal) return;
        console.warn("WF Pundit adaptive video playback failed; using the standard video copy.", detail);
        useFallback(fallbackUrl, Boolean(!video.paused || options.autoplay));
      });
    };

    initialise();
    return controller;
  }

  window.WFAdaptiveVideo = Object.freeze({ attach });
})();

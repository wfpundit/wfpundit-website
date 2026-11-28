(() => {
  "use strict";

  const popup = document.getElementById("newsletterPopup");
  let activeCounter = null;
  let clickCount = 0;

  function readCount(key) {
    try {
      const value = Number(localStorage.getItem(key) || 0);
      return Number.isFinite(value) && value >= 0 ? value : 0;
    } catch (error) {
      return 0;
    }
  }

  function writeCount(key, value) {
    try { localStorage.setItem(key, String(value)); } catch (error) {}
  }

  function configure(status = {}) {
    if (status.subscribed) {
      const subscribedEmail = String(status.email || "").trim().toLowerCase();
      const oldKey = status.loggedIn === true && subscribedEmail
        ? "wf-newsletter-click-count:registered:" + subscribedEmail
        : "wf-newsletter-click-count:guest";
      try { localStorage.removeItem(oldKey); } catch (error) {}
      activeCounter = null;
      clickCount = 0;
      return;
    }

    const loggedIn = status.loggedIn === true;
    const email = String(status.email || "").trim().toLowerCase();

    if (loggedIn && !email) return;

    let alreadyJoined = false;
    if (!loggedIn) {
      try {
        alreadyJoined = localStorage.getItem("wf-public-newsletter-subscribed") === "yes";
      } catch (error) {}
    }

    if (alreadyJoined) {
      activeCounter = null;
      clickCount = 0;
      return;
    }

    const key = loggedIn
      ? "wf-newsletter-click-count:registered:" + email
      : "wf-newsletter-click-count:guest";

    activeCounter = {
      key,
      threshold: loggedIn ? 12 : 9
    };

    clickCount = readCount(key);

    if (
      popup &&
      clickCount >= activeCounter.threshold &&
      typeof window.WFOpenNewsletterPopup === "function"
    ) {
      clickCount = 0;
      writeCount(key, 0);
      window.WFOpenNewsletterPopup();
    }
  }

  function disable() {
    if (activeCounter) {
      try { localStorage.removeItem(activeCounter.key); } catch (error) {}
    }
    activeCounter = null;
    clickCount = 0;
  }

  document.addEventListener("click", event => {
    if (!activeCounter || !event.isTrusted) return;

    const target = event.target instanceof Element
      ? event.target.closest("a, button, [role='button']")
      : null;

    if (!target || target.disabled || target.getAttribute("aria-disabled") === "true") return;
    if (target.closest("#newsletterPopup") || target.id === "newsletterPopupOpen") return;

    clickCount += 1;
    writeCount(activeCounter.key, clickCount);

    if (
      popup &&
      clickCount >= activeCounter.threshold &&
      typeof window.WFOpenNewsletterPopup === "function"
    ) {
      let isNavigatingAway = false;
      if (
        target.tagName === "A" &&
        Boolean(target.href) &&
        target.target !== "_blank" &&
        !target.hasAttribute("download")
      ) {
        try {
          const destination = new URL(target.href, window.location.href);
          isNavigatingAway =
            destination.origin !== window.location.origin ||
            destination.pathname !== window.location.pathname ||
            destination.search !== window.location.search;
        } catch (error) {
          isNavigatingAway = true;
        }
      }

      if (!isNavigatingAway) {
        clickCount = 0;
        writeCount(activeCounter.key, 0);
        window.setTimeout(() => {
          if (popup.hidden) window.WFOpenNewsletterPopup();
        }, 180);
      }
    }
  }, true);

  window.WFNewsletterClickTracker = { configure, disable };

  // On non-homepage pages, identify the reader so clicks are counted
  // against the correct guest or registered-reader threshold.
  if (!popup) {
    fetch("/api/newsletter-status", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store"
    })
      .then(response => response.json())
      .then(result => {
        if (!result || !result.success) return;

        if (result.loggedIn) {
          configure({
            loggedIn: true,
            email: result.email || "",
            subscribed: result.subscribed === true
          });
        } else {
          configure({
            loggedIn: false,
            subscribed: false
          });
        }
      })
      .catch(() => {});
  }
})();
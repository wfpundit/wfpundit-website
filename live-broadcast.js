(() => {
  if (document.getElementById("wfLiveBroadcastDock")) return;

  const style = document.createElement("style");
  style.textContent = `
    #wfLiveBroadcastDock{position:fixed;left:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9996;font-family:inherit}
    #wfLiveBroadcastDock[hidden],#wfLiveBroadcastPanel[hidden]{display:none!important}
    #wfLiveBroadcastTrigger{display:flex;align-items:center;gap:11px;max-width:min(310px,calc(100vw - 32px));min-height:56px;padding:8px 15px 8px 11px;border:1px solid rgba(125,200,255,.5);border-radius:16px;background:linear-gradient(135deg,rgba(13,35,59,.98),rgba(8,20,35,.98));color:#f5f9ff;text-align:left;box-shadow:0 12px 32px rgba(0,0,0,.28),inset 0 1px 0 rgba(255,255,255,.11);backdrop-filter:blur(16px);cursor:pointer;transition:transform .18s,border-color .18s,box-shadow .18s}
    #wfLiveBroadcastTrigger:hover{transform:translateY(-2px);border-color:rgba(126,223,255,.9);box-shadow:0 15px 36px rgba(0,0,0,.32)}
    #wfLiveBroadcastTrigger:focus-visible,#wfLiveBroadcastClose:focus-visible{outline:2px solid #7edfff;outline-offset:3px}
    .wf-live-orb{position:relative;display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border-radius:11px;background:linear-gradient(145deg,#ff5267,#c91f3c);box-shadow:0 0 0 4px rgba(255,67,91,.12)}
    .wf-live-orb:before{content:"";width:9px;height:9px;border-radius:50%;background:#fff;box-shadow:0 0 12px #fff;animation:wfLivePulse 1.5s ease-in-out infinite}
    .wf-live-trigger-copy{display:grid;gap:2px;min-width:0}
    .wf-live-trigger-copy strong{font-size:10px;font-weight:950;letter-spacing:.13em;color:#ff8b9a}
    .wf-live-trigger-copy small{max-width:220px;overflow:hidden;color:#f0f6ff;font-size:12px;font-weight:850;line-height:1.25;text-overflow:ellipsis;white-space:nowrap}
    .wf-live-trigger-arrow{margin-left:auto;color:#8bdfff;font-size:19px;line-height:1}
    #wfLiveBroadcastPanel{position:fixed;left:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:9997;display:flex;flex-direction:column;width:min(390px,calc(100vw - 32px));max-height:min(68vh,620px);overflow:hidden;border:1px solid rgba(116,176,224,.38);border-radius:19px;background:linear-gradient(155deg,#142b44,#0b1727 75%);color:#f4f8ff;box-shadow:0 24px 65px rgba(0,0,0,.42);backdrop-filter:blur(18px)}
    .wf-live-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:17px 17px 13px;border-bottom:1px solid rgba(166,198,228,.16)}
    .wf-live-panel-brand{display:flex;align-items:center;gap:7px;color:#ff8796;font-size:9px;font-weight:950;letter-spacing:.15em}
    .wf-live-panel-brand:before{content:"";width:7px;height:7px;border-radius:50%;background:#ff5267;box-shadow:0 0 10px #ff5267}
    .wf-live-panel-head h2{margin:8px 0 0;color:#fff;font-size:19px;font-weight:950;line-height:1.15;letter-spacing:-.035em}
    #wfLiveBroadcastClose{display:grid;place-items:center;flex:0 0 32px;width:32px;height:32px;border:1px solid rgba(175,203,228,.22);border-radius:10px;background:rgba(255,255,255,.06);color:#eaf4ff;font-size:20px;cursor:pointer}
    .wf-live-panel-intro{margin:0;padding:12px 17px 14px;color:#c4d3e4;font-size:12px;line-height:1.65;border-bottom:1px solid rgba(166,198,228,.12);white-space:pre-wrap}
    .wf-live-panel-feed{display:grid;gap:0;overflow:auto;overscroll-behavior:contain;padding:4px 17px 12px}
    .wf-live-feed-item{position:relative;padding:13px 0 13px 17px;border-bottom:1px solid rgba(166,198,228,.12)}
    .wf-live-feed-item:before{content:"";position:absolute;left:0;top:18px;width:7px;height:7px;border-radius:50%;background:#53c4ef;box-shadow:0 0 9px rgba(83,196,239,.45)}
    .wf-live-feed-item time{display:block;margin-bottom:5px;color:#7edfff;font-size:9px;font-weight:900;letter-spacing:.08em;text-transform:uppercase}
    .wf-live-feed-item p{margin:0;color:#f0f5fb;font-size:12px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
    .wf-live-feed-empty{padding:20px 0;color:#9fb1c7;font-size:11px;line-height:1.6;text-align:center}
    .wf-live-panel-foot{padding:9px 17px 12px;color:#8499b3;font-size:9px;letter-spacing:.04em;border-top:1px solid rgba(166,198,228,.12)}
    @keyframes wfLivePulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.78)}}
    @media(max-width:520px){
      #wfLiveBroadcastDock{left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px))}
      #wfLiveBroadcastTrigger{min-height:51px;padding:7px 12px 7px 9px;border-radius:14px;gap:9px}
      .wf-live-orb{width:31px;height:31px;flex-basis:31px}
      .wf-live-trigger-copy small{max-width:calc(100vw - 112px);font-size:11px}
      #wfLiveBroadcastPanel{left:12px;bottom:calc(74px + env(safe-area-inset-bottom,0px));width:calc(100vw - 24px);max-height:min(70vh,600px);border-radius:17px}
      .wf-live-panel-head{padding:15px 14px 12px}
      .wf-live-panel-intro{padding:11px 14px 13px}
      .wf-live-panel-feed{padding:3px 14px 10px}
      .wf-live-panel-foot{padding:9px 14px 11px}
    }
    @media(prefers-reduced-motion:reduce){.wf-live-orb:before{animation:none}#wfLiveBroadcastTrigger{transition:none}}
  `;
  document.head.appendChild(style);

  const dock = document.createElement("div");
  dock.id = "wfLiveBroadcastDock";
  dock.hidden = true;
  dock.innerHTML = `
    <button id="wfLiveBroadcastTrigger" type="button" aria-expanded="false" aria-controls="wfLiveBroadcastPanel">
      <span class="wf-live-orb" aria-hidden="true"></span>
      <span class="wf-live-trigger-copy"><strong>LIVE NOW · WF PUNDIT</strong><small id="wfLiveBroadcastTriggerTitle">Live coverage</small></span>
      <span class="wf-live-trigger-arrow" aria-hidden="true">↗</span>
    </button>
    <section id="wfLiveBroadcastPanel" role="dialog" aria-modal="false" aria-labelledby="wfLiveBroadcastPanelTitle" hidden>
      <header class="wf-live-panel-head">
        <div><div class="wf-live-panel-brand">LIVE BROADCAST</div><h2 id="wfLiveBroadcastPanelTitle"></h2></div>
        <button id="wfLiveBroadcastClose" type="button" aria-label="Close live broadcast">×</button>
      </header>
      <p class="wf-live-panel-intro" id="wfLiveBroadcastIntro" hidden></p>
      <div class="wf-live-panel-feed" id="wfLiveBroadcastFeed" aria-live="polite"></div>
      <footer class="wf-live-panel-foot">WF PUNDIT · LIVE NEWSROOM UPDATES</footer>
    </section>
  `;
  document.body.appendChild(dock);

  const trigger = dock.querySelector("#wfLiveBroadcastTrigger");
  const panel = dock.querySelector("#wfLiveBroadcastPanel");
  const close = dock.querySelector("#wfLiveBroadcastClose");
  const title = dock.querySelector("#wfLiveBroadcastPanelTitle");
  const intro = dock.querySelector("#wfLiveBroadcastIntro");
  const feed = dock.querySelector("#wfLiveBroadcastFeed");
  const triggerTitle = dock.querySelector("#wfLiveBroadcastTriggerTitle");
  let currentId = null;
  let panelOpen = false;
  let busy = false;

  const formatTime = value => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "JUST NOW";
    return new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",day:"numeric",month:"short"}).format(date);
  };

  function render(data) {
    const broadcast = data.broadcast;
    if (!broadcast) {
      dock.hidden = true;
      panel.hidden = true;
      trigger.setAttribute("aria-expanded","false");
      currentId = null;
      panelOpen = false;
      return;
    }
    dock.hidden = false;
    currentId = broadcast.id;
    triggerTitle.textContent = broadcast.title || "Live coverage";
    title.textContent = broadcast.title || "Live coverage";
    const introText = String(broadcast.intro || "").trim();
    intro.textContent = introText;
    intro.hidden = !introText;

    const updates = Array.isArray(data.updates) ? data.updates : [];
    feed.replaceChildren();
    if (!updates.length) {
      const empty = document.createElement("div");
      empty.className = "wf-live-feed-empty";
      empty.textContent = "The broadcast is live. The first newsroom update will appear here shortly.";
      feed.appendChild(empty);
    } else {
      updates.slice().reverse().forEach(item => {
        const row = document.createElement("article");
        row.className = "wf-live-feed-item";
        const time = document.createElement("time");
        time.dateTime = item.created_at || "";
        time.textContent = formatTime(item.created_at);
        const body = document.createElement("p");
        body.textContent = item.body || "";
        row.append(time,body);
        feed.appendChild(row);
      });
    }
    panel.hidden = !panelOpen;
    trigger.setAttribute("aria-expanded",String(panelOpen));
  }

  async function refresh() {
    if (busy) return;
    busy = true;
    try {
      const response = await fetch("/api/live-broadcast",{method:"GET",credentials:"omit",cache:"no-store",headers:{Accept:"application/json"}});
      const data = await response.json();
      if (response.ok && data.success) render(data);
    } catch (error) {
      // Keep the last successfully loaded broadcast visible during brief network interruptions.
    } finally {
      busy = false;
    }
  }

  trigger.addEventListener("click",() => {
    panelOpen = !panelOpen;
    panel.hidden = !panelOpen;
    trigger.setAttribute("aria-expanded",String(panelOpen));
    if (panelOpen) refresh();
  });
  close.addEventListener("click",() => {
    panelOpen = false;
    panel.hidden = true;
    trigger.setAttribute("aria-expanded","false");
    trigger.focus();
  });
  document.addEventListener("keydown",event => {
    if (event.key === "Escape" && panelOpen) close.click();
  });

  refresh();
  window.setInterval(refresh,15000);
})();

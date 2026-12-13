(() => {
  if (document.getElementById("wfLiveBroadcastDock")) return;

  const style = document.createElement("style");
  style.textContent = `
    #wfLiveBroadcastDock{position:fixed;left:16px;bottom:calc(18px + env(safe-area-inset-bottom,0px));z-index:9996;font-family:inherit}
    #wfLiveBroadcastTopbar{display:flex;align-items:center;justify-content:center;gap:10px;width:100%;padding:9px 14px;background:linear-gradient(90deg,#102a45,#173e61,#102a45);border-bottom:1px solid rgba(126,223,255,.3);color:#f4f8ff;font-family:inherit;font-size:11px;font-weight:800;line-height:1.35;text-align:center;cursor:pointer}
    #wfLiveBroadcastTopbar[hidden]{display:none!important}
    #wfLiveBroadcastTopbar strong{color:#ff8b9a;font-size:9px;letter-spacing:.15em}
    #wfLiveBroadcastTopbar span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    #wfLiveBroadcastTopbar em{color:#8bdfff;font-size:10px;font-style:normal}
    .wf-live-panel-share{display:flex;justify-content:center;padding:11px 16px;border-top:1px solid rgba(166,198,228,.12)}
    #wfLiveBroadcastShare{min-height:36px;padding:0 15px;border:1px solid rgba(126,223,255,.42);border-radius:20px;background:rgba(68,147,201,.14);color:#dff5ff;font-size:9px;font-weight:950;letter-spacing:.1em;cursor:pointer}
    #wfLiveBroadcastShare:active{transform:scale(.98)}
    #wfLiveBroadcastShareStatus{align-self:center;margin-left:8px;color:#9fb6ca;font-size:9px}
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
    #wfLiveBroadcastPanel{position:fixed;left:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:9997;display:flex;flex-direction:column;width:min(430px,calc(100vw - 32px));max-height:min(76vh,720px);overflow:hidden;border:1px solid rgba(116,176,224,.42);border-radius:21px;background:linear-gradient(155deg,#142b44,#091624 78%);color:#f4f8ff;box-shadow:0 26px 75px rgba(0,0,0,.46);backdrop-filter:blur(18px)}
    .wf-live-panel-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:19px 19px 15px;border-bottom:1px solid rgba(166,198,228,.14)}
    .wf-live-panel-brand{display:flex;align-items:center;gap:8px;color:#ff8796;font-size:9px;font-weight:950;letter-spacing:.17em}
    .wf-live-panel-brand:before{content:"";width:7px;height:7px;border-radius:50%;background:#ff5267;box-shadow:0 0 10px #ff5267}
    .wf-live-panel-head h2{margin:9px 0 0;color:#fff;font-size:clamp(20px,4vw,24px);font-weight:950;line-height:1.12;letter-spacing:-.045em}
    #wfLiveBroadcastClose{display:grid;place-items:center;flex:0 0 34px;width:34px;height:34px;border:1px solid rgba(175,203,228,.22);border-radius:11px;background:rgba(255,255,255,.06);color:#eaf4ff;font-size:20px;cursor:pointer}
    .wf-live-panel-photo{display:block;width:100%;max-height:225px;aspect-ratio:16/8.5;object-fit:cover;background:#10243a;border-bottom:1px solid rgba(166,198,228,.14)}
    .wf-live-panel-photo[hidden]{display:none!important}
    .wf-live-panel-intro{margin:0;padding:14px 19px 16px;color:#cbd9e8;font-size:12px;line-height:1.75;border-bottom:1px solid rgba(166,198,228,.12);white-space:pre-wrap}
    .wf-live-panel-feed-heading{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:13px 19px 6px;color:#7edfff;font-size:9px;font-weight:950;letter-spacing:.15em}
    .wf-live-panel-feed-heading span{color:#8ea5bd;font-size:8px;font-weight:800;letter-spacing:.09em}
    .wf-live-panel-feed{display:grid;gap:0;overflow:auto;overscroll-behavior:contain;padding:0 19px 12px}
    .wf-live-feed-item{position:relative;padding:14px 0 14px 18px;border-bottom:1px solid rgba(166,198,228,.12)}
    .wf-live-feed-item:before{content:"";position:absolute;left:0;top:19px;width:7px;height:7px;border-radius:50%;background:#53c4ef;box-shadow:0 0 9px rgba(83,196,239,.45)}
    .wf-live-feed-item time{display:block;margin-bottom:6px;color:#7edfff;font-size:9px;font-weight:900;letter-spacing:.08em;text-transform:uppercase}
    .wf-live-feed-item p{margin:0;color:#f0f5fb;font-size:12px;line-height:1.7;white-space:pre-wrap;overflow-wrap:anywhere}
    .wf-live-feed-empty{padding:20px 0;color:#9fb1c7;font-size:11px;line-height:1.6;text-align:center}
    .wf-live-panel-foot{padding:10px 19px 13px;color:#91a6bc;font-size:9px;letter-spacing:.05em;border-top:1px solid rgba(166,198,228,.12)}
    @keyframes wfLivePulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.55;transform:scale(.78)}}
    @media(max-width:520px){
      #wfLiveBroadcastDock{left:12px;bottom:calc(12px + env(safe-area-inset-bottom,0px))}
      #wfLiveBroadcastTrigger{min-height:51px;padding:7px 12px 7px 9px;border-radius:14px;gap:9px}
      .wf-live-orb{width:31px;height:31px;flex-basis:31px}
      .wf-live-trigger-copy small{max-width:calc(100vw - 112px);font-size:11px}
      #wfLiveBroadcastPanel{left:12px;bottom:calc(74px + env(safe-area-inset-bottom,0px));width:calc(100vw - 24px);max-height:min(70vh,600px);border-radius:17px}
      .wf-live-panel-head{padding:16px 15px 13px}
      .wf-live-panel-photo{max-height:190px}
      .wf-live-panel-intro{padding:12px 15px 14px}
      .wf-live-panel-feed-heading{padding:12px 15px 5px}
      .wf-live-panel-feed{padding:0 15px 10px}
      .wf-live-panel-foot{padding:9px 15px 11px}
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
        <div><div class="wf-live-panel-brand">WF PUNDIT · THE LIVE DESK</div><h2 id="wfLiveBroadcastPanelTitle"></h2></div>
        <button id="wfLiveBroadcastClose" type="button" aria-label="Close live broadcast">×</button>
      </header>
      <img class="wf-live-panel-photo" id="wfLiveBroadcastPhoto" alt="" hidden>
      <p class="wf-live-panel-intro" id="wfLiveBroadcastIntro" hidden></p>
      <div class="wf-live-panel-feed-heading">LATEST UPDATES <span>REFRESHES AUTOMATICALLY</span></div>
      <div class="wf-live-panel-feed" id="wfLiveBroadcastFeed" aria-live="polite"></div>
      <div class="wf-live-panel-share"><button id="wfLiveBroadcastShare" type="button">↗ SHARE THIS LIVE STORY</button><span id="wfLiveBroadcastShareStatus" role="status" aria-live="polite"></span></div>
      <footer class="wf-live-panel-foot">WF PUNDIT · THE WOMEN’S GAME, AS IT UNFOLDS</footer>
    </section>
  `;
  document.body.appendChild(dock);

  const topbar=document.createElement("button");
  topbar.id="wfLiveBroadcastTopbar";
  topbar.type="button";
  topbar.hidden=true;
  topbar.innerHTML='<strong>LIVE NOW</strong><span id="wfLiveBroadcastTopbarTitle"></span><em>FOLLOW COVERAGE ↗</em>';
  const siteHeader=document.querySelector(".site-header,header[role=banner],body > header,header");
  if(siteHeader&&siteHeader.parentNode)siteHeader.insertAdjacentElement("afterend",topbar);
  else document.body.insertBefore(topbar,document.body.firstChild);

  const trigger = dock.querySelector("#wfLiveBroadcastTrigger");
  const panel = dock.querySelector("#wfLiveBroadcastPanel");
  const close = dock.querySelector("#wfLiveBroadcastClose");
  const title = dock.querySelector("#wfLiveBroadcastPanelTitle");
  const intro = dock.querySelector("#wfLiveBroadcastIntro");
  const photo = dock.querySelector("#wfLiveBroadcastPhoto");
  const feed = dock.querySelector("#wfLiveBroadcastFeed");
  const triggerTitle = dock.querySelector("#wfLiveBroadcastTriggerTitle");
  const shareButton=dock.querySelector("#wfLiveBroadcastShare");
  const shareStatus=dock.querySelector("#wfLiveBroadcastShareStatus");
  const topbarTitle=topbar.querySelector("#wfLiveBroadcastTopbarTitle");
  const requestedId=Number(new URLSearchParams(location.search).get("live")||0);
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
      topbar.hidden=true;
      panel.hidden = true;
      trigger.setAttribute("aria-expanded","false");
      currentId = null;
      panelOpen = false;
      return;
    }
    dock.hidden = false;
    topbar.hidden=false;
    currentId = broadcast.id;
    topbarTitle.textContent=broadcast.title||"Live coverage";
    if(requestedId&&Number(broadcast.id)===requestedId)panelOpen=true;
    triggerTitle.textContent = broadcast.title || "Live coverage";
    title.textContent = broadcast.title || "Live coverage";
    const imageUrl = String(broadcast.image_url || "").trim();
    let safeImageUrl = "";
    try {
      const parsedImageUrl = new URL(imageUrl);
      if (parsedImageUrl.protocol === "https:" && parsedImageUrl.hostname === "www.wfpundit.uk" && parsedImageUrl.pathname === "/api/media") {
        safeImageUrl = parsedImageUrl.href;
      }
    } catch {}
    if (safeImageUrl) {
      photo.src = safeImageUrl;
      photo.alt = broadcast.title || "WF Pundit live coverage";
      photo.hidden = false;
      photo.onerror = () => { photo.hidden = true; };
    } else {
      photo.hidden = true;
      photo.removeAttribute("src");
      photo.onerror = null;
    }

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
      const endpoint=requestedId?"/api/live-broadcast?id="+encodeURIComponent(requestedId):"/api/live-broadcast";
      const response = await fetch(endpoint,{method:"GET",credentials:"omit",cache:"no-store",headers:{Accept:"application/json"}});
      const data = await response.json();
      if (response.ok && data.success) render(data);
    } catch (error) {
      // Keep the last successfully loaded broadcast visible during brief network interruptions.
    } finally {
      busy = false;
    }
  }

  topbar.addEventListener("click",()=>{panelOpen=true;panel.hidden=false;trigger.setAttribute("aria-expanded","true");refresh();});
  shareButton.addEventListener("click",async()=>{
    if(!currentId)return;
    const url="https://www.wfpundit.uk/?live="+encodeURIComponent(currentId);
    const shareData={title:title.textContent||"WF Pundit Live",text:"Follow this live story on WF Pundit.",url};
    try{
      if(navigator.share){await navigator.share(shareData);shareStatus.textContent="Share sheet opened.";}
      else if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);shareStatus.textContent="Link copied. Ready to share.";}
      else{window.prompt("Copy this live broadcast link:",url);shareStatus.textContent="Copy the link to share it.";}
    }catch(error){if(error?.name!=="AbortError")shareStatus.textContent="Unable to share right now.";}
  });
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

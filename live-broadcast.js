(() => {
  if (document.getElementById("wfLiveBroadcastDock")) return;

  if (!document.querySelector('link[data-wf-live-broadcast-styles]')) {
    const styleLink = document.createElement("link");
    styleLink.rel = "stylesheet";
    styleLink.href = "/live-broadcast.css";
    styleLink.dataset.wfLiveBroadcastStyles = "true";
    document.head.appendChild(styleLink);
  }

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
        <div class="wf-live-panel-head-copy">
          <div class="wf-live-panel-brand"><span class="wf-live-brand-dot" aria-hidden="true"></span> WF PUNDIT · THE LIVE DESK</div>
          <h2 id="wfLiveBroadcastPanelTitle"></h2>
          <div class="wf-live-panel-meta">
            <span class="wf-live-status-chip">LIVE COVERAGE</span>
            <span id="wfLiveBroadcastUpdateCount">0 UPDATES</span>
          </div>
        </div>
        <button id="wfLiveBroadcastClose" type="button" aria-label="Close live broadcast">×</button>
      </header>
      <img class="wf-live-panel-photo" id="wfLiveBroadcastPhoto" alt="" hidden>
      <section class="wf-live-context" id="wfLiveBroadcastContext" hidden>
        <div class="wf-live-context-label">THE STORY SO FAR</div>
        <p class="wf-live-panel-intro" id="wfLiveBroadcastIntro"></p>
      </section>
      <div class="wf-live-panel-feed-heading"><span>LIVE COMMENTARY</span><span>NEWEST FIRST · AUTO-REFRESH</span></div>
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
  const upcomingSection=document.createElement("section");
  upcomingSection.id="wfLiveUpcomingSection";
  upcomingSection.className="wf-live-upcoming";
  upcomingSection.hidden=true;
  upcomingSection.setAttribute("aria-label","Upcoming live coverage");
  topbar.insertAdjacentElement("afterend",upcomingSection);

  const trigger = dock.querySelector("#wfLiveBroadcastTrigger");
  const panel = dock.querySelector("#wfLiveBroadcastPanel");
  const close = dock.querySelector("#wfLiveBroadcastClose");
  const title = dock.querySelector("#wfLiveBroadcastPanelTitle");
  const intro = dock.querySelector("#wfLiveBroadcastIntro");
  const context = dock.querySelector("#wfLiveBroadcastContext");
  const updateCount = dock.querySelector("#wfLiveBroadcastUpdateCount");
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
  let viewTrackedId = null;
  let seenBroadcastId = null;
  const seenUpdateKeys = new Set();
  function getViewerToken(){
    const key="wf_live_viewer_token_v1";
    try{
      let token=localStorage.getItem(key);
      if(!token){
        token=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");
        localStorage.setItem(key,token);
      }
      return token;
    }catch(error){
      if(!window.__wfLiveSessionToken){
        window.__wfLiveSessionToken=crypto.randomUUID?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(24)),b=>b.toString(16).padStart(2,"0")).join("");
      }
      return window.__wfLiveSessionToken;
    }
  }
  async function recordBroadcastView(id){
    if(!id||viewTrackedId===id)return;
    viewTrackedId=id;
    try{
      await fetch("/api/live-broadcast",{
        method:"POST",credentials:"omit",cache:"no-store",
        headers:{"Content-Type":"application/json","Accept":"application/json"},
        body:JSON.stringify({action:"track_view",broadcast_id:id,visitor_token:getViewerToken()})
      });
    }catch(error){
      viewTrackedId=null;
    }
  }

  const formatTime = value => {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return "JUST NOW";
    return new Intl.DateTimeFormat(undefined,{hour:"numeric",minute:"2-digit",day:"numeric",month:"short"}).format(date);
  };

  function render(data) {
    const broadcast = data.broadcast;
    const upcoming = Array.isArray(data.upcoming) ? data.upcoming.slice() : [];
    if (broadcast && broadcast.status === "scheduled" && !upcoming.some(item => Number(item.id) === Number(broadcast.id))) upcoming.unshift(broadcast);
    const formatUpcoming = value => {
      const date = new Date(value);
      if (Number.isNaN(date.getTime())) return "Time to be confirmed";
      return new Intl.DateTimeFormat(undefined,{weekday:"long",day:"numeric",month:"long",year:"numeric",hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(date);
    };
    if (broadcast && broadcast.status === "scheduled") {
      dock.hidden = true; topbar.hidden = true; panel.hidden = true;
      trigger.setAttribute("aria-expanded","false"); currentId = null; panelOpen = false;
    } else if (!broadcast) {
      dock.hidden = true; topbar.hidden=true; panel.hidden = true;
      trigger.setAttribute("aria-expanded","false"); currentId = null; panelOpen = false;
    } else {
      dock.hidden = false; topbar.hidden=false; currentId = broadcast.id;
      topbarTitle.textContent=broadcast.title||"Live coverage";
      if(requestedId&&Number(broadcast.id)===requestedId)panelOpen=true;
      triggerTitle.textContent = broadcast.title || "Live coverage";
      title.textContent = broadcast.title || "Live coverage";
      const imageUrl = String(broadcast.image_url || "").trim();
      let safeImageUrl = "";
      try {
        const parsedImageUrl = new URL(imageUrl);
        if ((window.__WF_LIVE_PREVIEW__ && parsedImageUrl.protocol === "blob:") ||
            (parsedImageUrl.protocol === "https:" && parsedImageUrl.hostname === "www.wfpundit.uk" && parsedImageUrl.pathname === "/api/media")) safeImageUrl = parsedImageUrl.href;
      } catch {}
      if (safeImageUrl) { photo.src=safeImageUrl;photo.alt=broadcast.title||"WF Pundit live coverage";photo.hidden=false;photo.onerror=()=>{photo.hidden=true;}; }
      else { photo.hidden=true;photo.removeAttribute("src");photo.onerror=null; }
      const introText=String(broadcast.intro||"").trim();intro.textContent=introText;context.hidden=!introText;
      const updates=Array.isArray(data.updates)?data.updates:[];
      const broadcastKey=String(broadcast.id??"");
      if(seenBroadcastId!==broadcastKey){seenBroadcastId=broadcastKey;seenUpdateKeys.clear();}
      updateCount.textContent=updates.length.toLocaleString()+(updates.length===1?" UPDATE":" UPDATES");
      feed.replaceChildren();
      if(!updates.length){const empty=document.createElement("div");empty.className="wf-live-feed-empty";empty.textContent="Coverage is underway. The newsroom’s first update will appear here shortly.";feed.appendChild(empty);}
      else updates.slice().reverse().forEach((item,index)=>{
        const updateKey=item.id!==undefined&&item.id!==null?"id:"+String(item.id):"fallback:"+String(item.created_at||"")+":"+String(item.body||"");
        const isNewUpdate=!seenUpdateKeys.has(updateKey);
        const row=document.createElement("article");row.className="wf-live-feed-item"+(index===0?" is-latest":"");
        row.dataset.updateKey=updateKey;
        if(isNewUpdate){
          row.classList.add("is-entering");
          row.style.setProperty("--wf-live-entry-delay",Math.min(index*55,220)+"ms");
        }
        seenUpdateKeys.add(updateKey);
        const meta=document.createElement("div");meta.className="wf-live-feed-meta";
        const time=document.createElement("time");time.dateTime=item.created_at||"";time.textContent=formatTime(item.created_at);meta.appendChild(time);
        if(index===0){const latest=document.createElement("span");latest.className="wf-live-feed-latest";latest.textContent="LATEST UPDATE";meta.appendChild(latest);}
        const body=document.createElement("p");body.textContent=item.body||"";row.append(meta,body);feed.appendChild(row);
      });
      panel.hidden=!panelOpen;trigger.setAttribute("aria-expanded",String(panelOpen));
      if(panelOpen)recordBroadcastView(broadcast.id);
    }
    upcomingSection.replaceChildren();
    upcomingSection.hidden=!upcoming.length;
    if(upcoming.length){
      const heading=document.createElement("div");heading.className="wf-live-upcoming-heading";
      const kicker=document.createElement("span");kicker.textContent="WF PUNDIT · THE LIVE DESK";
      const titleNode=document.createElement("strong");titleNode.textContent="UPCOMING LIVE COVERAGE";
      heading.append(kicker,titleNode);
      const list=document.createElement("div");list.className="wf-live-upcoming-list";
      upcoming.slice(0,8).forEach(item=>{
        const card=document.createElement("article");card.className="wf-live-upcoming-card";
        const imageUrl=String(item.image_url||"").trim();
        try{const parsed=new URL(imageUrl);if(parsed.protocol==="https:"&&parsed.hostname==="www.wfpundit.uk"&&parsed.pathname==="/api/media"){const img=document.createElement("img");img.src=parsed.href;img.alt="";img.loading="lazy";card.appendChild(img);}}catch{}
        const copy=document.createElement("div");copy.className="wf-live-upcoming-copy";
        const label=document.createElement("span");label.textContent="SCHEDULED COVERAGE";
        const headline=document.createElement("h3");headline.textContent=item.title||"Upcoming live coverage";
        const time=document.createElement("time");time.dateTime=item.scheduled_at||"";time.textContent=formatUpcoming(item.scheduled_at);
        const link=document.createElement("a");link.href="/?live="+encodeURIComponent(item.id);link.textContent="VIEW COVERAGE DETAILS ↗";
        copy.append(label,headline,time,link);card.appendChild(copy);list.appendChild(card);
      });
      upcomingSection.append(heading,list);
    }
  }

  if (window.__WF_LIVE_PREVIEW__) {
    window.__WF_REFRESH_LIVE_PREVIEW__ = data => render(data);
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

  topbar.addEventListener("click",()=>{panelOpen=true;panel.hidden=false;trigger.setAttribute("aria-expanded","true");recordBroadcastView(currentId);refresh();});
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
    if (panelOpen){recordBroadcastView(currentId);refresh();}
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

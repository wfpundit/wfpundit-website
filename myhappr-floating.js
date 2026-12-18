(()=>{
  if(document.getElementById('wfpMyHapprFloatingButton')) return;
  const style=document.createElement('style');
  style.id='wfpMyHapprFloatingStyles';
  style.textContent=`
    #wfpMyHapprFloatingButton{position:fixed!important;right:calc(var(--wfp-floating-action-right,16px) + env(safe-area-inset-right,0px))!important;bottom:calc(18px + env(safe-area-inset-bottom,0px))!important;z-index:1000!important;display:inline-flex!important;align-items:center!important;gap:10px!important;min-height:48px!important;padding:7px 17px 7px 9px!important;border:1px solid rgba(255,255,255,.24)!important;border-radius:999px!important;background:#3B82F6!important;color:#fff!important;font:800 12px/1.1 Inter,ui-sans-serif,system-ui,sans-serif!important;letter-spacing:.01em!important;box-shadow:0 10px 28px rgba(4,15,30,.32),0 2px 8px rgba(4,15,30,.18)!important;cursor:pointer!important; -webkit-tap-highlight-color:transparent!important;transition:transform .18s ease,box-shadow .18s ease!important}
    #wfpMyHapprFloatingButton:hover{transform:translateY(-2px)!important;box-shadow:0 14px 32px rgba(4,15,30,.36)!important}
    #wfpMyHapprFloatingButton:focus-visible{outline:3px solid #E9C989!important;outline-offset:4px!important}
    #wfpMyHapprFloatingButton .wfp-myhappr-currency{display:grid;place-items:center;width:31px;height:31px;flex:none;border:1px solid rgba(255,255,255,.58);border-radius:50%;background:linear-gradient(145deg,#fff1ce,#e9c989);color:#493516;font-size:17px;font-weight:950;line-height:1}
    @media(max-width:480px){#wfpMyHapprFloatingButton{right:calc(var(--wfp-floating-action-right,12px) + env(safe-area-inset-right,0px))!important;bottom:calc(14px + env(safe-area-inset-bottom,0px))!important;min-height:44px!important;padding:6px 13px 6px 7px!important;font-size:11px!important;gap:8px!important}#wfpMyHapprFloatingButton .wfp-myhappr-currency{width:29px;height:29px}}
    @media(prefers-reduced-motion:reduce){#wfpMyHapprFloatingButton{transition:none!important}}
  `;
  document.head.appendChild(style);
  const button=document.createElement('button');
  button.id='wfpMyHapprFloatingButton';
  button.type='button';
  button.setAttribute('aria-label','Support WF Pundit');
  button.title='Support WF Pundit';
  button.dataset.myhapprUsername='wfpundit';
  button.dataset.color='#3B82F6';
  button.dataset.buttonColor='#3B82F6';
  button.dataset.textColor='#FFFFFF';
  button.dataset.radius='24px';
  button.dataset.text='Support WF Pundit';
  button.dataset.title='Support WF Pundit';
  button.dataset.theme='light';
  button.dataset.cardBg='#FFFFFF';
  button.dataset.cardText='#09090b';
  button.innerHTML='<span class="wfp-myhappr-currency" aria-hidden="true">$</span><span>Support WF Pundit</span>';
  document.body.appendChild(button);
  const backToTop=document.querySelector('.back-to-top');
  if(backToTop) backToTop.style.bottom='calc(78px + env(safe-area-inset-bottom,0px))';
  const articleBackToTop=document.getElementById('articleBackTop');
  if(articleBackToTop) articleBackToTop.style.bottom='calc(78px + env(safe-area-inset-bottom,0px))';

  // On the article page, align both floating actions to the article column,
  // not the outer phone viewport. Other pages retain their existing offsets.
  const articleHeader=document.querySelector('.article-top-header');
  const articleWrap=document.querySelector('.page-wrap');
  if(articleHeader&&articleWrap){
    const syncArticleActionInset=()=>{
      const bounds=articleWrap.getBoundingClientRect();
      const inset=Math.max(12,Math.ceil(window.innerWidth-bounds.right+12));
      document.documentElement.style.setProperty('--wfp-floating-action-right',inset+'px');
    };
    syncArticleActionInset();
    window.addEventListener('resize',syncArticleActionInset,{passive:true});
  }
  if(!document.querySelector('script[src="https://myhappr.com/widget.js"]')){
    const script=document.createElement('script');
    script.src='https://myhappr.com/widget.js';
    script.async=true;
    document.body.appendChild(script);
  }
})();

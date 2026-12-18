(()=>{
  if(document.getElementById('wfBackToTop')) return;

  const style=document.createElement('style');
  style.id='wf-back-to-top-styles';
  style.textContent=`
    #wfBackToTop{position:fixed;right:calc(var(--wfp-floating-action-right,20px) + env(safe-area-inset-right,0px));bottom:calc(20px + env(safe-area-inset-bottom,0px));z-index:990;display:grid;place-items:center;width:58px;height:58px;padding:0;border:2px solid transparent;border-radius:50%;background:linear-gradient(#102237,#102237) padding-box,conic-gradient(var(--gold,#d5ad69) var(--scroll-progress,0%),#ffffff35 0) border-box;color:#fff;box-shadow:0 12px 30px #0006;backdrop-filter:blur(14px);cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .2s,box-shadow .2s}
    #wfBackToTop:hover{transform:translateY(-3px);box-shadow:0 16px 35px #0007}
    #wfBackToTop:active{transform:scale(.96)}
    #wfBackToTop[hidden]{display:none!important}
    #wfBackToTop .wf-back-to-top-icon{display:grid;place-items:center;width:100%;height:100%;font-size:29px;font-weight:500;line-height:1}
    #wfBackToTop:focus-visible{outline:3px solid #79baff;outline-offset:4px}
    body.light-mode #wfBackToTop{background:linear-gradient(#fff,#fff) padding-box,conic-gradient(var(--gold,#916a2d) var(--scroll-progress,0%),#1b3b5a24 0) border-box;color:#1c3652;box-shadow:0 9px 24px #314a6530}
    @media(max-width:700px){#wfBackToTop{right:calc(var(--wfp-floating-action-right,15px) + env(safe-area-inset-right,0px));width:54px;height:54px}}
    @media(prefers-reduced-motion:reduce){#wfBackToTop{transition:none}}
  `;
  document.head.appendChild(style);

  const button=document.createElement('button');
  button.id='wfBackToTop';
  button.type='button';
  button.setAttribute('aria-label','Back to the top of the page');
  button.title='Back to top';
  button.hidden=true;
  button.innerHTML='<span class="wf-back-to-top-icon" aria-hidden="true">↑</span>';
  document.body.appendChild(button);

  const reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)');
  function update(){
    const root=document.documentElement;
    const distance=Math.max(1,root.scrollHeight-window.innerHeight);
    const progress=Math.min(100,Math.max(0,(window.scrollY/distance)*100));
    button.style.setProperty('--scroll-progress',progress+'%');
    button.hidden=window.scrollY<420;

    // Keep the same clear separation used on the About page when the support pill is present.
    const hasSupport=!!document.getElementById('wfpMyHapprFloatingButton');
    button.style.bottom=hasSupport
      ? 'calc(78px + env(safe-area-inset-bottom,0px))'
      : 'calc(20px + env(safe-area-inset-bottom,0px))';
  }
  button.addEventListener('click',()=>{
    window.scrollTo({top:0,behavior:reducedMotion.matches?'auto':'smooth'});
  });
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update,{passive:true});
  update();
})();
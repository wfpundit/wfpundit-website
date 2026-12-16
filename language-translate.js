/* WF Pundit shared language selector and page translation */
(()=>{
  const KEY='wfPunditPreferredLanguage';
  const options=[
    ['en','🌐 English'],['fr','🇫🇷 French'],['es','🇪🇸 Spanish'],['pt','🇵🇹 Portuguese'],
    ['de','🇩🇪 German'],['it','🇮🇹 Italian'],['nl','🇳🇱 Dutch'],['ar','🇸🇦 Arabic'],
    ['ha','Hausa'],['yo','Yoruba'],['ig','Igbo'],['sw','Swahili'],['zh-CN','🇨🇳 Chinese'],
    ['ja','🇯🇵 Japanese'],['ko','🇰🇷 Korean'],['hi','Hindi'],['tr','Turkish'],['ru','Russian']
  ];
  let preferred='';
  try{preferred=localStorage.getItem(KEY)||'';}catch(_){}
  const select=document.getElementById('languageSelect');
  let control=select;
  if(!control){
    const wrap=document.createElement('div');
    wrap.className='wf-language-floating';
    wrap.innerHTML='<label for="wfLanguageSelect">🌐 LANGUAGE</label><select id="wfLanguageSelect" aria-label="Translate WF Pundit"></select>';
    control=wrap.querySelector('select');
    options.forEach(([value,label])=>{
      const option=document.createElement('option');option.value=value;option.textContent=label;control.appendChild(option);
    });
    document.body.appendChild(wrap);
    const style=document.createElement('style');
    style.textContent=`
      .wf-language-floating{position:fixed;left:calc(14px + env(safe-area-inset-left,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:980;display:flex;align-items:center;gap:8px;padding:8px 11px;border:1px solid rgba(213,173,105,.5);border-radius:14px;background:rgba(12,29,47,.94);color:#f7f4ed;box-shadow:0 8px 24px #0004;backdrop-filter:blur(12px);font:700 10px/1.2 Inter,system-ui,sans-serif}
      .wf-language-floating label{letter-spacing:.08em;white-space:nowrap}
      .wf-language-floating select{max-width:130px;border:0;outline:0;background:transparent;color:inherit;font:600 12px Inter,system-ui,sans-serif}
      .wf-language-floating option{color:#17283d;background:#fff}
      body.light-mode .wf-language-floating{background:rgba(255,255,255,.96);color:#17283d;border-color:#d5ad69}
      @media(max-width:480px){.wf-language-floating{left:10px;bottom:calc(12px + env(safe-area-inset-bottom,0px));padding:7px 9px;gap:6px}.wf-language-floating select{max-width:112px}}
    `;
    document.head.appendChild(style);
  }
  if(!control)return;
  const stored=options.some(([v])=>v===preferred)?preferred:'en';
  control.value=stored;
  const translatedUrl=(url,lang)=>'https://translate.google.com/translate?sl=auto&tl='+encodeURIComponent(lang)+'&u='+encodeURIComponent(url);
  control.addEventListener('change',()=>{
    const lang=control.value;
    try{if(lang==='en')localStorage.removeItem(KEY);else localStorage.setItem(KEY,lang);}catch(_){}
    if(lang!=='en')window.location.assign(translatedUrl(window.location.href,lang));
  });
  // If readers return to the original site, keep their chosen language on internal navigation.
  document.addEventListener('click',event=>{
    if(event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    if(!preferred||preferred==='en')return;
    const link=event.target.closest('a[href]');
    if(!link||link.target==='_blank'||link.hasAttribute('download'))return;
    let target;try{target=new URL(link.href,location.href);}catch(_){return;}
    if(target.origin!==location.origin||target.hash&&target.pathname===location.pathname&&target.search===location.search)return;
    event.preventDefault();
    window.location.assign(translatedUrl(target.href,preferred));
  },true);
})();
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
  // Keep the language control in the homepage navigation only.
  // Other pages retain remembered-language navigation without adding a floating control.
  const control=document.getElementById('languageSelect');
  const stored=options.some(([v])=>v===preferred)?preferred:'en';
  if(control){
    control.value=stored;
    const translatedUrl=(url,lang)=>'https://translate.google.com/translate?sl=auto&tl='+encodeURIComponent(lang)+'&u='+encodeURIComponent(url);
    control.addEventListener('change',()=>{
      const lang=control.value;
      try{if(lang==='en')localStorage.removeItem(KEY);else localStorage.setItem(KEY,lang);}catch(_){}
      if(lang!=='en')window.location.assign(translatedUrl(window.location.href,lang));
    });
  }
  const translatedUrl=(url,lang)=>'https://translate.google.com/translate?sl=auto&tl='+encodeURIComponent(lang)+'&u='+encodeURIComponent(url);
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
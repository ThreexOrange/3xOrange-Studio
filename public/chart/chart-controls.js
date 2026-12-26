(() => {
  'use strict';
  const colors = [
    '#faf8f3','#d7dad6','#969e98','#6b7571','#48514e','#222725','#0d100f',
    '#d64255','#dc782c','#e5af36','#73a545','#218d6b','#0797a6','#376fd1',
    '#f48190','#f4a770','#f4d87e','#a7cc7d','#6fbda2','#79c7d4','#92b4ed',
    '#a63b66','#ad5031','#a07824','#467737','#17654f','#1e6389','#6652aa',
    '#f5adc5','#f5c9a8','#f7e6a9','#d4e7af','#a0dfc7','#b8dce7','#c4b9ec'
  ];
  function popup(anchor, className) {
    const panel=document.createElement('div');
    panel.className='chart-popup '+className;
    panel.setAttribute('popover','auto');
    anchor.insertAdjacentElement('afterend',panel);
    anchor.popoverTargetElement=panel;
    anchor.setAttribute('aria-expanded','false');
    function position(){
      const button=anchor.getBoundingClientRect(), box=panel.getBoundingClientRect();
      const x=Math.min(innerWidth-box.width-8,button.left);
      const y=button.bottom+box.height+8<=innerHeight?button.bottom+5:button.top-box.height-5;
      panel.style.left=Math.max(8,x)+'px';panel.style.top=Math.max(8,y)+'px';
    }
    panel.addEventListener('toggle',event=>{
      anchor.setAttribute('aria-expanded',String(event.newState==='open'));
      if(event.newState==='open')position();
    });
    return panel;
  }
  function color(initial, label, onChange) {
    const field=document.createElement('span'), button=document.createElement('button');
    field.className='chart-color-field';button.type='button';button.className='chart-color-trigger';
    button.setAttribute('aria-label',label);button.title=label;
    field.append(button);
    const panel=popup(button,'chart-color-panel'), grid=document.createElement('div');
    grid.className='chart-color-grid';panel.append(grid);panel.setAttribute('aria-label',label);
    const hex=document.createElement('input');
    hex.className='chart-color-hex';hex.type='text';hex.maxLength=7;
    hex.spellcheck=false;hex.autocomplete='off';hex.setAttribute('aria-label','HEX');
    let value;
    for(const swatch of colors){
      const choice=document.createElement('button');choice.type='button';choice.dataset.color=swatch;
      choice.style.setProperty('--swatch',swatch);choice.setAttribute('aria-label',swatch);choice.title=swatch;
      choice.onclick=()=>{commit(swatch);panel.hidePopover();button.focus({preventScroll:true});};
      grid.append(choice);
    }
    const set=valueHex=>{
      const next=valueHex.toLowerCase();
      if(value===next)return;
      value=next;button.style.setProperty('--swatch',value);hex.value=value.toUpperCase();
      for(const choice of grid.children)choice.setAttribute('aria-pressed',String(choice.dataset.color===value));
    };
    function commit(choice){
      if(choice.toLowerCase()===value)return;
      set(choice);onChange(value);
    }
    hex.oninput=()=>{
      const typed=hex.value.trim();
      if(/^#?[0-9a-f]{6}$/i.test(typed))commit(typed.startsWith('#')?typed:'#'+typed);
    };
    hex.addEventListener('keydown',event=>{if(event.key==='Enter')event.preventDefault();});
    panel.addEventListener('beforetoggle',event=>{if(event.newState==='open')hex.value=value.toUpperCase();});
    panel.append(hex);set(initial);
    return {field,button,set,get value(){return value;},close(){if(panel.matches(':popover-open'))panel.hidePopover();}};
  }
  window.OrangeChartControls={popup,color};
})();

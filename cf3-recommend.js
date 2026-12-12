/* Level-based farming equipment: derives candidates from the live catalogue. */
(() => {
  'use strict';
  const parts = ['武器','頭','体','足','盾','アクセサリー'];
  const modeLabels = {balance:'最強装備',luck:'運重視',charm:'魅力重視'};
  const modeNotes = {
    balance:'武器は強さ、防具は守り、アクセサリーは根性を優先し、同じ条件では体力を重視します。',
    luck:'武器は強さ、防具・アクセサリーは運を優先します。',
    charm:'武器は強さ、防具・アクセサリーは魅力を優先します。'
  };
  const config = {level:30,mode:'balance',weapon:'',gacha:false,unknown:false};
  function levelOf(value) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.max(1,Math.min(999,Math.floor(n))) : 1;
  }
  const numberFor = (value,key) => Number(String(value||'').match(new RegExp('^'+key+'\\s*[+＋]?\\s*(\\d+)$'))?.[1] || 0);
  const bonus = (effects,key) => effects.reduce((s,e)=>s+numberFor(e,key),0);
  function makeCandidates(data) {
    const rows = [], seen = new Set();
    const dropStages = new Map();
    for (const stage of data.stages || []) {
      for (const id of stage.items || []) {
        if (!dropStages.has(id)) dropStages.set(id,[]);
        dropStages.get(id).push(stage.name);
      }
    }
    for (const item of data.items || []) {
      if (!item.id || !item.name || /^未確認(?:アイテム|装備|武器)/.test(item.name.trim())) continue;
      const stages = [...new Set(dropStages.get(item.id)||[])];
      const permanentSources = item.permanentGachaSources || [];
      const facilityLevel = item.palaceGachaRate ? 150 : item.royalGachaRate ? 100 : (item.costumeGachaLevel || item.gachaLevel || null);
      const gachaLevel = [facilityLevel,...permanentSources.map(s=>s.level)].filter(Boolean).sort((a,b)=>a-b)[0] || null;
      const gachaSourceLabels = [...(facilityLevel ? ['福引き館（Lv'+facilityLevel+'〜）'] : []),...permanentSources.map(s=>s.name+'（Lv'+s.level+'〜'+(s.seasonal?'・'+s.confirmedMonth.replace('-','年')+'月確認':'')+'）')];
      const acquisition = [item.acquisition,item.observedRecipe?.facility ? item.observedRecipe.facility+'で作成' : null]
        .filter(v=>typeof v==='string' && v.trim() && !/未確認|不明/.test(v)).join('・');
      const gacha = Boolean(gachaLevel || item.gachaExclusive || item.royalGachaRate);
      const gachaOnly = gacha && !stages.length && !acquisition;
      for (const v of item.equipmentVariants || []) {
        if (!Number.isInteger(v.level) || v.level<1) continue;
        const slot=String(v.slot||''), weapon=slot.match(/^武器[（(](剣|斧|弓|杖)[）)]$/)?.[1]||'';
        const part=weapon?'武器':slot;
        if (!parts.includes(part)) continue;
        const effects=Array.isArray(v.effects)?v.effects.filter(e=>typeof e==='string'):[];
        const stat=String(v.stat||'');
        const strength=numberFor(stat,'強さ'),guard=numberFor(stat,'守り'),hp=numberFor(stat,'体力');
        const luck=bonus(effects,'運'),charm=bonus(effects,'魅力');
        if (!stat && !luck && !charm) continue;
        const suffix=v.variant&&v.variant!=='通常'&&!item.name.endsWith(v.variant)?v.variant:'';
        const name=item.name+suffix;
        const r={id:item.id,base:item.name,name,part,weapon,lv:v.level,stat,strength,guard,hp,luck,charm,effects,stages,acquisition,gacha,gachaOnly,gachaLevel,gachaSourceLabels,image:item.image,appearance:Boolean(item.appearanceOnly||effects.includes('見た目用'))};
        const key=JSON.stringify([r.id,r.name,r.lv,r.part,r.weapon,r.stat,r.effects]);
        if (!seen.has(key)) {seen.add(key);rows.push(r);}
      }
    }
    return rows;
  }
  function scoring(r,mode) {
    const primary=mode==='luck'?r.luck:mode==='charm'?r.charm:0;
    const secondary=mode==='charm'?r.luck:mode==='luck'?r.charm:r.luck;
    if (r.part==='武器') return [r.strength,primary,secondary,r.charm];
    if (r.part==='アクセサリー') return mode==='balance'?[Number(r.effects.includes('根性')),r.hp,r.guard,r.luck,r.charm]:[primary,r.hp,r.guard,secondary];
    return mode==='balance'?[r.guard,r.luck,r.charm,r.hp]:[primary,r.guard,secondary,r.hp];
  }
  function recommend(rows,opts) {
    const level=levelOf(opts.level);
    const candidates=rows.filter(r=>r.lv<=level&&(!r.gachaOnly||opts.gacha)
      &&(r.stages.length||r.acquisition||r.gacha||opts.unknown)
      &&(!opts.weapon||r.part!=='武器'||r.weapon===opts.weapon));
    return parts.map(part=>{
      const ranked=candidates.filter(r=>r.part===part).sort((a,b)=>{
        const x=scoring(a,opts.mode),y=scoring(b,opts.mode);
        for(let i=0;i<x.length;i++)if(x[i]!==y[i])return y[i]-x[i];
        return a.lv-b.lv||a.name.localeCompare(b.name,'ja');
      });
      const seen=new Set();
      return {part,options:ranked.filter(r=>{if(seen.has(r.base))return false;seen.add(r.base);return true;}).slice(0,3)};
    });
  }
  function totals(result) {
    return result.flatMap(x=>x.options.slice(0,1)).reduce((s,r)=>{
      for(const k of ['strength','guard','luck','charm','hp'])s[k]+=r[k];
      return s;
    },{strength:0,guard:0,luck:0,charm:0,hp:0});
  }
  function source(r) {
    return [...r.stages,r.acquisition,...(r.gacha?(r.gachaSourceLabels.length?r.gachaSourceLabels:['ガチャ限定']):[])].filter(Boolean).join('・')||'入手先未確認';
  }
  function statText(r) {
    return [r.stat.replace(/\s/g,''),r.luck?'運＋'+r.luck:'',r.charm?'魅力＋'+r.charm:'',...r.effects.filter(x=>['根性','会心','連撃'].includes(x)),r.appearance?'見た目用':''].filter(Boolean).join(' · ')||'性能の一部のみ確認';
  }
  function node(tag,text='',cls='') {
    const e=document.createElement(tag);
    if(text)e.textContent=text;
    if(cls)e.className=cls;
    return e;
  }
  function button(text,callback) {
    const b=node('button',text);b.type='button';b.addEventListener('click',callback);return b;
  }
  // Keep ordinary clicks and keyboard activation; repeat only while a pointer is held.
  function holdButton(text,step) {
    let pointer=null,timer=null,repeated=false;
    const b=button(text,event=>{
      if(repeated&&(event.detail>0||event.pointerType)){repeated=false;return;}
      repeated=false;step();
    });
    const stop=()=>{
      if(timer!==null)clearTimeout(timer);
      timer=null;pointer=null;
      window.removeEventListener('blur',stop);
    };
    const repeat=()=>{
      timer=null;
      if(pointer===null||!b.isConnected||document.hidden){stop();return;}
      repeated=true;
      if(!step()){stop();return;}
      timer=setTimeout(repeat,130);
    };
    b.addEventListener('pointerdown',event=>{
      if(event.button!==0||!event.isPrimary||pointer!==null)return;
      pointer=event.pointerId;repeated=false;
      b.setPointerCapture(event.pointerId);
      window.addEventListener('blur',stop);
      timer=setTimeout(repeat,350);
    });
    for(const type of ['pointerup','pointercancel','lostpointercapture']){
      b.addEventListener(type,event=>{if(event.pointerId===pointer)stop();});
    }
    b.addEventListener('blur',stop);
    b.addEventListener('contextmenu',event=>event.preventDefault());
    return b;
  }
  function gear(r,cls='rec-gear') {
    const a=node('a','',cls);a.href='#'+encodeURIComponent(r.id);
    if(typeof r.image==='string'&&r.image){
      const img=node('img');img.src=r.image;img.alt='';img.width=55;img.height=55;img.loading='lazy';img.decoding='async';a.append(img);
    }else a.append(node('span','◇','rec-noimg'));
    const text=node('div','','rec-geartext');
    const attr=node('div','','rec-attr');attr.append(node('span','Lv'+r.lv,'rec-level'),document.createTextNode('　'+statText(r)));
    text.append(node('b',r.name),attr,node('div','入手：'+source(r),'rec-origin'));
    a.append(text,node('span','›','rec-chevron'));return a;
  }
  function reason(r,mode) {
    if(r.part==='武器')return '確認済みの強さを優先';
    if(mode==='luck')return r.luck?'運＋'+r.luck+'を優先':'運補正の候補なし・性能を優先';
    if(mode==='charm')return r.charm?'魅力＋'+r.charm+'を優先':'魅力補正の候補なし・性能を優先';
    return r.part==='アクセサリー'?(r.effects.includes('根性')?'根性を優先・体力重視':'根性付きの候補なし・体力を優先'):'守りを優先';
  }
  function render(root,data) {
    const rows=makeCandidates(data);
    const wrapper=node('section','','rec-wrap');
    const hero=node('div','','rec-hero');
    hero.append(node('span','EQUIPMENT GUIDE','rec-kicker'),node('h1','レベル別おすすめ周回装備'),node('p','今のレベルで使える装備から、目的に合う構成を探しましょう。'));
    const layout=node('div','','rec-layout'),settings=node('section','','rec-panel rec-settings');
    settings.setAttribute('aria-label','装備検索条件');
    settings.append(node('h2','自分に合う装備を探す','rec-sectiontitle'));
    const levelLabel=node('label','現在の装備可能レベル','rec-label');levelLabel.htmlFor='rec-lvl';
    const stepper=node('div','','rec-stepper'),lvl=node('input');
    lvl.id='rec-lvl';lvl.type='number';lvl.min='1';lvl.max='999';lvl.step='1';lvl.inputMode='numeric';lvl.value=String(config.level);
    const changeLevel=v=>{config.level=levelOf(v);lvl.value=String(config.level);update();};
    const stepBy=delta=>{
      changeLevel(Number(lvl.value)+delta);
      return delta>0?config.level<999:config.level>1;
    };
    const minus=holdButton('−',()=>stepBy(-1)),plus=holdButton('＋',()=>stepBy(1));
    minus.setAttribute('aria-label','レベルを1下げる');plus.setAttribute('aria-label','レベルを1上げる');
    stepper.append(minus,node('span','Lv','rec-unit'),lvl,plus);
    const presets=node('div','','rec-presets');
    for(const n of [10,30,50,100])presets.append(button('Lv'+n,()=>changeLevel(n)));
    const modes=node('div','','rec-modes');modes.setAttribute('role','group');modes.setAttribute('aria-label','周回の目的');
    const modeButtons=new Map();
    for(const [key,label] of Object.entries(modeLabels)){
      const b=button(label,()=>{config.mode=key;update();});modeButtons.set(key,b);modes.append(b);
    }
    const explain=node('p','','rec-explain');
    const weaponLabel=node('label','武器タイプ','rec-label');weaponLabel.htmlFor='rec-weapon';
    const weapon=node('select','','rec-select');weapon.id='rec-weapon';
    for(const value of ['','剣','斧','弓','杖']){const opt=node('option',value||'指定なし（強さ優先）');opt.value=value;weapon.append(opt);}
    weapon.value=config.weapon;weapon.addEventListener('change',()=>{config.weapon=weapon.value;update();});
    const checks=node('div','','rec-checks');
    for(const [key,label] of [['gacha','ガチャ限定装備も含める'],['unknown','入手先未確認の装備も含める']]){
      const l=node('label'),input=node('input');input.type='checkbox';input.checked=config[key];
      input.addEventListener('change',()=>{config[key]=input.checked;update();});
      l.append(input,document.createTextNode(label));checks.append(l);
    }
    settings.append(levelLabel,stepper,node('p','＋・−は長押しで連続調整できます。数値の直接入力もできます。','rec-levelhint'),presets,node('span','周回の目的','rec-label'),modes,explain,weaponLabel,weapon,checks);
    const result=node('section','','rec-panel'),head=node('div','','rec-resulthead');
    const title=node('h2'),sub=node('div','','rec-muted'),stats=node('div','','rec-stats'),statNote=node('div','','rec-statnote');
    sub.setAttribute('role','status');
    head.append(node('span','あなたのおすすめ装備','rec-badge'),title,sub,stats,statNote);
    const list=node('div','','rec-rows');result.append(head,list);layout.append(settings,result);
    const note=node('div','','rec-note');
    note.append(node('strong','この提案について'),document.createTextNode('図鑑の確認済み性能と必要Lvを使った候補です。レベル条件が未確認の装備は除外しています。種族補正・属性相性・一式効果・特殊効果による実戦火力は計算していません。各ステージの解放や入手難度は別途ご確認ください。＋・★の装備や期間限定品が含まれる場合があります。'));
    const manual=node('details','','rec-manual');
    manual.append(node('summary','管理人の実際の装備例（魅力重視・運重視）'));
    const builds=[
      ['魅力重視','魅力12・運8・守り56',['ハートの魔法ステッキ','光の王妃冠＋','金糸衣羽織','光の王妃スカート','サギカモオーラ','パンプリング']],
      ['運重視','魅力4・運13・守り47',['ハートの魔法ステッキ','水のサークレット∞','シルフィントップα','光の王妃スカート','サギカモオーラ','パンプリング']]
    ];
    manual.append(node('p','管理人の装備画面で確認した構成・表示値です。高レベル向け・ガチャ装備も含まれます。','rec-muted'));
    for(const [label,summary,names] of builds){
      const block=node('div','','rec-manrow');block.append(node('h3',label),node('p',summary,'rec-manualstats'));
      for(const name of names){
        const r=rows.find(r=>r.name===name);
        if(r)block.append(gear(r));else block.append(node('p',name));
      }
      manual.append(block);
    }
    wrapper.append(hero,layout,note,manual);root.append(wrapper);
    lvl.addEventListener('input',()=>{config.level=levelOf(lvl.value);update();});
    lvl.addEventListener('change',()=>changeLevel(lvl.value));
    function update(){
      for(const [key,b] of modeButtons)b.setAttribute('aria-pressed',String(config.mode===key));
      explain.textContent=modeNotes[config.mode];
      const selection=recommend(rows,config),sum=totals(selection);
      title.textContent='Lv'+config.level+' · '+modeLabels[config.mode];
      sub.textContent=selection.filter(x=>x.options.length).length+' / 6部位の候補が見つかりました';
      stats.replaceChildren();
      for(const [label,key] of [['武器強さ','strength'],['守り','guard'],['運','luck'],['魅力','charm']]){
        const metric=node('div','','rec-metric rec-metric-'+key);metric.append(node('span',label),node('strong',String(sum[key])));stats.append(metric);
      }
      statNote.textContent='装備の確認済み数値の合計（体力＋'+sum.hp+'）';
      list.replaceChildren();
      for(const {part,options} of selection){
        const row=node('article','','rec-partrow'),label=node('div','','rec-partlabel'),r=options[0];
        label.append(node('b',part+(r?.weapon?'（'+r.weapon+'）':'')));
        if(r)label.append(node('span',reason(r,config.mode)));
        row.append(label);
        if(!r){row.append(node('div','条件に合う確認済み装備がありません','rec-empty'));list.append(row);continue;}
        row.append(gear(r));
        if(options.length>1){
          const other=node('details','','rec-alternatives');other.append(node('summary','ほかの候補 '+(options.length-1)+'件'));
          for(const alt of options.slice(1))other.append(gear(alt,'rec-gear rec-alt'));
          row.append(other);
        }
        list.append(row);
      }
    }
    update();
  }
  window.CF3Recommend={render,makeCandidates,recommend,totals};
})();

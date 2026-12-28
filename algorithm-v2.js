/* ssq-smart V2.0 — 综合选号与开奖跟踪 */
(() => {
  "use strict";
  const STORE = "ssq_ticket_sets_v2";
  let currentTickets = [];
  let savedSets = [];
  try { savedSets = JSON.parse(localStorage.getItem(STORE) || "[]"); } catch (_) { savedSets = []; }

  const $ = (id) => document.getElementById(id);
  const pad = (n) => String(n).padStart(2, "0");
  const nums = (start, end) => Array.from({length:end-start+1}, (_,i)=>start+i);
  const sample = (arr, count) => {
    const pool = arr.slice(), out = [];
    while (out.length < count && pool.length) out.push(pool.splice(Math.floor(Math.random()*pool.length),1)[0]);
    return out.sort((a,b)=>a-b);
  };
  const weightedSample = (weights, count) => {
    const pool = nums(1, weights.length - 1), out = [];
    while (out.length < count && pool.length) {
      const ws = pool.map(n => Math.max(.03, weights[n]));
      const total = ws.reduce((a,b)=>a+b,0);
      let r = Math.random()*total, chosen = pool[pool.length-1];
      for (let i=0;i<pool.length;i++) { r -= ws[i]; if (r <= 0) { chosen=pool[i]; break; } }
      out.push(chosen);
      pool.splice(pool.indexOf(chosen),1);
    }
    return out.sort((a,b)=>a-b);
  };
  const normalize = (values) => {
    const mean = values.reduce((a,b)=>a+b,0)/values.length;
    const sd = Math.sqrt(values.reduce((a,b)=>a+(b-mean)**2,0)/values.length) || 1;
    return values.map(v => (v-mean)/sd);
  };
  const currentRows = () => (typeof allDraws === "function" ? allDraws() : []).slice().sort((a,b)=>String(b.issue).localeCompare(String(a.issue)));
  function getMetrics() {
    const rows = currentRows();
    const windows = [rows, rows.slice(0,30), rows.slice(0,50), rows.slice(0,100)];
    const freq = windows.map(() => Array(34).fill(0));
    const gap = Array(34).fill(rows.length || 1);
    for (let w=0;w<windows.length;w++) {
      windows[w].forEach(d => (d.red||[]).forEach(n => { if (n>=1&&n<=33) freq[w][n]++; }));
    }
    for (let n=1;n<=33;n++) {
      const i = rows.findIndex(d => (d.red||[]).includes(n));
      gap[n] = i < 0 ? rows.length : i;
    }
    const longN = normalize(freq[0].slice(1));
    const recent30N = normalize(freq[1].slice(1));
    const recent100N = normalize(freq[3].slice(1));
    const gapN = normalize(gap.slice(1));
    const stat = Array(34).fill(1), cold = Array(34).fill(1);
    for (let n=1;n<=33;n++) {
      stat[n] = Math.exp(.35*longN[n-1]+.25*recent30N[n-1]+.20*recent100N[n-1]+.20*gapN[n-1]);
      cold[n] = Math.exp(-.50*longN[n-1]-.25*recent30N[n-1]+.25*gapN[n-1]);
    }
    const blueFreq = Array(17).fill(0);
    rows.forEach(d=>{const b=Number(d.blue);if(b>=1&&b<=16)blueFreq[b]++;});
    const blueHot = normalize(blueFreq.slice(1));
    const blueStat = Array(17).fill(1), blueCold = Array(17).fill(1);
    for(let b=1;b<=16;b++){blueStat[b]=Math.exp(.65*blueHot[b-1]);blueCold[b]=Math.exp(-.65*blueHot[b-1]);}
    return {rows,stat,cold,blueStat,blueCold,freq,gap};
  }
  const oddCount = a => a.filter(n=>n%2===1).length;
  const zoneCounts = a => [a.filter(n=>n<=11).length,a.filter(n=>n>=12&&n<=22).length,a.filter(n=>n>=23).length];
  const overlap = (a,b) => a.filter(n=>b.includes(n)).length;
  function structureScore(red, type) {
    const odd=oddCount(red), z=zoneCounts(red), sum=red.reduce((a,b)=>a+b,0);
    const consecutive=red.slice(1).filter((n,i)=>n-red[i]===1).length;
    if(type==="stats") {
      return -Math.abs(odd-3)*.55 - z.reduce((s,v)=>s+Math.abs(v-2)*.48,0) - Math.abs(sum-102)/34;
    }
    return (odd===1||odd===5?1.1:odd===0||odd===6?.55:0)
      + (Math.max(...z)>=4?1.0:Math.max(...z)===3?.25:0)
      + (consecutive>0?.45:0) + (sum<78||sum>126?.55:0);
  }
  function candidate(type, m) {
    const red = weightedSample(type==="stats"?m.stat:m.cold,6);
    const bWeights = type==="stats"?m.blueStat:m.blueCold;
    const blue = weightedSample(bWeights,1)[0];
    const base = red.reduce((s,n)=>s+Math.log((type==="stats"?m.stat:m.cold)[n]),0);
    return {reds:red,blue,kind:type==="stats"?"统计均衡":"偏态探索",_score:base+structureScore(red,type)};
  }
  function chooseDiverse(type,m,used,usedBlue) {
    let best=null, bestScore=-Infinity;
    for(let i=0;i<700;i++){
      const c=candidate(type,m);
      const maxOverlap=used.reduce((v,t)=>Math.max(v,overlap(c.reds,t.reds)),0);
      const bluePenalty=usedBlue.includes(c.blue)?1.2:0;
      const score=c._score-maxOverlap*1.65-bluePenalty;
      if(maxOverlap<=3 && score>bestScore){best=c;bestScore=score;}
    }
    if(!best) best=candidate(type,m);
    delete best._score;
    return best;
  }
  function makeRandom() {
    return {reds:sample(nums(1,33),6),blue:1+Math.floor(Math.random()*16),kind:"独立随机"};
  }
  function renderV2(tickets, mode="combined") {
    const labels={combined:"综合选号：统计均衡2注＋偏态探索2注＋独立随机1注。",stats:"统计型5注：以长期频率、近30/50/100期走势和遗漏作加权参考。", "偏态":"偏态型5注：提高低频及遗漏较久号码的入选权重，并探索非均衡结构。",random:"纯随机型5注：红球和蓝球均匀随机抽取。"};
    $("modeInfo").textContent = "V2.0 "+(labels[mode]||labels.combined)+" 仅作组合参考，不代表预测。";
    $("numbers").innerHTML = tickets.map((t,i)=>
      '<div class="group"><strong>第'+(i+1)+'注</strong><small style="width:70px">'+t.kind+'</small>'+
      t.reds.map(n=>'<span class="ball">'+pad(n)+'</span>').join('')+
      '<span class="ball blue">'+pad(t.blue)+'</span></div>'
    ).join('')+
    '<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button onclick="saveV2Tickets()">保存这5注并跟踪</button><button class="secondary" onclick="copyV2Tickets()">复制号码</button></div>'+
    '<p class="muted" style="font-size:12px">保存后会在下一期开奖数据同步时自动核对；记录保存在当前浏览器。</p>';
  }
  window.generate = function(mode="combined") {
    const m=getMetrics(), used=[], usedBlue=[];
    const tickets=[];
    if(mode==="combined") {
      for(let i=0;i<2;i++){const t=chooseDiverse("stats",m,used,usedBlue);tickets.push(t);used.push(t);usedBlue.push(t.blue);}
      for(let i=0;i<2;i++){const t=chooseDiverse("skew",m,used,usedBlue);tickets.push(t);used.push(t);usedBlue.push(t.blue);}
      tickets.push(makeRandom());
    } else if(mode==="stats" || mode==="偏态") {
      const type=mode==="stats"?"stats":"skew";
      for(let i=0;i<5;i++){const t=chooseDiverse(type,m,used,usedBlue);tickets.push(t);used.push(t);usedBlue.push(t.blue);}
    } else if(mode==="random") {
      for(let i=0;i<5;i++) tickets.push(makeRandom());
    } else {
      for(let i=0;i<2;i++){const t=chooseDiverse("stats",m,used,usedBlue);tickets.push(t);used.push(t);usedBlue.push(t.blue);}
      for(let i=0;i<2;i++){const t=chooseDiverse("skew",m,used,usedBlue);tickets.push(t);used.push(t);usedBlue.push(t.blue);}
      tickets.push(makeRandom());
      mode="combined";
    }
    currentTickets=tickets.map(t=>({reds:t.reds.slice(),blue:t.blue,kind:t.kind}));
    renderV2(currentTickets,mode);
  };
  window.saveV2Tickets = function() {
    if(currentTickets.length!==5){alert("请先生成综合选号5注。");return;}
    const rows=currentRows(), latest=rows[0];
    if(!latest){alert("尚未载入云端开奖数据，暂时无法关联下一期。");return;}
    const baseIssue=String(latest.issue);
    const record={id:Date.now(),baseIssue,targetIssue:String(Number(baseIssue)+1),createdAt:new Date().toISOString(),tickets:currentTickets.map(t=>({...t,reds:t.reds.slice()})),checked:false};
    savedSets.unshift(record);
    savedSets=savedSets.slice(0,100);
    localStorage.setItem(STORE,JSON.stringify(savedSets));
    renderTracking();
    alert("已保存本期5注。下一期开奖数据同步后会自动核对。");
  };
  window.copyV2Tickets = function() {
    const text=currentTickets.map((t,i)=>"第"+(i+1)+"注："+t.reds.map(pad).join(" ")+" + "+pad(t.blue)).join("\n");
    if(navigator.clipboard&&navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(()=>alert("5注号码已复制。")).catch(()=>alert(text));
    else alert(text);
  };
  function settleRecords() {
    const rows=currentRows();
    if(!rows.length)return;
    let changed=false;
    savedSets.forEach(set=>{
      if(set.checked)return;
      const base=Number(set.baseIssue);
      const next=rows.filter(d=>Number(d.issue)>base).sort((a,b)=>Number(a.issue)-Number(b.issue))[0];
      if(!next)return;
      set.checked=true;set.resultIssue=String(next.issue);set.resultDate=next.date||"";
      set.tickets.forEach(t=>{
        t.redHits=t.reds.filter(n=>(next.red||[]).includes(n)).length;
        t.blueHit=Number(t.blue)===Number(next.blue);
      });
      changed=true;
    });
    if(changed)localStorage.setItem(STORE,JSON.stringify(savedSets));
    renderTracking();
  }
  function renderTracking() {
    const panel=$("v2Tracking");if(!panel)return;
    const checked=savedSets.filter(s=>s.checked);
    const pending=savedSets.filter(s=>!s.checked);
    const ticketCount=checked.reduce((n,s)=>n+s.tickets.length,0);
    const redHits=checked.reduce((n,s)=>n+s.tickets.reduce((a,t)=>a+(t.redHits||0),0),0);
    const blueHits=checked.reduce((n,s)=>n+s.tickets.filter(t=>t.blueHit).length,0);
    panel.innerHTML='<h2>📈 V2.0 选号跟踪与开奖核对</h2>'+
      '<p>已保存 '+savedSets.length+' 组（共'+(savedSets.length*5)+'注）；待开奖 '+pending.length+' 组；已核对 '+checked.length+' 组。</p>'+
      '<p>已核对样本：红球累计命中 '+redHits+' 个；蓝球命中 '+blueHits+' 注。这里只记录命中，不自动推算奖金。</p>'+
      (savedSets.length?savedSets.slice(0,12).map(s=>{
        const state=s.checked?'已核对 '+s.resultIssue+'（'+(s.resultDate||"")+'）':'等待下一期开奖（目标 '+s.targetIssue+'）';
        return '<div style="border-top:1px solid #edf0f5;padding:10px 0"><b>'+new Date(s.createdAt).toLocaleString()+'</b>　<small>'+state+'</small>'+
          s.tickets.map((t,i)=>'<div style="font-size:13px;margin-top:4px">第'+(i+1)+'注：'+t.reds.map(pad).join(' ')+' + '+pad(t.blue)+
          (s.checked?'　<span style="color:#36527b">红球 '+t.redHits+' 个，蓝球 '+(t.blueHit?'中':'未中')+'</span>':'')+'</div>').join('')+'</div>';
      }).join(''):'<p class="muted">尚未保存选号记录。生成综合5注后，点击“保存这5注并跟踪”。</p>')+
      '<button class="secondary" onclick="clearV2Tracking()">清空本机跟踪记录</button>'+
      '<p class="muted" style="font-size:12px">跟踪数据仅存于当前浏览器，不会上传GitHub，也不会跨设备同步。</p>';
  }
  window.clearV2Tracking=function(){
    if(confirm("确定清空本机保存的全部V2.0选号跟踪记录？")){savedSets=[];localStorage.removeItem(STORE);renderTracking();}
  };
  const panel=document.createElement("section");
  panel.className="card";panel.id="v2Tracking";
  const footer=document.querySelector("footer");
  if(footer)footer.parentNode.insertBefore(panel,footer);
  else document.querySelector("main").appendChild(panel);
  renderTracking();
  const oldLoad=window.loadCloudDraws;
  if(typeof oldLoad==="function"){
    window.loadCloudDraws=async function(){await oldLoad();settleRecords();};
  }
  // 旧页面首次加载已发起的数据请求可能早于本脚本；延迟核对一次。
  setTimeout(settleRecords,1200);
  const header=document.querySelector("header p");
  if(header)header.textContent="V2.0 综合选号 · 统计分析 · 偏态探索 · 开奖跟踪";
  const title=document.querySelector("header h1");
  if(title)title.textContent="双色球智能选号系统 V2.0";
})();
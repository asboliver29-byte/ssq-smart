/* 大乐透混合选号 V1.1：前区随机约70%＋统计约30%，后区1统计＋1随机 */
(() => {
  "use strict";
  const STORE="dlt_ticket_sets_v1";
  let currentTickets=[],saved=[];
  try{saved=JSON.parse(localStorage.getItem(STORE)||"[]")}catch(_){saved=[]}
  const $=id=>document.getElementById(id),pad=n=>String(n).padStart(2,"0");
  const nums=(a,b)=>Array.from({length:b-a+1},(_,i)=>a+i);
  const sample=(arr,n)=>{const p=arr.slice(),o=[];while(o.length<n)o.push(p.splice(Math.floor(Math.random()*p.length),1)[0]);return o.sort((a,b)=>a-b)};
  const weighted=(w,n,min,max)=>{const p=nums(min,max),o=[];while(o.length<n){const ws=p.map(x=>Math.max(.03,w[x]||1)),sum=ws.reduce((a,b)=>a+b,0);let r=Math.random()*sum,k=p[p.length-1];for(let i=0;i<p.length;i++){r-=ws[i];if(r<=0){k=p[i];break}}o.push(k);p.splice(p.indexOf(k),1)}return o.sort((a,b)=>a-b)};
  const normalizeIssue=v=>{const s=String(v||"");return /^\\d{5}$/.test(s)?"20"+s:s;};
  const rows=()=> (window.dltDraws||[]).slice().sort((a,b)=>normalizeIssue(b.issue).localeCompare(normalizeIssue(a.issue)));
  function metrics(){
    const data=rows(), fw=[data,data.slice(0,30),data.slice(0,50),data.slice(0,100)],bw=fw;
    const ff=fw.map(()=>Array(36).fill(0)),bf=bw.map(()=>Array(13).fill(0)),fg=Array(36).fill(data.length||1),bg=Array(13).fill(data.length||1);
    fw.forEach((list,i)=>list.forEach(d=>(d.front||[]).forEach(n=>{n=Number(n);if(n>=1&&n<=35)ff[i][n]++})));
    bw.forEach((list,i)=>list.forEach(d=>(d.back||[]).forEach(n=>{n=Number(n);if(n>=1&&n<=12)bf[i][n]++})));
    for(let n=1;n<=35;n++){const i=data.findIndex(d=>(d.front||[]).map(Number).includes(n));fg[n]=i<0?data.length:i}
    for(let n=1;n<=12;n++){const i=data.findIndex(d=>(d.back||[]).map(Number).includes(n));bg[n]=i<0?data.length:i}
    const norm=a=>{const v=a.slice(1),m=v.reduce((x,y)=>x+y,0)/v.length,sd=Math.sqrt(v.reduce((x,y)=>x+(y-m)**2,0)/v.length)||1;return v.map(x=>(x-m)/sd)};
    const fns=[norm(ff[0]),norm(ff[1]),norm(ff[3]),norm(fg)],bns=[norm(bf[0]),norm(bf[1]),norm(bf[3]),norm(bg)];
    const fwgt=Array(36).fill(1),bwgt=Array(13).fill(1);
    for(let n=1;n<=35;n++)fwgt[n]=Math.exp(.35*fns[0][n-1]+.25*fns[1][n-1]+.20*fns[2][n-1]+.20*fns[3][n-1]);
    for(let n=1;n<=12;n++)bwgt[n]=Math.exp(.35*bns[0][n-1]+.25*bns[1][n-1]+.20*bns[2][n-1]+.20*bns[3][n-1]);
    return {data,fwgt,bwgt,ff,bf};
  }
  const overlap=(a,b)=>a.filter(x=>b.includes(x)).length;
  function candidate(m,index,used,usedBack){
    const statCount=index%2===0?1:2;
    const sf=weighted(m.fwgt,statCount,1,35),rf=sample(nums(1,35).filter(x=>!sf.includes(x)),5-statCount);
    const sb=weighted(m.bwgt,1,1,12),rb=sample(nums(1,12).filter(x=>!sb.includes(x)),1);
    const front=[...sf,...rf].sort((a,b)=>a-b),back=[...sb,...rb].sort((a,b)=>a-b);
    const maxOv=used.reduce((v,t)=>Math.max(v,overlap(front,t.front)),0);
    const backPenalty=usedBack.reduce((v,a)=>Math.max(v,overlap(back,a)),0);
    const score=sf.reduce((s,n)=>s+Math.log(m.fwgt[n]),0)+sb.reduce((s,n)=>s+Math.log(m.bwgt[n]),0)-maxOv*1.6-backPenalty*.8;
    return {front,back,statFront:sf,randomFront:rf,statBack:sb,randomBack:rb,frontStatCount:statCount,_score:score};
  }
  function generate(){
    const m=metrics();if(!m.data.length){alert("尚未载入大乐透历史开奖数据，请先检查数据同步。");return}
    const used=[],usedBack=[],tickets=[];
    for(let i=0;i<5;i++){
      let best=null,bs=-Infinity;
      for(let j=0;j<500;j++){const c=candidate(m,i,used,usedBack);if((!used.length||used.every(t=>overlap(c.front,t.front)<=3))&&c._score>bs){best=c;bs=c._score}}
      if(!best)best=candidate(m,i,used,usedBack);
      delete best._score;tickets.push(best);used.push(best);usedBack.push(best.back);
    }
    currentTickets=tickets;renderTickets(); 
  }
  function ball(n,kind,zone){const style=kind==="stat"?"background:#a51e2b;border:3px solid #f5c451;":"background:#e35b65;border:3px dashed #fff;";return '<span class="ball '+zone+'" style="'+style+'" title="'+(kind==="stat"?"统计加权号码":"随机号码")+'">'+pad(n)+'</span>'}
  function renderTickets(){
    $("modeInfo").textContent="每次5注；前区按1统计＋4随机、2统计＋3随机交替，整体约30%统计＋70%随机；后区每注1个统计＋1个随机。号码来源有边框标记。";
    $("numbers").innerHTML='<div class="legend">'+ball("统","stat","front")+'统计号码　'+ball("机","random","front")+'随机号码　<span class="ball back">蓝</span> 后区号码</div>'+currentTickets.map((t,i)=>
      '<div class="group"><strong>第'+(i+1)+'注</strong><small>'+t.frontStatCount+'统＋'+(5-t.frontStatCount)+'机</small>'+
      t.front.map(n=>ball(n,t.statFront.includes(n)?"stat":"random","front")).join("")+
      t.back.map(n=>ball(n,t.statBack.includes(n)?"stat":"random","back")).join("")+'</div>'
    ).join("")+'<div class="actions"><button onclick="saveDlt()">保存这5注并跟踪</button><button class="secondary" onclick="copyDlt()">复制号码</button></div>';
  }
  window.generateDlt=generate;
  window.saveDlt=function(){
    if(currentTickets.length!==5){alert("请先生成5注");return}
    const r=rows();if(!r.length){alert("没有开奖数据，暂不能关联期号");return}
    saved.unshift({id:Date.now(),baseIssue:normalizeIssue(r[0].issue),createdAt:new Date().toISOString(),tickets:currentTickets.map(t=>({...t})),checked:false});
    saved=saved.slice(0,100);localStorage.setItem(STORE,JSON.stringify(saved));settle();alert("已保存5注，下一期开奖数据同步后会自动核对。");
  };
  window.copyDlt=function(){const s=currentTickets.map((t,i)=>"第"+(i+1)+"注："+t.front.map(pad).join(" ")+" + "+t.back.map(pad).join(" ")).join("\n");if(navigator.clipboard?.writeText)navigator.clipboard.writeText(s).then(()=>alert("已复制5注号码")).catch(()=>alert(s));else alert(s)};
  function settle(){
    const r=rows();let changed=false;
    saved.forEach(s=>{if(s.checked)return;const next=r.filter(d=>normalizeIssue(d.issue)>normalizeIssue(s.baseIssue)).sort((a,b)=>normalizeIssue(a.issue).localeCompare(normalizeIssue(b.issue)))[0];if(!next)return;s.checked=true;s.resultIssue=next.issue;s.tickets.forEach(t=>{t.frontHits=t.front.filter(n=>next.front.map(Number).includes(n)).length;t.backHits=t.back.filter(n=>next.back.map(Number).includes(n)).length});changed=true});
    if(changed)localStorage.setItem(STORE,JSON.stringify(saved));renderTracking();
  }
  function renderTracking(){
    const p=$("tracking");if(!p)return;const done=saved.filter(s=>s.checked),pending=saved.length-done.length;
    p.innerHTML='<h2>📈 大乐透选号跟踪</h2><p>已保存 '+saved.length+' 组（'+saved.length*5+'注）；待开奖 '+pending+' 组；已核对 '+done.length+' 组。</p>'+
    (saved.length?saved.slice(0,10).map(s=>'<div class="record"><b>'+new Date(s.createdAt).toLocaleString()+'</b>　'+(s.checked?"已核对："+s.resultIssue:"等待下一期开奖")+
      s.tickets.map((t,i)=>'<div>第'+(i+1)+'注：'+t.front.map(pad).join(" ")+' + '+t.back.map(pad).join(" ")+(s.checked?'　前区 '+t.frontHits+'中，后区 '+t.backHits+'中':'')+'</div>').join("")+'</div>').join(""):'<p class="muted">尚无保存记录。</p>')+
    '<button class="secondary" onclick="clearDltTracking()">清空本机跟踪记录</button><p class="muted">记录只保存在当前浏览器。</p>';
  }
  window.clearDltTracking=function(){if(confirm("确定清空本机大乐透跟踪记录？")){saved=[];localStorage.removeItem(STORE);renderTracking()}};
  window.refreshDltTracking=settle;
  document.addEventListener("DOMContentLoaded",renderTracking);
  renderTracking();
})();
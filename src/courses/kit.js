// Shared parts for the six courses: money words, small charts, sliders, and the maths behind the models.
// Lesson content is plain HTML text plus working models that draw straight into the page, so the player
// (Player.tsx) puts a step on the screen and then lets its model take over that piece.
// Every model reads and writes inside one element, the step on screen: setRoot() says which.
let root = document
export const setRoot = (el) => { root = el ?? document }
export const $ = (s, r = root) => r.querySelector(s)
export const $$ = (s, r = root) => [...r.querySelectorAll(s)]
/** Less movement: the phone's setting, or the app's own. */
export const still = () => matchMedia('(prefers-reduced-motion:reduce)').matches || document.documentElement.classList.contains('rm')

/* Money and motion */
export const money=(n,d=0)=>(n<0?'−':'')+'$'+Math.abs(n).toLocaleString('en-AU',{minimumFractionDigits:d,maximumFractionDigits:d});
export const COL=['#8ed081','#57b877','#ffc83d','#ffae52','#ff9d7a','#8fd0ea'];

/* A plot drawn at its real width */
export function plot(box,o){ // o: x0,x1,y0,y1, xt:[[v,label]], yt:[[v,label]], draw(g)
  const s=$('svg',box),W=s.clientWidth||340,H=s.clientHeight||270,L=o.left??46,R=o.right??14,T=14,B=28;
  const X=v=>L+(v-o.x0)/(o.x1-o.x0)*(W-L-R),Y=v=>H-B-(v-o.y0)/(o.y1-o.y0)*(H-T-B);
  s.setAttribute('viewBox',`0 0 ${W} ${H}`);
  s.innerHTML=o.yt.map(([v,l])=>`<line x1="${L}" x2="${W-R}" y1="${Y(v)}" y2="${Y(v)}" stroke="#fff" opacity=".14"/><text x="${L-8}" y="${Y(v)+4}" text-anchor="end">${l}</text>`).join('')
   +o.xt.map(([v,l],i)=>`<text x="${X(v)}" y="${H-7}" text-anchor="${i===0?'start':i===o.xt.length-1?'end':'middle'}">${l}</text>`).join('')+o.draw(X,Y);
  return {X,Y,inv:(px)=>o.x0+(px-L)/(W-L-R)*(o.x1-o.x0),invY:(py)=>o.y0+(H-B-py)/(H-T-B)*(o.y1-o.y0)};
}
export const line=(pts,c,w=3.5,x='')=>`<path d="M${pts.map(p=>p.map(n=>n.toFixed(1)).join(' ')).join('L')}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${x}/>`;
export const area=(top,bot,c)=>`<path d="M${[...top,...[...bot].reverse()].map(p=>p.map(n=>n.toFixed(1)).join(' ')).join('L')}Z" fill="${c}"/>`;
export const range=(id,label,min,max,step,v)=>`<label class="ctl" for="${id}"><span>${label}<b id="${id}-v"></b></span><input type="range" id="${id}" min="${min}" max="${max}" step="${step}" value="${v}"></label>`;
export const svg=(label)=>`<svg role="img" aria-label="${label}"></svg>`;
export const mission=(t)=>`<div class="mission" id="mission"><svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="none" stroke="#7a5a00" stroke-width="2"/></svg><div role="status"><b>Try this</b><br><span>${t}</span></div></div>`;
export function done(t){const m=$('#mission');if(!m||m.classList.contains('ok'))return;m.classList.add('ok');
  $('svg',m).innerHTML='<circle cx="12" cy="12" r="11" fill="#237a3c"/><path d="M7 12.500l3.300 3.300L17 9" fill="none" stroke="#fff" stroke-width="2.400" stroke-linecap="round" stroke-linejoin="round"/>';
  $('b',m).textContent='You found it';$('span',m).textContent=t;}
export const sweep=(fn)=>{if(still())return fn(1);const t0=performance.now(),mine=root;const f=t=>{if(root!==mine)return;const k=Math.max(0,Math.min(1,(t-t0)/1300));fn(1-(1-k)**3);if(k<1)requestAnimationFrame(f)};requestAnimationFrame(f)}; // stops when the learner moves on

/* The maths, kept apart from the drawing so it can be tested */
export const grow=(p,r,n)=>p*(1+r)**n;
export function parts(p,r,n,m){ // starting money, yearly rate, years, added each month (credited yearly)
  let put=p,simple=p*r*n,total=grow(p,r,n);
  for(let y=1;y<=n;y++){const c=m*12;put+=c;simple+=c*r*(n-y);total+=c*(1+r)**(n-y)}
  return {put,simple,extra:total-put-simple,total};
}
export const mixSwing=(a,b,w,c)=>Math.sqrt((w*a)**2+((1-w)*b)**2+2*w*(1-w)*a*b*c);
export const FLOW={cafe:Array(20).fill(1000),young:Array.from({length:20},(_,i)=>i<10?0:3000)};
export const pv=(f,r)=>f.reduce((s,c,i)=>s+c/(1+r)**(i+1),0);
export const [E1,E2]=(()=>{let s=20261;const r=()=>(s=(s*16807)%2147483647)/2147483647,n=()=>Math.sqrt(-2*Math.log(r()))*Math.cos(2*Math.PI*r());
  const norm=a=>{const m=a.reduce((x,y)=>x+y)/a.length;a=a.map(v=>v-m);const d=Math.sqrt(a.reduce((x,y)=>x+y*y,0)/a.length);return a.map(v=>v/d)};
  const a=norm(Array.from({length:40},n));let b=norm(Array.from({length:40},n));const k=a.reduce((x,v,i)=>x+v*b[i],0)/40;b=norm(b.map((v,i)=>v-k*a[i]));return [a,b]})();

/* Shared steps: a slider guess, dials, lines and bars */
export function twoBars(rows,max,fmt){const box=$('.plot');plot(box,{x0:0,x1:1,y0:0,y1:max,left:8,right:8,xt:[],yt:[[0,'']],draw(X,Y){const n=rows.length,w=(X(1)-X(0))/n;return rows.map(([t,v,c,dash],i)=>{const x=X(0)+i*w+w*.18,h=Y(0)-Y(v);return `<rect x="${x}" y="${Y(v)}" width="${w*.64}" height="${Math.max(h,1)}" rx="8" fill="${dash?'none':c}" stroke="${c}" stroke-width="${dash?2.5:0}" ${dash?'stroke-dasharray="6 6"':''}/><text x="${x+w*.32}" y="${Y(v)-10}" text-anchor="middle" style="fill:#fff;font-size:18px;font-weight:600">${fmt(v)}</text><text x="${x+w*.32}" y="${Y(0)+20}" text-anchor="middle">${t}</text>`}).join('')}})}
export function guessBars(ctx,o){ // a slider guess, then the real answer beside it. o: fmt,max,truth,left:[label,value],label,say
  let touched=false,k=0,ended=false;const g=$('#guess'),draw=()=>{const v=+g.value;$('#guess-v').textContent=touched?o.fmt(v):'Not set';
    twoBars([[...o.left,'#8fd0ea'],['Your guess',v,'#fff',1],...(k?[[o.label,o.truth*k,'#ffc83d']]:[])],o.max,n=>o.fmt===money?money(n,n%1&&n===o.left[1]?2:0):o.fmt(n%1?+n.toFixed(1):n))};
  g.oninput=()=>{touched=true;ctx.open();draw()};ctx.redraw=draw;draw();
  ctx.onNext=()=>{if(ended)return false;ended=true;g.closest('label').hidden=true;sweep(z=>{k=z;draw()});ctx.label('Take it apart');$('#msg').innerHTML=o.say(+g.value);return true};
}
export const figs=a=>$('#f').innerHTML=a.map(([t,v,k])=>`<div><b>${v}</b><span>${k?`<i style="background:${k}"></i>`:''}${t}</span></div>`).join('');
export function real(ctx){
  const draw=()=>{const f=$('#inf').value/100,r=$('#sav').value/100,n=+$('#yrs').value,b=1000*(1+r)**n,z=b/(1+f)**n;
    $('#inf-v').textContent=(f*100).toFixed(1)+'%';$('#sav-v').textContent=(r*100).toFixed(1)+'%';$('#yrs-v').textContent=n;
    figs([['Balance',money(Math.round(b)),'#8fd0ea'],['What it buys',money(Math.round(z)),'#ffc83d'],['Started with','$1,000']]);
    const hi=Math.max(b,z,1000)*1.1,st=[250,500,1000,2000,5000].find(x=>hi/x<=4.5)||5000,yt=[];for(let v=0;v<=hi;v+=st)yt.push([v,v<1000?'$'+v:'$'+v/1000+'k']);
    plot($('.plot'),{x0:0,x1:n,y0:0,y1:hi,xt:[[0,'Now'],[n,`${n} year${n>1?'s':''}`]],yt,draw(X,Y){const P=q=>Array.from({length:31},(_,i)=>[X(n*i/30),Y(1000*q**(n*i/30))]);return `<line x1="${X(0)}" x2="${X(n)}" y1="${Y(1000)}" y2="${Y(1000)}" stroke="#fff" stroke-width="1.500" stroke-dasharray="3 6" opacity=".7"/>`+line(P(1+r),'#8fd0ea',3)+line(P((1+r)/(1+f)),'#ffc83d',4.5)}});
    if(r>0&&z<999.5)done(`The balance grows to ${money(Math.round(b))}, but it only buys what ${money(Math.round(z))} buys today.`)};
  ['inf','sav','yrs'].forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}
export const pct=(n,d=0)=>(n<0?'−':'')+Math.abs(n).toFixed(d)+'%', usd=n=>money(n), plain=n=>String(n), yrs=n=>n+(n===1?' year':' years');

/* Short ways to build a lesson step */
export const Src=(...a)=>a.map(([t,u])=>`<a href="${u}">${t}</a>`).join(' · ')+'. Checked 25 December 2026.';
export const art=(inner,h=150)=>`<svg viewBox="0 0 340 ${h}" style="height:auto" aria-hidden="true">${inner}</svg>`;
export const Qn=(h,note,pic,body)=>({k:'The question',h,note,pic,body,next:'Make my guess'});
export const Guess=(h,label,[min,max,step,v],o)=>({k:'Your call',h,plot:'Bars comparing your guess with the answer',body:`<p id="msg">Set your guess.</p>${range('guess',label,min,max,step,v)}`,run:c=>guessBars(c,o),next:'Show me',gate:1});
export const Model=(h,plot,dials,task,run,win,small)=>({k:'Take it apart',h,plot,figs:'f',win,body:dials.map(d=>range(...d)).join('')+mission(task)+(small?`<p class="src">${small}</p>`:''),run,next:'Put it into words'});
export const near=(v,t,by,good,low,high)=>`${Math.abs(v-t)<=by?good:v<t?low:high}`;
export function dial(ctx,fmts,view){
  const ids=Object.keys(fmts),draw=()=>{const v={};ids.forEach(i=>{v[i]=+$('#'+i).value;$('#'+i+'-v').textContent=fmts[i](v[i])});view(v)};
  ids.forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}
export const tickStep=span=>{const p=10**Math.floor(Math.log10(span/4));return [1,2,2.5,5,10].map(m=>m*p).find(s=>span/s<=4.6)||10*p};
export const short=n=>(n<0?'−':'')+'$'+(Math.abs(n)>=1e6?+(Math.abs(n)/1e6).toFixed(1)+'m':Math.abs(n)>=1000?+(Math.abs(n)/1000).toFixed(1)+'k':+Math.abs(n).toFixed(2));
export function lines(o){
  const all=o.s.flatMap(z=>z[0]),lo=o.lo??Math.min(0,...all),hi=o.hi??Math.max(...all)*1.06,st=tickStep(hi-lo),yt=[],f=o.fmt||short;for(let v=Math.ceil(lo/st)*st;v<=hi+1e-9;v+=st)yt.push([v,f(+v.toFixed(6))]);
  plot($('.plot'),{x0:0,x1:1,y0:lo,y1:hi,left:52,xt:[[0,o.x[0]],[1,o.x[1]]],yt,draw(X,Y){const P=a=>a.map((v,i)=>[X(i/(a.length-1)),Y(v)]);
    return (o.band?area(P(o.band[0]),P(o.band[1]),'#8fd0ea44'):'')+(o.mark!=null?`<line x1="${X(0)}" x2="${X(1)}" y1="${Y(o.mark)}" y2="${Y(o.mark)}" stroke="#fff" stroke-width="1.500" stroke-dasharray="3 6" opacity=".7"/>`:'')+o.s.map(([a,c,w,x])=>line(P(a),c,w||4,x||'')).join('')}});
}
export function sbars(rows,lim,fmt){
  plot($('.plot'),{x0:0,x1:1,y0:-lim,y1:lim,left:8,right:8,xt:[],yt:[[0,'']],draw(X,Y){const n=rows.length,w=(X(1)-X(0))/n;return rows.map(([t,v,c],i)=>{const x=X(0)+i*w+w*.16,c1=Math.max(-lim,Math.min(lim,v)),y=Math.min(Y(c1),Y(0));
    return `<rect x="${x}" y="${y}" width="${w*.68}" height="${Math.max(2,Math.abs(Y(c1)-Y(0)))}" rx="6" fill="${c}"/><text x="${x+w*.34}" y="${v<0?Y(c1)+18:y-8}" text-anchor="middle" style="fill:#fff;font-size:15px;font-weight:600">${fmt(v)}</text><text x="${x+w*.34}" y="${v<0?Y(0)-8:Y(0)+18}" text-anchor="middle">${t}</text>`}).join('')}});
}
export const GOLD='#ffc83d',SKY='#8fd0ea',CORAL='#ff9d7a',LEAF='#8ed081',MOSS='#5f9c84';
export const tbl=t=>`<table><tr>${t[0].map(c=>`<th scope="col">${c}</th>`).join('')}</tr>${t.slice(1).map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</table>`;
export const PHI=z=>{const t=1/(1+.2316419*Math.abs(z)),p=Math.exp(-z*z/2)/Math.sqrt(2*Math.PI)*t*(.31938153+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));return z>0?1-p:p};
export const FW='https://www.fairwork.gov.au/',ATO='https://www.ato.gov.au/';

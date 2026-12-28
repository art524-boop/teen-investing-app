// Course 1, Money foundations. People, shops, funds and offers are made up unless a source is shown.
// The questions in each check and case are kept on the server with their answers (migration 080); this file
// has everything up to them. The practice steps here (a guess, a tap, a case) are never scored.
/* oxlint-disable no-unused-vars -- every picture and sum is handed the same state, whether or not it uses it */
import { $, real, grow, plot, area, line, money, sweep, parts, done, figs, twoBars, range, guessBars, mission } from './kit.js'

/* The working models for this course. */
const AGES=Array.from({length:26},(_,i)=>15+i*2);
function drawGuess(ctx){
  const box=$('.plot'),g=Array(26).fill(null);g[0]=1000;let shown=0,map,last=null,ended=false;
  const real=AGES.map(a=>grow(1000,.06,a-15));
  const paint=()=>{map=plot(box,{x0:15,x1:65,y0:0,y1:24000,xt:[[15,'Age 15'],[40,'40'],[65,'65']],yt:[[0,'$0'],[8000,'$8k'],[16000,'$16k'],[24000,'$24k']],draw(X,Y){
    const mine=g.map((v,i)=>v==null?null:[X(AGES[i]),Y(v)]).filter(Boolean);let o='';
    if(shown){const n=shown*50,p=[];for(let y=0;y<=n;y+=.5)p.push([X(15+y),Y(grow(1000,.06,y))]);o+=area(p,[[p[0][0],Y(0)],[p[p.length-1][0],Y(0)]],'#ffc83d30')+line(p,'#ffc83d',4.5);if(shown===1)o+=`<text x="${X(63)-6}" y="${Y(18420)-12}" text-anchor="end" style="fill:#ffc83d;font-weight:600;font-size:16px">${money(18420)}</text>`}
    if(mine.length>1)o+=line(mine,'#fff',3.5,shown?'stroke-dasharray="2 8"':'');
    o+=`<circle cx="${X(15)}" cy="${Y(1000)}" r="7" fill="#fff"/>`;
    if(mine.length===1)o+=`<text x="${X(15)+16}" y="${Y(1000)-14}" style="fill:#fff">Drag from here</text>`;return o}})};
  const ready=()=>{if(g[25]!=null){ctx.open();$('#guess').value=g[25];$('#guess-v').textContent=money(+$('#guess').value)}};
  const s=$('svg',box);
  const at=e=>{const r=s.getBoundingClientRect(),i=Math.max(1,Math.min(25,Math.round((map.inv(e.clientX-r.left)-15)/2))),v=Math.max(0,Math.min(24000,map.invY(e.clientY-r.top)));
    const from=last??{i:Math.max(0,i-1),v:g[Math.max(0,i-1)]??1000};let a=from.i;if(last==null){for(let k=1;k<i;k++)if(g[k]==null)g[k]=1000+(v-1000)*k/i}
    const n=Math.abs(i-a)||1;for(let k=1;k<=n;k++){const j=a+Math.sign(i-a)*k;if(j>0)g[j]=from.v+(v-from.v)*k/n}g[i]=v;last={i,v};paint();ready()};
  s.onpointerdown=e=>{if(ended)return;s.setPointerCapture(e.pointerId);last=null;at(e)};s.onpointermove=e=>{if(!ended&&s.hasPointerCapture(e.pointerId))at(e)};
  $('#guess-v').textContent='Not set';
  $('#guess').oninput=e=>{if(ended)return;const v=+e.target.value;AGES.forEach((a,i)=>g[i]=1000+(v-1000)*i/25);$('#guess-v').textContent=money(v);paint();ctx.open()};
  ctx.redraw=paint;paint();
  ctx.onNext=()=>{if(ended)return false;ended=true;box.classList.remove('draw');$('#guess').closest('label').hidden=true;const v=Math.round(g[25]/10)*10,d=real[25]-v;
    sweep(k=>{shown=k;paint()});ctx.label('Take it apart');
    $('#msg').innerHTML=`<b style="font-size:20px">${Math.abs(d)<1500?'Superb guess.':d>0?`You said ${money(v)}. It’s ${money(18420)}.`:`You went over. You said ${money(v)}, it’s ${money(18420)}.`}</b><br>${d>1500?'Most people draw something close to a straight line. The real one barely moves for 20 years, then runs away.':'Look at the shape, not just the end: more than half of the growth lands in the last 12 years.'}`;return true};
}
function layers(ctx){
  const c=['#5f9c84','#8fd0ea','#ffc83d'],draw=()=>{const n=+$('#yrs').value,r=$('#rate').value/100,m=+$('#add').value,p=parts(1000,r,n,m),max=p.total*1.08;
    $('#yrs-v').textContent=n;$('#rate-v').textContent=(+$('#rate').value).toFixed(1)+'%';$('#add-v').textContent=money(m);
    $('#f').innerHTML=[['Put in',p.put,c[0]],['Growth on that',p.simple,c[1]],['Growth on growth',p.extra,c[2]]].map(([t,v,k])=>`<div><b>${money(Math.round(v))}</b><span><i style="background:${k}"></i>${t}</span></div>`).join('');
    const nice=[100,200,500,1000,2000,5000,10000,20000,50000,100000].find(s=>max/s<=4.5)||100000,yt=[];for(let v=0;v<=max;v+=nice)yt.push([v,v<1000&&v||!v?'$'+v:'$'+v/1000+'k']);
    plot($('.plot'),{x0:0,x1:n,y0:0,y1:max,xt:[[0,'Now'],[n,`${n} year${n>1?'s':''}`]],yt,draw(X,Y){const q=Array.from({length:n+1},(_,i)=>[i,parts(1000,r,i,m)]),b=q.map(([i])=>[X(i),Y(0)]),a1=q.map(([i,z])=>[X(i),Y(z.put)]),a2=q.map(([i,z])=>[X(i),Y(z.put+z.simple)]),a3=q.map(([i,z])=>[X(i),Y(z.total)]);return area(a1,b,c[0])+area(a2,a1,c[1])+area(a3,a2,c[2])}});
    if(p.extra>p.put)done(m===0&&r===.06?`It took ${n} years at 6%. No extra money, only time.`:'Try to do it again by changing only the years. Time is the lever that does the most.')};
  ['yrs','rate','add'].forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}
function budget(ctx){
  const draw=()=>{const s=+$('#sv').value,e=+$('#eat').value,m=+$('#sub').value,free=80-18-s-e-m*12/52;
    $('#sv-v').textContent=money(s);$('#eat-v').textContent=money(e);$('#sub-v').textContent=money(m);
    figs([['Saved',money(s*52),'#ffc83d'],['Eating out',money(e*52),'#ff9d7a'],[free<0?'Short each week':'Free each week',money(Math.abs(Math.round(free)))]]);
    twoBars([['Fixed',936,'#5f9c84'],['Eating',e*52,'#ff9d7a'],['Subs',m*12,'#8fd0ea'],['Saved',s*52,'#ffc83d'],['Free',Math.max(0,Math.round(free*52)),'#fff']],3000,n=>'$'+(n>=1000?(n/1000).toFixed(1)+'k':n));
    if(s*52>=1500&&free>=15)done('Mia still eats out. The saving just goes first, and the rest fits around it.')};
  ['sv','eat','sub'].forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}
function payoff(owe,rate,pay,cap=180){let b=owe,m=0,paid=0;const a=[b];while(b>0&&m<cap){const d=b*(1+rate/12),p=Math.min(pay,d);b=d-p;if(b<.005)b=0;paid+=p;m++;a.push(b)}return {months:m,paid,owes:a,never:b>0}}
function melt(ctx){
  const draw=()=>{const p=+$('#pay').value,r=$('#rate').value/100,z=payoff(1200,r,p),y=z.months/12;
    $('#pay-v').textContent=money(p);$('#rate-v').textContent=$('#rate').value+'%';
    figs([['Until it’s gone',z.never?(p<=1200*r/12+.001?'Never':'15+ years'):z.months<24?z.months+' months':y.toFixed(1)+' years'],['Paid in total',z.never?'No end':money(Math.round(z.paid)),'#ff9d7a'],['Of that, interest',z.never?'No end':money(Math.round(z.paid-1200))]]);
    const n=Math.max(12,z.never?120:z.months),hi=Math.max(1300,...z.owes.slice(0,n+1)),st=hi>6000?4000:hi>2500?1000:400,yt=[];for(let v=0;v<=hi;v+=st)yt.push([v,v<1000?'$'+v:'$'+v/1000+'k']);
    plot($('.plot'),{x0:0,x1:n,y0:0,y1:hi,xt:[[0,'Now'],[n,n<24?n+' months':(n/12).toFixed(n%12?1:0)+' years']],yt,draw(X,Y){const q=z.owes.slice(0,n+1).map((v,i)=>[X(i),Y(v)]);return area(q,[[q[0][0],Y(0)],[q[q.length-1][0],Y(0)]],'#ff9d7a55')+line(q,'#ff9d7a',4)}});
    if(!z.never&&z.months<=12&&r>=.2)done(`${money(p)} a month: gone in ${z.months} months, and only ${money(Math.round(z.paid-1200))} of interest.`)};
  ['pay','rate'].forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}
function sale(ctx){
  const draw=()=>{const a=+$('#d1').value,b=+$('#d2').value,f=+$('#fee').value,x=100-a,y=x*(1-b/100),z=y+f;
    $('#d1-v').textContent=a+'%';$('#d2-v').textContent=b+'%';$('#fee-v').textContent=money(f);
    figs([['You pay',money(z,2),'#ffc83d'],['Signs add up to',a+b+'%'],['Really off',(z>100?'−':'')+Math.abs(Math.round(100-z))+'%']]);
    twoBars([['Tag',100,'#5f9c84'],['After first',x,'#8fd0ea'],['After extra',y,'#8ed081'],['You pay',z,'#ffc83d']],122,n=>money(n,n%1?2:0));
    if(a+b>=50&&z>60)done(`The signs add to ${a+b}%. What you pay is only ${Math.round(100-z)}% less.`)};
  ['d1','d2','fee'].forEach(i=>$('#'+i).oninput=draw);ctx.redraw=draw;draw();
}

/** Pictures for the opening question of each lesson. */
export const PIC = {
  q4: `<svg viewBox="0 0 340 150" style="height:auto" aria-hidden="true">${[['#8fd0ea',88],['#ff9d7a',66],['#8ed081',40]].map(([c,h],i)=>`<rect x="${14+i*46}" y="${134-h}" width="36" height="${h}" rx="7" fill="${c}"/>`).join('')}${Array.from({length:46},(_,i)=>`<circle cx="${172+(i%12)*13.6}" cy="${50+Math.floor(i/12)*24+(i*37%9)}" r="${3+(i*7%4)}" fill="#ffc83d" opacity="${.95-(i%5)*.14}"/>`).join('')}<path d="M8 135h324" stroke="#fff" opacity=".3" stroke-width="2"/><text x="250" y="30" text-anchor="middle" style="fill:#fff;font-size:15px">Everything else</text></svg>`,
  q1: `<svg viewBox="0 0 340 190" style="height:auto" aria-hidden="true"><path d="M20 168C150 164 238 140 312 26" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="2 9" stroke-linecap="round" opacity=".55"/><path d="M20 170H320" stroke="#fff" opacity=".2"/><circle cx="20" cy="168" r="9" fill="#ffc83d"/><text x="36" y="154" style="fill:#fff;font-size:17px;font-weight:600">$1,000</text><circle cx="312" cy="26" r="17" fill="#ffc83d"/><text x="312" y="33" text-anchor="middle" style="fill:#113a2c;font-size:19px;font-weight:700">?</text><text x="20" y="187">Age 15</text><text x="320" y="187" text-anchor="end">Age 65</text></svg>`,
  q5: `<svg viewBox="0 0 340 150" style="height:auto" aria-hidden="true"><g><rect x="10" y="34" width="150" height="74" rx="10" fill="#8ed081"/><circle cx="85" cy="71" r="23" fill="#113a2c"/><text x="85" y="78" text-anchor="middle" style="fill:#fff;font-size:18px;font-weight:700">$100</text></g><path d="M176 71h30m-9-9 9 9-9 9" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" opacity=".7"/><rect x="224" y="44" width="106" height="54" rx="8" fill="none" stroke="#fff" stroke-dasharray="5 6" stroke-width="2" opacity=".6"/><rect x="224" y="44" width="106" height="54" rx="8" fill="#ffc83d" opacity=".22"/><text x="277" y="82" text-anchor="middle" style="fill:#ffc83d;font-size:32px;font-weight:700">?</text><text x="85" y="136" text-anchor="middle">Today</text><text x="277" y="136" text-anchor="middle">In 20 years</text></svg>`,
  q6: `<svg viewBox="0 0 340 156" style="height:auto" aria-hidden="true"><rect x="22" y="22" width="150" height="96" rx="9" fill="#dfeae4"/><rect x="31" y="31" width="132" height="78" rx="4" fill="#1b5240"/><path d="M6 118h182l-12 14H18z" fill="#b9cbc1"/><path d="M52 90l22-24 18 14 30-32" fill="none" stroke="#ffc83d" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><g transform="rotate(-9 262 76)"><rect x="204" y="42" width="116" height="72" rx="10" fill="#ff9d7a"/><path d="M204 60h116v14H204z" fill="#113a2c"/><rect x="216" y="86" width="40" height="8" rx="4" fill="#fff" opacity=".85"/></g></svg>`,
  q7: `<svg viewBox="0 0 340 150" style="height:auto" aria-hidden="true"><g transform="rotate(-7 116 78)"><path d="M34 40h140l34 36-34 36H34a8 8 0 0 1-8-8V48a8 8 0 0 1 8-8z" fill="#ffc83d"/><circle cx="184" cy="76" r="7" fill="#113a2c"/><text x="98" y="70" text-anchor="middle" style="fill:#113a2c;font-size:15px;font-weight:600">UP TO</text><text x="98" y="98" text-anchor="middle" style="fill:#113a2c;font-size:27px;font-weight:700">50% OFF</text></g><text x="278" y="94" text-anchor="middle" style="fill:#ff9d7a;font-size:62px;font-weight:700">?</text></svg>`,
}

export default {
where: {title:'Where your money goes',course:0,mins:10,blurb:'Small things, multiplied by 52',steps:[
 {k:'The question',h:'Mia earns $80 a week and never buys anything big. Where did $4,160 go?',
  note:'That’s what $80 a week adds up to in a year.',pic:'q4',
  body:`<p>Mia can name about $1,500 of it. The rest isn’t lost or stolen. It went out in amounts too small to remember.</p><p>You’ll find it, then build a plan that still leaves room for fun.</p>`,next:'Make my guess'},
 {k:'Your call',h:'Three bubble teas a week, $7.50 each. What’s that in a year?',plot:'Bars comparing your guess with the real yearly cost',
  body:`<p id="msg">No calculator. Go with your gut.</p>${range('guess','In a year',0,2000,50,300)}`,run:c=>guessBars(c,{fmt:money,max:2200,truth:1170,left:['One week',22.5],label:'Real year',say:v=>`<b style="font-size:20px">It’s $1,170.</b><br>${Math.abs(v-1170)<150?'Great estimate.':v<1170?`You said ${money(v)}. Most small costs feel like their weekly price, not their yearly one.`:`You said ${money(v)}, a bit over. Better to be surprised that way round.`} 3 × $7.50 = $22.50 a week, and $22.50 × 52 = $1,170. That isn’t a reason to stop. It’s a price tag you can now read.`}),next:'Show me',gate:1},
 {k:'Take it apart',h:'One year of Mia’s money',plot:'Bars showing where a year of money goes',figs:'f',
  body:`${range('sv','Saved on payday, a week',0,50,1,5)}${range('eat','Eating out, a week',0,50,1,30)}${range('sub','Subscriptions, a month',0,60,5,40)}${mission('Save $1,500 in the year and still leave $15 a week free.')}<p class="src">Phone and bus are fixed at $18 a week.</p>`,run:budget,next:'Put it into words'},
 {k:'The idea',h:'Order matters more than willpower',
  table:[['Plan','What happens first','Left by Sunday'],['Spend, then save','Fun','Usually nothing'],['Save, then spend','$29 moves on payday','Whatever’s left is free to spend']],
  body:`<p>The second plan is called <b>paying yourself first</b>. The saving happens before you can feel it missing, and you don’t need to track every dollar after that.</p><h3>Fixed and variable</h3><p>A <b>fixed</b> cost is the same each time, like a phone plan. A <b>variable</b> cost moves with your choices, like eating out. Variable costs are quicker to change. Fixed ones are harder to change, but you only have to do it once.</p><h3>Put everything on one clock</h3><div class="eq">weekly × 52 &nbsp;·&nbsp; monthly × 12</div><p>$10 a week sounds smaller than $40 a month. It’s $520 a year against $480.</p><h3>What a budget can’t do</h3><p>It can’t fix an income that’s too small for the basics. Then the honest answers are earning more, sharing a cost or asking for help, not trying harder.</p>`,next:'Use it on a real choice'},
 {k:'The case',h:'Mia wants $360 for a school trip in 12 weeks',
  table:[['What Mia could cut','Each','In 12 weeks'],['Bubble tea, 3 to 1 a week','$15 a week','$180'],['A streaming plan','$12 a month','About $36'],['Lunch out on Fridays','$14 a week','$168']],
  body:`<p style="margin-bottom:14px">Mia saves nothing now. Which plan gets there?</p>`,
  choice:{o:['Cut the streaming plan and hope','Fewer teas and no Friday lunch out, $29 moved every payday','Decide each Sunday what can be spared','Cut everything fun for 12 weeks'],a:1,why:['$36 is a tenth of the way. Cutting one small thing feels like action, so check the sum first.','$180 + $168 = $348, which is $29 a week. It’s $12 short, about one week’s tea. Mia can see that today, with 12 weeks to fix it.','“What’s left on Sunday” has been $0 so far. The plan needs the money moved before the week starts.','The sum works on paper. Plans with no fun in them tend to break in week three, and then nothing is saved.']},next:'Study before the check'},
 {notes:{mins:3,points:['Turn every cost into a year before you judge it.','Pay yourself first: move the saving on payday.','Fixed costs repeat by themselves. Variable costs follow your choices.','Every dollar spent on one thing can’t be spent on another. That’s its opportunity cost.','A plan with no room for fun is a plan that breaks.'],
  words:[['Income','Money coming in: wages, pocket money, gifts.'],['Fixed cost','The same amount each time, like a bus pass.'],['Variable cost','Changes with what you do, like snacks.'],['Opportunity cost','The best thing you give up when you choose something else.'],['Pay yourself first','Saving happens on payday, before spending starts.']],
  worked:['Arlo earns $120 a week. Fixed costs are $35 a week, and a $26-a-month app. Arlo wants to save $2,000 in a year. What’s left to spend each week?','Saving per week: $2,000 ÷ 52 = $38.46. Call it $39.','App per week: $26 × 12 = $312 a year, and $312 ÷ 52 = $6.','Take them all away: $120 − $35 − $6 − $39 = $40.','Check: is $40 a week liveable? If not, change the goal or the date now, not in month five.'],
  traps:[['A month is four weeks','It’s a bit more. 52 ÷ 12 is 4.33 weeks, so $10 a week is about $43 a month.'],['Only big things matter','Often the big things are planned. The small ones are the leak.']]}},
 {end:'Ask a parent: which bill in our house has quietly gone up the most? Work out together what it costs in a year.'}]},

curve: {title:'The curve nobody guesses',course:0,mins:12,blurb:'Why time beats almost everything else',steps:[
 {k:'The question',h:'You put away $1,000 at 15 and never touch it. What is it at 65?',
  note:'Say it grows 6% every year. No more money goes in.',pic:'q1',
  body:`<p>Most people guess far too low, adults included. The reason is worth more than the answer.</p><p>In this lesson you’ll guess first, then take the curve apart, then use it on a debt.</p>`,next:'Make my guess'},
 {k:'Your call',h:'Draw the path from 15 to 65',cls:'draw',plot:'Chart to draw your guess on, from age 15 to 65',
  body:`<p id="msg">Start at $1,000 on the left and drag across with your finger. Or set where it ends:</p>${range('guess','My guess at 65',1000,24000,500,1000)}`,run:drawGuess,next:'Show me the real one',gate:1},
 {k:'Take it apart',h:'Three layers, one of them sneaky',plot:'Stacked chart of money put in, growth on that money, and growth on growth',figs:'f',
  body:`${range('yrs','Years',1,50,1,10)}${range('rate','Growth a year',0,10,.5,6)}${range('add','Added each month',0,100,10,0)}${mission('Make the gold layer bigger than all the money put in.')}`,run:layers,next:'Why does it bend?'},
 {k:'The idea',h:'Each year grows last year’s growth too',
  table:[['Year','Starts at','6% of that','Ends at'],['1','$1,000.00','$60.00','$1,060.00'],['2','$1,060.00','$63.60','$1,123.60'],['3','$1,123.60','$67.42','$1,191.02'],['50','$17,377.50','$1,042.65','$18,420.15']],
  body:`<p>The rate never changed. The amount it works on did. By year 50 a single year adds more than the whole $1,000 you began with.</p><div class="eq">end = start × (1 + rate)<sup>years</sup></div><p>Time sits up in the power. That’s why ten extra years can matter more than extra dollars.</p><h3>A shortcut worth keeping</h3><p>72 ÷ the rate is roughly the years to double. At 6%, about 12 years. In 50 years that’s just over four doublings: 1, 2, 4, 8, 16.</p><h3>What the smooth curve hides</h3><p>No investment grows 6% every single year. Some years fall, sometimes by a lot, and prices rise along the way, so $18,420 will buy less then than now. The curve is a model, not a promise.</p>`,next:'Use it on something real'},
 {k:'The case',h:'Sam has $1,000 saved and owes $1,000',
  table:[['','Rate a year','After 1 year'],['Savings','4%','$1,040'],['Card debt','20%','−$1,200']],
  body:`<p style="margin-bottom:14px">Sam is made up, but the maths isn’t. If Sam makes no other payments, which leaves Sam better off in a year?</p>`,
  choice:{o:['Keep the savings and the debt','Use the savings to clear the debt','It comes out the same'],a:1,why:['Keeping both ends at $1,040 − $1,200 = −$160. The debt’s curve is steeper than the savings’ curve.','Clearing it ends at $0. Keeping both ends at −$160. Leave that debt alone for 10 years and it passes $6,000. Compounding doesn’t care whose side it’s on. (Real people also keep some money back for emergencies.)','They start equal, but 20% on the debt outruns 4% on the savings. After a year Sam would be $160 behind.']},next:'Check what I know'},
 {notes:{mins:3,points:['Compound growth means last year’s growth earns growth too, so the line bends upward.','Three things set the result: the amount, the rate and the time. Time sits in the power, so it does the most.','It works on debts exactly as it works on savings.','A smooth curve is a model. Real investments have falling years, and prices rise along the way.'],
  words:[['Principal','The money you start with, before any growth.'],['Rate','How much is added each year, as a percentage of what is there.'],['Compounding','Growth being added to the pile, then growing itself.'],['Rule of 72','72 ÷ the rate is about the number of years to double.']],
  worked:['$2,000 grows 5% a year for 3 years. What is it?','Turn the rate into a multiplier: 1 + 0.05 = 1.05.','Use it once a year: 1.05 × 1.05 × 1.05 = 1.157625.','Multiply: $2,000 × 1.157625 = $2,315.25.','Check: without compounding it is 3 × $100 = $300. We got $315.25, a bit more. That fits.'],
  traps:[['5% for 3 years is 15%','It is 15.8%, because each year works on a bigger amount.'],['A higher rate always wins','Over long stretches an early start often beats it. Work it out.']]}},
 {end:'Ask a parent: what is one thing you wish you’d started ten years earlier? Then work out what $10 a month would have become.'}]},

firstpay: {kind:'scenario',title:'Twelve weeks to a laptop',course:0,mins:7,blurb:'Your first job, a goal, and life getting in the way',
 intro:'You’ve just started a casual job. After phone and bus you have $100 a week. You want a $600 laptop before term starts, 12 weeks from now.',
 start:{saved:0,rate:0,price:600},
 meters:s=>[s.saved<0?['You owe',money(-s.saved)]:['Saved',money(s.saved)],['Going in each week',money(s.rate)]],bar:s=>[s.saved,s.price,'to the laptop'],
 scenes:[
  {when:'Week 1',h:'First payday. What’s the plan?',t:()=>'$100 lands in your account. You’ve got four weeks before anything big comes up.',
   o:[{t:'Move $60 to savings every payday',f:s=>{s.saved+=240;s.rate=60},say:'Four weeks later there’s $240. You stopped noticing it leave by the second week.'},
      {t:'Save whatever’s left on Sunday',f:s=>{s.saved+=80;s.rate=20},say:'$40 left the first week, then $25, $15 and $0. That’s $80. The week always finds something to buy.'},
      {t:'Save all of it. No fun until I’ve got it',f:s=>{s.saved+=200;s.rate=40},say:'$200 in two weeks! Then you miss two birthdays, crack, and take $80 back. You settle at $40 a week. Still, $200 after four.'}]},
  {when:'Week 5',h:'Your best friends have a spare concert ticket',t:s=>`It’s $110, and it’s this Saturday. You have ${money(s.saved)} saved.`,
   o:[{t:'Go, and pay from savings',ok:s=>s.saved>=110,f:s=>{s.saved-=110},say:'Great night. $110 out of the laptop. Worth it? That’s a real answer, as long as you knew the price.'},
      {t:'Go, and ask for an extra shift to cover most of it',f:s=>{s.saved-=25},say:'The extra shift brings in $85. You go, you’re tired, and it costs the plan only $25.'},
      {t:'Skip it',f:s=>{},say:'The savings don’t move. You do watch the clips on Sunday, and that’s a cost as well. It just isn’t in dollars.'}],after:3},
  {when:'Week 8',h:'Your phone screen cracks',t:s=>`The shop at the centre wants $140 today. You need it for work rosters. You’ve got ${money(s.saved)}.`,
   o:[{t:'Pay the $140 now',ok:s=>s.saved>=140,f:s=>{s.saved-=140},say:'Fixed in an hour. Quick has a price, and today you didn’t find out what it was.'},
      {t:'Get two more quotes first',f:s=>{s.saved-=90},say:'The second place says $115, the third says $90. Two calls saved $50. That’s good pay for ten minutes.'},
      {t:'Pay in 4: $35 every two weeks',f:s=>{s.saved-=150},say:'It felt like $35. Then one payment hit an empty account and cost a $10 late fee. You paid $150, in pieces small enough not to notice.'}],after:3},
  {when:'Week 11',h:'A shop has the same laptop refurbished',t:s=>`It’s $480 with a 12-month warranty. New is still $600. Two paydays to go, and you have ${money(s.saved)}.`,
   o:[{t:'Check the warranty and battery, then go for the $480 one',f:s=>{s.price=480;s.refurb=1},say:'You ask for the warranty in writing and test the battery. It’s the same model, one year older.'},
      {t:'Hold out for the new one',f:s=>{},say:'New matters to you, and that’s allowed. The goal stays at $600.'}],after:2}],
 end(s){const d=s.saved-s.price,got=d>=0,w=Math.ceil(-d/s.rate);
  return {got,h:got?'Laptop day':w<=3?'So close':'Not this term',
   t:got?`You pay ${money(s.price)} and walk out with ${money(d)} still saved. No debt, no payments next month.`:`You’re ${money(-d)} short. At ${money(s.rate)} a week that’s ${w} more week${w>1?'s':''}. Nothing’s lost: the plan is just longer than you hoped.`,
   why:'The weekly habit in week 1 moved the result more than any single treat did. Go back and change just that one choice to see how much.'}}},

inflation: {title:'The quiet thief: inflation',course:0,mins:10,blurb:'How $100 can shrink without anyone touching it',steps:[
 {k:'The question',h:'You hide $100 in a drawer for 20 years. What can it buy when you find it?',
  note:'Say prices rise 3% every year.',pic:'q5',
  body:`<p>Nobody took a cent. It’s the same $100 note. But the things you wanted have moved.</p><p>You’ll measure how far, then find out when a savings account is really losing.</p>`,next:'Make my guess'},
 {k:'Your call',h:'It buys what how much buys today?',plot:'Bars comparing $100 today with your guess of its buying power in 20 years',
  body:`<p id="msg">Set your guess.</p>${range('guess','Buys what this buys today',0,100,1,90)}`,run:c=>guessBars(c,{fmt:money,max:112,truth:55.37,left:['Today',100],label:'In 20 years',say:v=>`<b style="font-size:20px">About $55 worth.</b><br>${Math.abs(v-55)<6?'Very sharp.':v>55?`You said ${money(v)}. It loses almost half, and never by enough in one year to notice.`:`You said ${money(v)}. Not quite that bad, though close to half is gone.`} It isn’t $40, which is what 20 × 3% taken off would give. Prices compound too, so it’s $100 ÷ 1.03²⁰.`}),next:'Show me',gate:1},
 {k:'Take it apart',h:'What it says, and what it buys',plot:'Two lines: the savings balance in dollars, and what that balance can buy',figs:'f',
  body:`${range('inf','Prices rise a year',0,8,.5,3)}${range('sav','Savings pay a year',0,8,.5,5)}${range('yrs','Years',1,30,1,15)}${mission('Find savings that pay interest and still go backwards.')}`,run:real,next:'Put it into words'},
 {k:'The idea',h:'Two numbers for every balance',
  table:[['Savings pay','Prices rise','Really growing by'],['5%','3%','About +2%'],['3%','3%','0%'],['1%','3%','About −2%']],
  body:`<p>The number on the screen is the <b>nominal</b> value. What it can buy is the <b>real</b> value. Only the second one feeds you.</p><div class="eq">real growth ≈ interest − inflation</div><p>The exact version divides: 1.05 ÷ 1.03 = 1.0194, so 1.94%, close to the quick 2%.</p><h3>How it’s measured</h3><p>The Australian Bureau of Statistics prices a big <b>basket</b> of things households buy and tracks its cost. That’s the Consumer Price Index, or CPI. It’s an average, so your own inflation can be higher or lower.</p><h3>Is it always bad?</h3><p>A little is normal. The Reserve Bank aims for 2 to 3% a year. It’s when prices jump, or wages don’t follow, that people get squeezed.</p><p class="src">How CPI is measured: <a href="https://www.rba.gov.au/education/resources/explainers/inflation-and-its-measurement.html">Reserve Bank</a>. Target: <a href="https://www.rba.gov.au/education/resources/explainers/what-is-monetary-policy.html">Reserve Bank</a>. Checked 25 December 2026.</p>`,next:'Look at a real year'},
 {k:'The case',h:'Australia, year to October 2026',
  bars:[['Electricity',25.2],['Transport',10.6],['Housing, in total',6.4],['All prices, on average',4.9],['Rents',3.5]],
  body:`<p>Electricity is part of housing, and its jump partly came from government rebates ending. Kai’s pay went up 3% over the same year.</p><p style="margin-bottom:14px">Is Kai better off?</p>`,
  choice:{o:['Yes, the pay went up','No, down about 1.8% in what it buys, if Kai spends like the average','No, down 25%','Yes, by 3% minus tax'],a:1,why:['More dollars, less shopping. That’s the difference between nominal and real.','1.03 ÷ 1.049 = 0.982, so the pay buys about 1.8% less. If Kai lives at home and pays no power bill, Kai’s own number could be better than average.','25.2% is one item. It only counts for the share of spending that goes on electricity.','Tax matters, but first the rise has to beat prices. 3% doesn’t beat 4.9%.'],
  src:'Figures from the Bureau of Statistics release for October 2026, as reported by <a href="https://www.commbank.com.au/articles/newsroom/2026/11/october-2026-cpi-inflation-fuel-prices.html">CommBank Newsroom</a> and <a href="https://www.abc.net.au/news/2026-11-25/abs-october-cpi-inflation-rises-year-/107424668">ABC News, 25 November 2026</a>. Kai is made up.'},next:'Study before the check'},
 {notes:{mins:3,points:['Inflation is prices in general rising over time.','A balance has two values: nominal, the number, and real, what it buys.','Real growth is roughly interest minus inflation.','CPI is the average for a big basket. Your own basket is different.','Cash in a drawer has a cost. You just never get a bill for it.'],
  words:[['Inflation','How fast prices in general are rising, usually per year.'],['Nominal','In plain dollars, ignoring price rises.'],['Real','After allowing for price rises: what it can buy.'],['CPI','Consumer Price Index, the main measure of inflation in Australia.'],['Purchasing power','How much your money can actually buy.']],
  worked:['You have $1,000 earning 4%. Prices rise 6%. After a year, what’s it worth in today’s money?','The balance: $1,000 × 1.04 = $1,040.','Undo the price rise: $1,040 ÷ 1.06 = $981.13.','So you have $40 more and can buy about $19 less.','Check with the shortcut: 4% − 6% = −2%, or about −$20. Close enough to trust.'],
  traps:[['3% for 20 years takes off 60%','It takes off about 45%. Divide by 1.03 twenty times, don’t subtract.'],['If inflation falls, prices fall','Usually not. Inflation falling from 5% to 3% means prices still rise, only slower.']]}},
 {end:'Ask a parent: what did a hot chip lunch, a bus fare or a movie cost when you were my age? Work out the yearly rise together.'}]},

debt: {title:'Debt, the same curve in reverse',course:0,mins:11,blurb:'Why the smallest payment is the most expensive',steps:[
 {k:'The question',h:'A $1,200 laptop goes on a card at 20%. You pay $25 a month. When is it yours?',
  note:'No other spending, and never a late payment.',pic:'q6',
  body:`<p>$1,200 ÷ $25 is 48, so four years, right? That would be true if borrowing were free.</p><p>You’ll see where each $25 really goes, then find the payment that breaks the trap.</p>`,next:'Make my guess'},
 {k:'Your call',h:'How many years until it’s paid off?',plot:'Bars comparing four years, your guess and the real time',
  body:`<p id="msg">Set your guess.</p>${range('guess','Paid off in',1,15,.5,4)}`,run:c=>guessBars(c,{fmt:n=>(n%1?n.toFixed(1):n)+' yrs',max:17,truth:8.2,left:['If free',4],label:'Really',say:v=>`<b style="font-size:20px">Just over 8 years.</b><br>${Math.abs(v-8.2)<=1?'Excellent guess.':`You said ${v} years.`} In the first month $20 of your $25 is interest. Only $5 comes off the laptop. By the end you’ve paid about $2,434 for a $1,200 laptop.`}),next:'Show me',gate:1},
 {k:'Take it apart',h:'Watch the debt melt, or not',plot:'What is still owed, month by month',figs:'f',
  body:`${range('pay','Paid each month',15,200,5,25)}${range('rate','Interest a year',0,29,1,20)}${mission('Clear it within a year at 20%.')}<p class="src">Starts at $1,200. Now try $20 or less at 20%, and watch what happens.</p>`,run:melt,next:'Put it into words'},
 {k:'The idea',h:'Interest eats first',
  table:[['Month','Owed','Interest','Comes off'],['1','$1,200.00','$20.00','$5.00'],['2','$1,195.00','$19.92','$5.08'],['3','$1,189.92','$19.83','$5.17']],
  body:`<p>20% a year is about 1.67% a month. Each payment covers the interest first, and only what’s left shrinks the debt. Next month’s interest is worked out on what remains.</p><p>That’s why doubling the payment does far more than halve the time. $50 a month clears it in about 2 and a half years, not 4.</p><h3>Compare loans on one number</h3><p>Look at the <b>total you’ll pay</b>, fees included. A small monthly payment often just means more months.</p><h3>Is all debt bad?</h3><p>No. Borrowing can make sense when the thing lasts longer than the loan, or helps you earn, and the payments fit even in a bad month. A laptop for study might. Takeaway from March, still being paid off in August, doesn’t.</p>`,next:'Read an offer'},
 {k:'The case',h:'“12 months interest free!”',
  table:[['The offer',''],['Laptop','$1,200'],['Interest for 12 months','$0'],['Smallest payment allowed','$40 a month'],['Interest after that','29% a year']],
  body:`<p style="margin-bottom:14px">Tess can afford $100 a month. The store sets up $40 a month and says “easy”. What should Tess notice?</p>`,
  choice:{o:['Nothing, it’s free','$40 a month leaves $720 owing when the 29% starts. $100 a month clears it in time','It’s a scam','Interest-free deals always cost more'],a:1,why:['It’s only free if it’s gone by month 12. The smallest payment is set so that it usually isn’t.','12 × $40 = $480, so $720 is left. At 29%, that’s about $17 interest in the first month alone. $1,200 ÷ 12 = $100 is the number the store didn’t say.','It’s legal and common. The catch is in plain sight if you do one division.','Paid off in time, with no fees, it costs the same as cash. It depends on the payment you choose.'],
  src:'The offer is made up, but the pattern is real: minimum payments usually won’t clear the balance in time, rates afterwards can be as high as 29%, and the lender doesn’t have to remind you. <a href="https://moneysmart.gov.au/other-ways-to-borrow/interest-free-deals">Moneysmart</a>, checked 25 December 2026.'},next:'Study before the check'},
 {notes:{mins:4,points:['Interest is the price of using someone else’s money.','Payments cover interest first. Only the rest shrinks the debt.','Small payments mean more months and a bigger total.','If the payment is no more than the interest, the debt never ends.','Pay-in-4 services usually charge fees, not interest. Late payments can show on a credit report.'],
  words:[['Interest rate','The yearly price of borrowing, as a percentage of what’s owed.'],['Minimum payment','The least you’re allowed to pay. It suits the lender’s clock, not yours.'],['Credit report','A record of how you’ve handled borrowing, read by future lenders.'],['Buy now, pay later','Splitting a price into instalments, usually with fees if you’re late.'],['Principal','The amount borrowed, before interest.']],
  worked:['You owe $600 at 24% a year and pay $62 a month. How much do you owe after one month?','Monthly rate: 24% ÷ 12 = 2%.','Interest this month: 2% of $600 = $12.','What comes off: $62 − $12 = $50.','Still owed: $600 − $50 = $550. Next month’s interest is on $550, so a little more comes off.'],
  traps:[['A lower monthly payment is a cheaper loan','Usually the opposite. Multiply payment by months to see the total.'],['0% interest means free','Check fees, and check what the rate becomes afterwards.']]},
  src:'Pay-in-4 fees and credit reports: <a href="https://moneysmart.gov.au/other-ways-to-borrow/buy-now-pay-later-services">Moneysmart</a>. These services have needed a credit licence since 10 June 2025: <a href="https://www.asic.gov.au/regulatory-resources/credit/buy-now-pay-later-credit-contracts-credit-licensing">ASIC</a>.'},
 {end:'Ask a parent: what was the best thing you ever borrowed for, and the worst? What made the difference?'}]},

boots: {kind:'scenario',chat:1,title:'The group chat deal',course:0,mins:7,blurb:'Three messages, and what pressure sounds like',
 intro:'Footy starts in three weeks and your boots have split. You have $150, and $40 a week coming in. New boots are $220. Your phone buzzes.',
 start:{cash:150,owe:0,boots:0},
 meters:s=>[['Cash',money(s.cash)],['You owe',money(s.owe)],['Boots',s.boots?'Yes':'Not yet']],
 scenes:[
  {when:'Monday',from:'BootZone',h:'“ENDS TONIGHT”',msgs:()=>['Still thinking about them? 👀','$220 boots. Just 4 payments of $55. ENDS TONIGHT 23:59'],
   o:[{t:'Take the 4 payments',f:s=>{s.cash-=55;s.owe+=165;s.boots=1;s.late=1},say:'Boots arrive Thursday. $55 gone and $165 owing, with a payment due each fortnight whether or not you get shifts.'},
      {t:'Borrow $70 from your sister and buy them',f:s=>{s.cash-=150;s.owe+=70;s.boots=1},say:'No fees and no credit check. But your cash is at zero, and your sister has a very good memory.'},
      {t:'Ask the shop what they cost next week',f:s=>{s.asked=1},say:'You ring. “Same price next week, mate.” The only thing ending tonight was the message.'}]},
  {when:'Friday',from:'Jayden, from school',h:'“Double it by Friday”',pay:40,msgs:()=>['bro my cousin turned 50 into 100 in a WEEK','guaranteed. he needs it today tho','dont overthink it'],
   o:[{t:'Send $50',ok:s=>s.cash>=50,f:s=>{s.cash-=50},say:'Friday comes. The cousin’s account is gone, and Jayden lost $200 as well. He wasn’t lying to you. He’d been fooled first, and that’s how these spread.'},
      {t:'Send $20 to test it',ok:s=>s.cash>=20,f:s=>{s.cash-=20},say:'A screenshot shows your $20 is now $40! To take it out, you just need to send $100. That’s the trick: the small win is the bait. You stop there, $20 down.'},
      {t:'Ask how it makes the money, and who holds it',f:s=>{},say:'“idk just trust me.” Guaranteed, urgent, and nobody can explain it. Three warning signs in three messages. You tell Jayden to ring his bank.'}]},
  {when:'Two weeks after that first message',h:'',pay:40,
   variant:s=>s.boots?{from:'Mum',h:'“Your bus pass ran out”',msgs:()=>['Your bus pass ran out. $30 please 💛',...(s.late?['(And a reminder pops up: $55 boots payment due today)']:['(And your sister is standing in the doorway, looking at your boots)'])],
     o:s.late?[{t:'Pay both today',ok:s=>s.cash>=85,f:s=>{s.cash-=85;s.owe-=55},say:'$85 gone in one day. Two payments still to go.'},{t:'Bus pass now, boots payment later',ok:s=>s.cash>=30,f:s=>{s.cash-=30;s.owe+=10},say:'A $10 late fee is added. The boots now cost $230, and the $55 is still due.'}]
      :[{t:'Bus pass, then give your sister the rest',ok:s=>s.cash>=30,f:s=>{s.cash-=30;const p=Math.min(s.cash,s.owe);s.cash-=p;s.owe-=p},say:'She counts it, twice. You’re broke until payday, but nearly square.'},{t:'Bus pass, and ask your sister to wait',ok:s=>s.cash>=30,f:s=>{s.cash-=30},say:'“Fine. But you’re doing my dishes.” Not all interest is paid in money.'}]}
    :{from:'Aiyana, Year 11',h:'“Grew out of these”',msgs:()=>['heard you need boots? wore these like 5 times, grew out of them','90 and theyre yours'],
     o:[{t:'Try them on, then pay $90',ok:s=>s.cash>=90,f:s=>{s.cash-=90;s.boots=1;s.used=1},say:'They fit. The studs are barely worn. Someone else already paid for the “new” part.'},
        {t:'Buy the new ones, now I can afford them',ok:s=>s.cash>=220,f:s=>{s.cash-=220;s.boots=1},say:'Paid in full, nothing owing. They cost $130 more than Aiyana’s, and you knew that when you chose.'},
        {t:'Wait another week',f:s=>{},say:'Training starts Saturday. Waiting is usually free. This time it isn’t.'}]}}],
 end(s){const net=s.cash-s.owe;return {got:s.boots&&!s.owe,h:s.boots?(s.owe?'Boots on, bills to come':'Boots on, nothing owing'):'Season starts, no boots',
   t:`You have ${money(s.cash)} and owe ${money(s.owe)}, so you’re really at ${money(net)}. ${s.boots?'':'You’ve still got the money, so this can be fixed this weekend. '}${s.used?'You found boots for less than half the shop price, because you didn’t answer the first message.':''}`,
   why:'The first two messages leaned on the same pushes: hurry, trust me, it’s only small. When you feel one of those, ask a question before you answer.'}}},

price: {title:'What a price tag hides',course:0,mins:10,blurb:'Discounts, fees and the size of the box',steps:[
 {k:'The question',h:'30% off, then an extra 20% off at the till. How much off is that?',
  note:'The sign says “UP TO 50% OFF”.',pic:'q7',
  body:`<p>If you said 50%, the sign did its job.</p><p>Prices are designed by people who study how you think. Give it ten minutes and you’ll read them better than most adults do.</p>`,next:'Make my guess'},
 {k:'Your call',h:'The real discount is…',plot:'Bars comparing the sign, your guess and the real discount',
  body:`<p id="msg">Set your guess.</p>${range('guess','Really off',0,70,1,50)}`,run:c=>guessBars(c,{fmt:n=>Math.round(n)+'%',max:62,truth:44,left:['The sign',50],label:'Really off',say:v=>`<b style="font-size:20px">44%.</b><br>${v===44?'Exactly right.':`You said ${v}%.`} The second discount works on the smaller price. $100 becomes $70, and 20% off $70 is $14, so you pay $56.`}),next:'Show me',gate:1},
 {k:'Take it apart',h:'Build a sale, then see through it',plot:'Bars showing the tag price stepping down to what is really paid',figs:'f',
  body:`${range('d1','First discount',0,70,5,30)}${range('d2','Extra at the till',0,50,5,20)}${range('fee','Delivery and fees',0,30,1,0)}${mission('Make a sale that says 50% off but really takes off less than 40%.')}<p class="src">The tag says $100.</p>`,run:sale,next:'Put it into words'},
 {k:'The idea',h:'Three questions beat any sign',
  table:[['Ask','It catches'],['What will I pay in the end?','Fees added at the last step'],['What does it cost per 100 g, or per use?','Big packs that aren’t cheaper'],['Would I buy it at this price with no sign?','“Was” prices and countdowns']],
  body:`<h3>Percentages multiply</h3><div class="eq">0.70 × 0.80 = 0.56</div><p>You pay 56%, so 44% is off. Never add discounts together.</p><h3>Anchors</h3><p>A crossed-out $200 is there to make $120 feel small. It’s called an <b>anchor</b>. Your brain compares with whatever number it saw first.</p><h3>Unit prices do the work for you</h3><p>Most supermarkets must show the price per kilogram, litre or item. That small print is often the most useful number on the shelf.</p><h3>What the rules say</h3><p>A “was” price can mislead if the item never really sold at it. When the ACCC checked Black Friday ads in 2024, it raised concerns about “was” prices, “store wide” sales with exclusions and small “up to” signs.</p><p class="src"><a href="https://www.accc.gov.au/consumers/groceries/grocery-unit-prices">ACCC, unit prices</a> · <a href="https://www.accc.gov.au/publications/advertising-selling/advertising-and-selling-guide/pricing/two-price-comparison-advertising">ACCC, was and now prices</a> · <a href="https://www.accc.gov.au/media-release/accc-sweep-finds-concerning-black-friday-sales-advertising">ACCC, 17 December 2024</a></p>`,next:'Stand at the shelf'},
 {k:'The case',h:'Which muesli should Lee buy?',
  table:[['Pack','Price','Per 100 g'],['400 g','$5.00','$1.25'],['750 g','$8.25','$1.10'],['Two sealed 400 g','$8.40','$1.05']],
  body:`<p style="margin-bottom:14px">Lee eats 400 g a month. Once a bag is open, it goes stale after a month.</p>`,
  choice:{o:['400 g, the lowest price','750 g, it’s bigger','Two sealed 400 g, it’s all eaten fresh','They work out the same'],a:2,why:['Lowest at the till, but $1.25 for each 100 g eaten. Next month Lee pays it again.','Lee eats 400 g before it goes stale and throws out 350 g. That’s $8.25 for 400 g, or $2.06 per 100 g eaten, the worst of the three.','Both bags get eaten, so it really is $1.05 per 100 g. The number that counts is the price of what you use.','The shelf prices are close, but one pack ends up half in the bin.']},next:'Study before the check'},
 {notes:{mins:3,points:['Discounts multiply. They never add.','Compare what you’ll pay at the very end, fees included.','Use the unit price, then adjust for what you’ll really use.','The first number you see becomes an anchor. Ignore it on purpose.','You only save money on things you were going to buy anyway.'],
  words:[['Unit price','Price per 100 g, litre or item, so sizes can be compared.'],['Anchor','A first number that makes the next one look good or bad.'],['Drip pricing','Showing a low price, then adding costs step by step.'],['Cost per use','Price ÷ the number of times you’ll use it.']],
  worked:['Boots: $180 now 25% off, plus $12 delivery. A second shop sells them for $149 with free delivery. Which is cheaper?','25% off means you pay 75%: $180 × 0.75 = $135.','Add delivery: $135 + $12 = $147.','Compare the ends, not the signs: $147 against $149.','The sale wins by $2, not by the $45 on the sign. If returns cost more there, it may not win at all.'],
  traps:[['20% off, then 20% more, is 40% off','It’s 36%. 0.8 × 0.8 = 0.64.'],['A rise of 20% and then 20% off gets you back','$100 → $120 → $96. The cut works on the bigger number.']]}},
 {end:'On your next shop together, find one big pack that costs more per 100 g than a smaller one. Take a guess at why.'}]},

offers: {kind:'case',title:'Three offers for $1,000',course:0,mins:15,blurb:'Three plans for the same money. Read the fine print',
 brief:'Noor has turned 15 and been given $1,000. Three people have a plan for it. Noor has asked you to read the fine print.',
 file:[
  {t:'What Noor told you',b:`<ul><li>I want it to grow until I’m 18, three years from now.</li><li>I’ll need about $300 of it for a school laptop in roughly a year and a half.</li><li>I don’t have a job, so I can’t add money every month.</li></ul>`},
  {t:'Offer A: Bonus Saver',b:`<p>From a bank. <b>4.5% a year</b> in any month you deposit $50 or more and take nothing out. <b>0.5% a year</b> in every other month. Take money out any time.</p>`},
  {t:'Offer B: Three-year term deposit',b:`<p>From the same bank. <b>4.2% a year</b>, added once a year, for three years. Smallest amount $500. Take it out early and you lose most of the interest.</p>`},
  {t:'Offer C: “Family investment”',b:`<p>From a family friend. “<b>12% a year, guaranteed.</b> It’s a loan to my business, everyone’s in. No need for paperwork between friends. I’m closing it Sunday.”</p>`},
  {t:'Prices',b:`<p>Assume prices rise 3% a year for the next three years.</p>`}],
 
 close:'Real people aren’t puzzles with one perfect answer. What you did here is the skill: read the conditions, do the sums, and match the money to the date it’s needed.',
 talk:'Show a parent the three offers without your answer. See which one they pick, and ask them why.'},
}

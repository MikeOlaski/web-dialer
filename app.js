{
const $=i=>document.getElementById(i);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}}};
let key=store.get('wd-key',null),contacts=store.get('wd-contacts',[]),calls=store.get('wd-calls',[]),device=null,call=null,meta=null,busy=false,tick=0,lock=null;

const norm=v=>{let s=String(v||'').replace(/[^\d+]/g,'');if(s.startsWith('00'))s='+'+s.slice(2);
 if(/^[2-9]\d{9}$/.test(s))s='+1'+s;else if(/^1[2-9]\d{9}$/.test(s))s='+'+s;return /^\+[1-9]\d{7,14}$/.test(s)?s:null};
const allowed=n=>/^\+(1(?!900)[2-9]\d{9}|421\d{9})$/.test(n||'');
const nice=n=>{const m=/^\+1(\d{3})(\d{3})(\d{4})$/.exec(n);return m?`+1 (${m[1]}) ${m[2]}-${m[3]}`:String(n||'').replace(/^(\+421)(\d{3})(\d{3})(\d{3})$/,'$1 $2 $3 $4')};
const label=n=>contacts.find(c=>c.number===n)?.name||nice(n);
const say=t=>{$('msg').textContent=t||'';$('msg').hidden=!t};
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const dur=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const when=t=>{const d=new Date(t);return d.toDateString()===new Date().toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{day:'numeric',month:'short'})};

// The page can be hosted on its own address; sign-in always goes to the Twilio service.
const ask=b=>fetch(location.hostname==='localhost'?'token':'https://web-dialer-9161.twil.io/token',{method:'POST',body:new URLSearchParams(b),cache:'no-store'});
async function pass(k){
 let r;try{r=await ask({key:k})}catch{throw Error('No connection. Check your internet and try again.')}
 if(r.status===401){const e=Error('That access key is not right.');e.denied=true;throw e}
 if(!r.ok)throw Error('The sign-in service did not answer. Try again in a minute.');
 return (await r.json()).token;
}
function signOut(why){key=null;store.set('wd-key',null);device?.destroy();device=null;say(why);view()}
async function ready(){
 const t=await pass(key);
 if(device){device.updateToken(t);return device}
 device=new Twilio.Device(t,{codecPreferences:['opus','pcmu'],closeProtection:true,maxCallSignalingTimeoutMs:30000,tokenRefreshMs:60000,logLevel:'error'});
 device.on('tokenWillExpire',async()=>{try{device?.updateToken(await pass(key))}catch{}});
 device.on('error',e=>{if(!call)say(why(e))});
 return device;
}
const why=e=>({31401:'The microphone is blocked. Allow it for this site in your browser, then call again.',31402:'No microphone was found, or another app is using it.',31005:'The connection dropped.',31009:'No connection to Twilio. Check your internet.',53000:'No connection to Twilio. Check your internet.',53405:'The audio could not connect on this network. Try mobile data or another Wi-Fi.',13224:'Twilio says that number is not valid.',13227:'Calls to that country are switched off in Twilio.'})[e?.code]||(e?.code?`Call problem (${e.code}): ${e.description||e.message||'unknown'}`:e?.message)||'Something went wrong.';

function hint(){
 const v=$('num').value,n=norm(v);
 $('hint').textContent=!v?'':!n?'Start with + and the country code, or type 10 digits for the US or Canada.':allowed(n)?label(n):'Only US, Canadian and Slovak numbers can be called.';
 $('call').disabled=busy||!allowed(n);$('call').textContent=busy?'Connecting':'Call';
}
// Install prompt: shown only when the browser says the page can be installed. "Not now" hides it for a week.
let offer=null;
function banner(){$('inst').hidden=!offer||!key||!!call||Date.now()<store.get('wd-later',0);$('sound').hidden=!key||!$('in').options[1]}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;banner()});
addEventListener('appinstalled',()=>{offer=null;banner()});
// Footer: one screen at a time on a phone. On a wide window everything is visible and the footer is hidden by the stylesheet.
function go(t){document.body.dataset.tab=t;for(const b of $('tabs').children)b.dataset.to===t?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');scrollTo(0,0)}
for(const b of $('tabs').children)b.onclick=()=>go(b.dataset.to);
function view(){banner();$('tabs').hidden=!key||!!call;if(!key||call)go('keypad');
 $('login').hidden=!!key;$('forget').hidden=!key||!!call;$('side').hidden=!key;$('pad').hidden=!key||!!call;$('live').hidden=!call;hint();
 const row=(title,sub,number,extra=[])=>{const d=el('div','row'),b=el('button','pick');b.append(el('b','',title),el('span','',sub));b.onclick=()=>{if(call)return;$('num').value=nice(number);hint();go('keypad');$('call').focus()};d.append(b,...extra);return d};
 const fill=(box,items,none)=>box.replaceChildren(...(items.length?items:[el('p','none',none)]));
 fill($('contacts'),[...contacts].sort((a,b)=>a.name.localeCompare(b.name)).map(c=>{const x=el('button','txt','Delete');x.setAttribute('aria-label','Delete '+c.name);
  x.onclick=()=>{if(x.textContent==='Delete'){x.textContent='Confirm';setTimeout(()=>x.textContent='Delete',4000);return}contacts=contacts.filter(o=>o!==c);store.set('wd-contacts',contacts);view()};return row(c.name,nice(c.number),c.number,[x])}),'No contacts on this device yet.');
 fill($('recent'),calls.map(c=>row(label(c.to),`${c.result}, ${when(c.at)}`,c.to)),'No calls yet.');
}
const state=t=>$('state').textContent=t;
async function awake(on){try{if(on)lock=await navigator.wakeLock?.request('screen');else{await lock?.release();lock=null}}catch{}}

// Sound. On Android the browser plays the call through whichever microphone is chosen, so one list covers both.
// Device names are only readable after the microphone has been allowed once.
const mob=/Android/i.test(navigator.userAgent),head=/bluetooth|wired|usb|headset|headphone|airpods|buds/i;
let ins=[],outs=[],using=null;
const plain=l=>mob?({'Speakerphone':'Phone speaker','Headset earpiece':'Phone earpiece'}[l]||l):l;
const pick=()=>{const w=store.get('wd-in',null);return ins.find(d=>d.label===w)||(mob&&ins.find(d=>head.test(d.label)&&!/earpiece/i.test(d.label)))||null};
async function devices(){
 let l=[];try{l=await navigator.mediaDevices.enumerateDevices()}catch{}
 const real=k=>l.filter(d=>d.kind===k&&d.label&&!['default','communications'].includes(d.deviceId));
 ins=real('audioinput');outs=device?.audio?.isOutputSelectionSupported&&!mob?real('audiooutput'):[];
 const fill=(s,list,saved,auto)=>{$(s).replaceChildren(...[['',auto],...list.map(d=>[d.label,plain(d.label)])].map(([v,t])=>{const o=el('option','',t);o.value=v;return o}));$(s).value=list.some(d=>d.label===saved)?saved:''};
 fill('in',ins,store.get('wd-in',null),mob?'Automatic (headset first)':'Default');fill('out',outs,store.get('wd-out',null),'Default');
 $('in-l').firstChild.textContent=mob?'Sound':'Microphone';$('out-l').hidden=!outs.length;$('sound').hidden=!key||!ins.length;
}
// Moves a call that is under way to the chosen device.
async function route(){
 if(!call||!device?.audio)return;const d=pick(),id=d?.deviceId||(using&&'default');
 if(id&&id!==using)for(let n=0;n<4;n++){try{await device.audio.setInputDevice(id);using=id;break}catch(e){if(n===3)say(`Could not switch to ${d?plain(d.label):'the default microphone'}.`);await new Promise(r=>setTimeout(r,250))}}
 const o=outs.find(x=>x.label===store.get('wd-out',null));if(outs.length)try{await device.audio.speakerDevices.set(o?o.deviceId:'default')}catch{}
}
navigator.mediaDevices?.addEventListener?.('devicechange',async()=>{await devices();route()});
$('in').onchange=()=>{store.set('wd-in',$('in').value||null);route()};$('out').onchange=()=>{store.set('wd-out',$('out').value||null);route()};

// While a call is on: hold a lock so the browser does not put the page to sleep, and give the phone's own controls a hang-up and mute.
let release=null;
function hold(on,name){
 if(on){navigator.locks?.request('call',()=>new Promise(r=>{release=r})).catch(()=>{})}else{release?.();release=null}
 const m=navigator.mediaSession;if(!m)return;
 try{m.metadata=on?new MediaMetadata({title:name,artist:'Ola.Ski Dialer',artwork:[{src:'icon-512.png',sizes:'512x512',type:'image/png'}]}):null;m.playbackState=on?'playing':'none'}catch{}
 for(const[a,f]of[['hangup',()=>call?.disconnect()],['togglemicrophone',()=>$('mute').click()]])try{m.setActionHandler(a,on?f:null)}catch{}
}

async function start(){
 const to=norm($('num').value);if(busy||call||!allowed(to))return;
 busy=true;say();hint();
 try{
  const d=await ready();await devices();const w=pick(),c=await d.connect({params:{To:to},rtcConstraints:{audio:w?{deviceId:{ideal:w.deviceId}}:true}});using=w?.deviceId||null;
  call=c;meta={to,at:Date.now(),since:0,error:''};$('who').textContent=label(to);state('Connecting');$('mute').textContent='Mute';$('mute').setAttribute('aria-pressed','false');
  c.on('ringing',()=>state('Ringing'));
  c.on('accept',()=>{meta.since=Date.now();state('0:00');tick=setInterval(()=>state(dur(Math.round((Date.now()-meta.since)/1000))),1000)});
  c.on('reconnecting',()=>say('The connection is weak. Reconnecting.'));c.on('reconnected',()=>say());
  c.on('error',e=>{meta.error=why(e);say(meta.error)});
  for(const e of['disconnect','cancel','reject'])c.on(e,()=>done(c));
  awake(true);hold(true,label(to));devices().then(route);
 }catch(e){if(e.denied)signOut('Your access key no longer works. Sign in again.');else say(why(e))}
 busy=false;view();
}
function done(c){
 if(call!==c)return;clearInterval(tick);awake(false);hold(false);using=null;device?.audio?.unsetInputDevice?.().catch(()=>{});
 const result=meta.since?dur(Math.round((Date.now()-meta.since)/1000)):meta.error?'Failed':'Not answered';
 calls=[{to:meta.to,at:meta.at,result},...calls].slice(0,30);store.set('wd-calls',calls);
 call=null;meta=null;view();$('hint').textContent=`Call ended. ${result}.`;
}

const pad=(box,keys,press)=>$(box).append(...keys.map(k=>{const b=el('button','',k);b.type='button';if(k==='⌫')b.setAttribute('aria-label','Delete last digit');b.onclick=()=>press(k);return b}));
pad('keys',['1','2','3','4','5','6','7','8','9','+','0','⌫'],k=>{const n=$('num');n.value=k==='⌫'?n.value.replace(/\D*\d\D*$|\+$/,''):n.value+k;hint()});
pad('tones',['1','2','3','4','5','6','7','8','9','*','0','#'],k=>call?.sendDigits(k));
$('num').oninput=hint;$('num').onkeydown=e=>{if(e.key==='Enter')start()};$('call').onclick=start;$('end').onclick=()=>{if(call)call.disconnect()};
$('mute').onclick=()=>{if(!call)return;const m=!call.isMuted();call.mute(m);$('mute').textContent=m?'Muted':'Mute';$('mute').setAttribute('aria-pressed',m)};
$('inst-no').onclick=()=>{store.set('wd-later',Date.now()+6048e5);banner()};
$('inst-yes').onclick=async()=>{const o=offer;offer=null;banner();try{await o.prompt()}catch{say('Open the browser menu and choose Add to Home screen.')}};
$('forget').onclick=()=>signOut('Signed out on this device. Contacts and recent calls stay here.');
$('login').onsubmit=async e=>{e.preventDefault();$('enter').disabled=true;say();try{const k=$('key').value.trim().replace(/^WEB_DIALER_KEY=/,''),n=k.toLowerCase().replace(/[^a-z2-7]/g,'').length;
 if(n!==20)throw Error(`The key is 5 groups of 4 letters and numbers, like abcd-efgh-ijkl-mnop-qrst. What you entered is ${n<20?'too short':'too long'}. Clear the box and paste it again.`);await pass(k);key=k;store.set('wd-key',k);$('key').value=''}catch(x){say(x.message)}$('enter').disabled=false;view()};
$('show').onchange=()=>{$('key').type=$('show').checked?'text':'password'};
$('add').onclick=()=>{$('c-num').value=$('num').value;$('cform').hidden=false;$('c-name').focus()};$('ccancel').onclick=()=>{$('cerr').hidden=true;$('cform').hidden=true;$('cform').reset()};
$('cform').onsubmit=e=>{e.preventDefault();const number=norm($('c-num').value),name=$('c-name').value.trim();if(!name||!number){$('cerr').textContent='Give a name, and a number with + and the country code.';$('cerr').hidden=false;return};contacts=[...contacts.filter(c=>c.number!==number),{name,number}];store.set('wd-contacts',contacts);$('cerr').hidden=true;$('cform').hidden=true;$('cform').reset();view()};
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&call)awake(true)});
// QR sign-in: the code sits after the # so it is never sent as part of the web address, and is removed from the address bar at once.
async function scan(){
 const m=/^#qr=(\d{10}\.[0-9a-f]{64})$/.exec(location.hash);if(!m)return;
 history.replaceState(null,'',location.pathname);
 if(key||call)return;
 $('enter').disabled=true;say();
 try{
  const r=await ask({qr:m[1]});
  if(r.status===401)throw Error('That QR code has expired. Show a new one on your Mac and scan again.');
  const d=r.ok&&(await r.json()).device;if(!d)throw Error('The sign-in service did not answer. Try again in a minute.');
  key=d;store.set('wd-key',d);
 }catch(e){say(e instanceof TypeError?'No connection. Check your internet and scan again.':e.message)}
 $('enter').disabled=false;view();
}
addEventListener('hashchange',scan);
if(!window.Twilio?.Device)say('The calling part did not load. Reload the page.');
go('keypad');view();scan();devices();
}

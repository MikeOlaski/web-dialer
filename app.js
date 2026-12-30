{
const $=i=>document.getElementById(i);
const store={get(k,d){try{return JSON.parse(localStorage.getItem(k))??d}catch{return d}},set(k,v){try{v==null?localStorage.removeItem(k):localStorage.setItem(k,JSON.stringify(v))}catch{}}};
let key=store.get('wd-key',null),contacts=store.get('wd-contacts',[]),calls=store.get('wd-calls',[]),device=null,call=null,meta=null,busy=false,tick=0,lock=null;

const norm=v=>{let s=String(v||'').replace(/[^\d+]/g,'');if(s.startsWith('00'))s='+'+s.slice(2);
 if(/^[2-9]\d{9}$/.test(s))s='+1'+s;else if(/^1[2-9]\d{9}$/.test(s))s='+'+s;return /^\+[1-9]\d{7,14}$/.test(s)?s:null};
const allowed=n=>/^\+(1(?!900)[2-9]\d{9}|421\d{9})$/.test(n||'');
const nice=n=>{const m=/^\+1(\d{3})(\d{3})(\d{4})$/.exec(n);return m?`+1 (${m[1]}) ${m[2]}-${m[3]}`:String(n||'').replace(/^(\+421)(\d{3})(\d{3})(\d{3})$/,'$1 $2 $3 $4')};
const label=n=>contacts.find(c=>c.number===n)?.name||nice(n);
const say=t=>{if(t&&$('ola').open)$('ola-state').textContent=t;$('msg').textContent=t||'';$('msg').hidden=!t};
const el=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e};
const dur=s=>`${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;
const when=t=>{const d=new Date(t);return d.toDateString()===new Date().toDateString()?d.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'}):d.toLocaleDateString([],{day:'numeric',month:'short'})};

// The page can be hosted on its own address; sign-in always goes to the Twilio service.
const ask=(b,to='token')=>fetch(location.hostname==='localhost'?to:'https://web-dialer-9161.twil.io/'+to,{method:'POST',body:new URLSearchParams(b),cache:'no-store'});
async function pass(k){
 let r;try{r=await ask({key:k})}catch{throw Error('No connection. Check your internet and try again.')}
 if(r.status===401){const e=Error('That access key is not right.');e.denied=true;throw e}
 if(!r.ok)throw Error('The sign-in service did not answer. Try again in a minute.');
 return (await r.json()).token;
}
function signOut(why){key=null;log=null;logErr='';logAt=0;$('info').close();olaClear();$('ola').close();store.set('wd-key',null);device?.destroy();device=null;say(why);view()}
async function ready(){
 const t=await pass(key);
 if(device){device.updateToken(t);return device}
 device=new Twilio.Device(t,{codecPreferences:['opus','pcmu'],closeProtection:true,maxCallSignalingTimeoutMs:30000,tokenRefreshMs:60000,logLevel:'error'});
 device.on('tokenWillExpire',async()=>{try{device?.updateToken(await pass(key))}catch{}});
 device.on('error',e=>{if(!call)say(why(e))});
 return device;
}
const why=e=>({31401:'The microphone is blocked. Allow it for this site in your browser, then call again.',31402:'No microphone was found, or another app is using it.',31005:'The connection dropped.',31009:'No connection to Twilio. Check your internet.',53000:'No connection to Twilio. Check your internet.',53405:'The audio could not connect on this network. Try mobile data or another Wi-Fi.',13224:'Twilio says that number is not valid.',13227:'Calls to that country are switched off in Twilio.'})[e?.code]||(e?.code?`Call problem (${e.code}): ${e.description||e.message||'unknown'}`:e?.message)||'Something went wrong.';

// Texting. Conversations are read from Twilio each time; nothing is kept on this device.
let mode='call',shown='',poll=0,sending=false;
const CA=new Set('204 226 236 249 250 257 263 289 306 343 354 365 367 368 382 387 403 416 418 428 431 437 438 450 460 468 474 506 514 519 548 579 581 584 587 604 613 639 647 672 683 705 709 742 753 778 780 782 807 819 825 867 873 879 902 905 942'.split(' '));
const note=n=>n.startsWith('+421')?'Slovak phones will not show your number, so they cannot reply.':!CA.has(n.slice(2,5))?'US number: texts may be blocked until the number is registered.':'';
const texted=m=>{const bad=['failed','undelivered'].includes(m.status);return `${when(m.at)}${!m.out?'':bad?`, not delivered${m.code===30034?': the number is not registered for US texting':m.code?` (error ${m.code})`:''}`:m.status==='delivered'?', delivered':', sent'}`};
async function texting(b,to='text'){
 let r;try{r=await ask({key,...b},to)}catch{throw Error('No connection. Check your internet and try again.')}
 if(r.status===401){signOut('Your sign-in no longer works. Sign in again.');throw Error('Your sign-in no longer works. Sign in again.')}
 const j=await r.json().catch(()=>({}));if(!r.ok)throw Error(j.error||'The service did not answer. Try again in a minute.');return j;
}
async function texts(){
 clearTimeout(poll);if(mode!=='text'||!key||call)return;
 const n=norm($('num').value),want=n||'',box=$('thread');
 $('compose').hidden=!allowed(n);
 if(want!==shown){box.replaceChildren(el('p','none',n?'Loading':'Loading your texts'));shown=want}
 try{
  const j=await texting(n?{with:n}:{});
  if(mode!=='text'||want!==(norm($('num').value)||''))return;
  const low=box.scrollHeight-box.scrollTop-box.clientHeight<60;
  if(n){box.replaceChildren(...(j.texts.length?j.texts.map(m=>{const d=el('div',m.out?'b out':'b');d.append(el('p','',m.body||(m.media?'Picture (open it in Twilio)':'')),el('span','',texted(m)));return d}):[el('p','none','No texts with this number yet.')]));if(low||!box.dataset.n||box.dataset.n!==n)box.scrollTop=box.scrollHeight;box.dataset.n=n}
  else{box.dataset.n='';box.replaceChildren(...(j.people.length?j.people.map(p=>{const b=el('button','pick');b.type='button';b.append(el('b','',label(p.who)),el('span','',`${p.out?'You: ':''}${(p.body||'Picture').slice(0,70)}`));b.onclick=()=>{$('num').value=nice(p.who);hint();texts()};return b}):[el('p','none','No texts yet. Enter a number above to start.')]))}
 }catch(e){if(want===shown)box.replaceChildren(el('p','none',e.message))}
 if(!document.hidden)poll=setTimeout(texts,n?12000:30000);
}
function setMode(m){
 mode=m;document.body.dataset.mode=m;for(const b of $('mode').children)b.setAttribute('aria-pressed',b.dataset.mode===m);
 $('keys').hidden=$('call').hidden=m==='text';$('texts').hidden=m!=='text';shown=null;say();hint();if(m==='text')texts();else clearTimeout(poll);
}
function hint(){
 const v=$('num').value,n=norm(v);
 $('hint').textContent=!v?'':!n?'Start with + and the country code, or type 10 digits for the US or Canada.':!allowed(n)?`Only US, Canadian and Slovak numbers can be ${mode==='text'?'texted':'called'}.`:mode==='text'&&note(n)||label(n);
 $('call').disabled=busy||!allowed(n);$('call').textContent=busy?'Connecting':'Call';
}
// Install prompt: shown only when the browser says the page can be installed. "Not now" hides it for a week.
let offer=null;
let log=null,logErr='',logAt=0,open=null,infoWait=0;
function banner(){$('inst').hidden=!offer||!key||!!call||Date.now()<store.get('wd-later',0);$('sound').hidden=!key||!$('in').options[1];$('nosound').hidden=!$('sound').hidden}
addEventListener('beforeinstallprompt',e=>{e.preventDefault();offer=e;banner()});
addEventListener('appinstalled',()=>{offer=null;banner()});
// Footer: one screen at a time on a phone. On a wide window everything is visible and the footer is hidden by the stylesheet.
function go(t){document.body.dataset.tab=t;for(const b of $('tabs').children)b.dataset.to===t?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current');scrollTo(0,0);if(t==='recents')history30()}
for(const b of $('tabs').children)b.onclick=()=>b.dataset.to==='ola'?openOla():go(b.dataset.to);
function openOla(){if(!sess&&!olaBusy)olaLine('Your private assistant');olaUi();$('ola').showModal();$('ola-log').scrollTop=1e9}
function view(){banner();$('tabs').hidden=!key||!!call;if(!key||call)go('keypad');
 $('login').hidden=!!key;$('dots').hidden=!key;$('ola-w').hidden=!key||!!call;$('forget').hidden=!!call;if(!key)$('menu').close();$('side').hidden=!key;$('pad').hidden=!key||!!call;$('live').hidden=!call;hint();
 const row=(title,sub,number,extra=[])=>{const d=el('div','row'),b=el('button','pick');b.append(el('b','',title),el('span','',sub));b.onclick=()=>{if(call)return;$('num').value=nice(number);hint();go('keypad');if(mode==='text')texts();else $('call').focus()};d.append(b,...extra);return d};
 const fill=(box,items,none)=>box.replaceChildren(...(items.length?items:[el('p','none',none)]));
 fill($('contacts'),[...contacts].sort((a,b)=>a.name.localeCompare(b.name)).map(c=>{const x=el('button','txt','Delete');x.setAttribute('aria-label','Delete '+c.name);
  x.onclick=()=>{if(x.textContent==='Delete'){x.textContent='Confirm';setTimeout(()=>x.textContent='Delete',4000);return}contacts=contacts.filter(o=>o!==c);store.set('wd-contacts',contacts);view()};return row(c.name,nice(c.number),c.number,[x])}),'No contacts on this device yet.');
 const from=log||calls.map(c=>({kind:'out',who:c.to,at:c.at,was:c.result}));
 fill($('recent'),from.map(c=>{const x=c.sid||c.id?el('button','txt','Details'):null,sub=[c.kind==='in'?'Job line':c.kind==='ola'?'Chat':'',result(c),when(c.at),cost(c)].filter(Boolean).join(', ');
  x?.setAttribute('aria-label',`Details of ${named(c)}, ${when(c.at)}`);if(x)x.onclick=()=>info(c);const r=row(named(c),sub,c.who,x?[x]:[]);if(x&&!allowed(c.who))r.firstChild.onclick=()=>info(c);return r}),'No calls in the last 30 days.');
 if(logErr)$('recent').prepend(el('p','none',logErr));if(key&&!log&&!logErr)history30();
}
// Call history and costs, read from Twilio through /history. Nothing from it is kept on this device.
const named=c=>c.kind==='ola'?'Ola':/^\+[1-9]\d{6,14}$/.test(c.who||'')&&c.who!=='+266696687'?label(c.who):'Hidden number';
const live=c=>['queued','initiated','ringing','in-progress'].includes(c.status);
const result=c=>c.was||(c.seconds?dur(c.seconds):live(c)?'In progress':({busy:'Busy','no-answer':c.kind==='in'?'Missed':'Not answered',canceled:'Cancelled',failed:'Failed'})[c.status]||'Not answered');
const money=(v,u='USD')=>`${u==='USD'?'$':u+' '}${v.toFixed(4).replace(/0{1,2}$/,'')}`;
const cost=c=>{const t=(c.twilio||0)+(c.ai||0);return c.twilio==null&&c.ai==null?'':money(t,c.unit)};
async function history30(){
 if(!key||Date.now()-logAt<15000)return;logAt=Date.now();
 try{const j=await texting({},'history');if(!key)return;log=j.calls;logErr=''}catch(e){if(!key)return;logErr=log?'':`${e.message} Showing calls made on this device.`}
 if(!call)view();
}
function drawInfo(){
 const c=open,line=(k,v)=>[el('dt','',k),el('dd','',v)],d=new Date(c.at),known=/^\+/.test(c.who||'');
 $('info-h').textContent=c.just?'Call ended':c.kind==='ola'?'Chat with Ola':c.kind==='in'?'Call to the job line':'Call';
 $('info-who').textContent=c.kind==='ola'?c.title||'Ola':named(c);
 $('info-d').replaceChildren(...[
  ...(known&&label(c.who)!==nice(c.who)?line('Number',nice(c.who)):[]),
  ...(c.seconds||c.was?line('Length',result(c)):line('Result',result(c))),
  ...line('Started',d.toLocaleString([],{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})),
  ...(c.kind==='ola'?[]:line(c.ai==null?'Cost':'Twilio cost',c.twilio!=null&&!c.waiting?money(c.twilio,c.unit):c.waiting||live(c)?'Waiting for Twilio':c.failed?'Did not load':c.seconds?'Not listed by Twilio':'None listed')),
  ...(c.ai!=null?line('ElevenLabs cost',money(c.ai)):[]),
  ...(c.ai!=null&&c.twilio!=null?line('Total',cost(c)):[])]);
 $('info-do').hidden=!allowed(c.who);$('info-call').textContent=c.kind==='in'?'Call back':'Call again';
 const s=$('info-said'),talk=c.said?.length?c.said.map(m=>{const b=el('div',(m.who==='ola')===(c.kind!=='ola')?'b out':'b');b.append(el('p','',m.text));return b}):null;
 s.replaceChildren(...(talk?[el('h3','','What was said'),...talk]:c.report?[el('h3','','Message'),el('p','note',c.report)]:c.loading&&c.kind!=='out'?[el('p','none','Loading')]:c.failed?[el('p','none',c.failed)]:[]));
}
function info(c,just=false){
 clearTimeout(infoWait);const me=open={...c,just,loading:true};drawInfo();if(!$('info').open)$('info').showModal();$('info').scrollTop=0;
 let n=0;const more=async()=>{
  try{const j=await texting(me.id?{ola:me.id}:{sid:me.sid},'history');if(open!==me)return;
   const keep=live(j)||(!j.seconds&&me.seconds)?{seconds:me.seconds,at:me.at,who:me.who,status:me.status}:{was:''};Object.assign(me,j,keep,{failed:'',loading:false});if(live(j)||!j.seconds&&me.seconds)me.waiting=true;
  }catch(e){if(open!==me)return;me.failed=e.message;me.loading=false}
  drawInfo();
  // Twilio puts the price in its log a little after the call. Look again for about 10 minutes, while this is open.
  if(me.waiting&&n<14)infoWait=setTimeout(more,[3,5,10,15,30][n++]*1000||60000);else if(just){logAt=0;history30()}
 };
 if(just)infoWait=setTimeout(more,1500);else more();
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
 $('in-l').firstChild.textContent=mob?'Sound':'Microphone';$('out-l').hidden=!outs.length;$('sound').hidden=!key||!ins.length;$('nosound').hidden=!$('sound').hidden;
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
 for(const[a,f]of[['hangup',()=>{call?.disconnect();sess?.endSession()}],['togglemicrophone',()=>$(sess?'ola-mute':'mute').click()]])try{m.setActionHandler(a,on?f:null)}catch{}
}

// Ola: Mike's private assistant (an ElevenLabs agent of its own, not the one that answers the job line).
// It knows nothing by itself: its tools run here, in the signed-in page, and ask /desk.
// Typing opens a text-only session (chat); Talk to Ola opens a voice one (sess). The library is large, so it loads on first use.
let sess=null,chat=null,olaBusy=false,olaQuiet=false,olaTick=0,olaWait=0,echo='';
const said=[];
const lib=()=>window.ElevenLabsClient?Promise.resolve():new Promise((ok,no)=>{const s=el('script');s.src='elevenlabs-client-1.45.0.js';s.onload=ok;s.onerror=()=>{s.remove();no(Error('Ola did not load. Check your internet and try again.'))};document.head.append(s)});
const olaLine=t=>$('ola-state').textContent=t;
function olaUi(){$('ola-live').hidden=!sess;$('ola-go').hidden=!!sess;$('ola-go').disabled=$('ola-send').disabled=olaBusy;$('ola-go').textContent=olaBusy?'Connecting':'Talk to Ola';$('ola-mute').textContent=olaQuiet?'Muted':'Mute';$('ola-mute').setAttribute('aria-pressed',olaQuiet);$('ola-ask').hidden=!!said.length}
function bubble(out,text){
 text=String(text||'').trim();if(!text)return;said.push(`${out?'Mike':'Ola'}: ${text}`);
 const d=el('div','b'+(out?' out':'')),p=el('p');
 for(const part of text.split(/(https:\/\/[^\s<>"]+[^\s<>".,;:!?)\]])/)){if(/^https:\/\//.test(part)){const a=el('a','',part);a.href=part;a.target='_blank';a.rel='noopener noreferrer';p.append(a)}else p.append(part)}
 d.append(p);$('ola-log').append(d);$('ola-log').scrollTop=1e9;olaUi();
}
const desk=async(what,b={})=>{olaLine({calls:'Checking your calls',scout:'Checking the scout',read:'Reading the job',save:'Saving the job',jobs:'Checking your shortlist'}[what]);
 try{return JSON.stringify(await texting({...Object.fromEntries(Object.entries(b||{}).filter(([,v])=>v!=null)),do:what},'desk'))}catch(e){return JSON.stringify({error:e.message})}};
const olaTools={check_calls:p=>desk('calls',{days:p?.days}),check_scout:()=>desk('scout'),read_job:p=>desk('read',{url:p?.url}),save_job:p=>desk('save',p),list_saved_jobs:()=>desk('jobs')};
const olaSession=async more=>{await lib();const{agent}=await texting({},'ola');
 return ElevenLabsClient.Conversation.startSession({agentId:agent,clientTools:olaTools,...more})};
// A new session starts blank, so it is told what was said just before.
const recap=(s,upTo)=>{const t=said.slice(0,upTo).slice(-10).join('\n').slice(-6000);if(t)s.sendContextualUpdate('Earlier in this same chat with Mike:\n'+t)};
function olaIdle(){clearTimeout(olaWait);if(!sess)olaLine('Ready')}
async function tell(text){
 text=text.trim();if(!text||olaBusy||call||busy)return;
 const before=said.length;bubble(true,text);$('ola-in').value='';$('ola-in').oninput();
 if(sess){echo=text;sess.sendUserMessage(text);return}
 olaLine('Thinking');clearTimeout(olaWait);olaWait=setTimeout(()=>olaLine('Ola is taking longer than usual. You can ask again.'),60000);
 try{
  if(!chat){olaBusy=true;olaUi();let s=null,gone=false;
   s=await olaSession({connectionType:'websocket',textOnly:true,overrides:{conversation:{textOnly:true}},onMessage:m=>{if(m.source!=='user'){bubble(false,m.message);olaIdle()}},
    onError:m=>{clearTimeout(olaWait);olaLine(`Ola stopped: ${m}`)},onDisconnect:d=>{gone=true;if(chat===s)chat=null;if(d?.reason==='error'){clearTimeout(olaWait);olaLine('Ola was cut off. Send your message again.')}}});
   if(gone)throw Error('Ola did not answer. Try again.');
   if(!key){s.endSession();return}
   chat=s;recap(s,before)}
  chat.sendUserMessage(text);
 }catch(e){clearTimeout(olaWait);chat=null;if(e.denied)signOut('Your access key no longer works. Sign in again.');else olaLine(e.message||'Ola did not answer. Try again.')}
 olaBusy=false;olaUi();
}
async function talk(){
 if(busy||call||sess||olaBusy)return;
 let since=0,mode2='Listening',over=false,err='';
 const show=()=>olaLine(`${mode2} ${dur(Math.round((Date.now()-since)/1000))}`);
 const end=()=>{if(over)return;over=true;clearInterval(olaTick);sess=null;olaQuiet=false;awake(false);hold(false);olaUi();olaLine(err||(since?`Ended after ${dur(Math.round((Date.now()-since)/1000))}.`:'Ola did not answer. Try again.'))};
 olaBusy=true;clearTimeout(olaWait);chat?.endSession();chat=null;olaUi();olaLine('Connecting');
 try{
  await devices();const w=pick();
  const s=await olaSession({connectionType:'webrtc',workletPaths:{rawAudioProcessor:'rawAudioProcessor.js',audioConcatProcessor:'audioConcatProcessor.js'},...(w&&{inputDeviceId:w.deviceId}),
   onMessage:m=>{const me=m.source==='user';if(me&&echo&&m.message.trim()===echo){echo='';return}bubble(me,m.message)},
   onModeChange:m=>{mode2=m.mode==='speaking'?'Ola is speaking':'Listening';if(since&&!over)show()},onError:m=>{err=`Ola stopped: ${m}`},onDisconnect:d=>{if(d?.reason!=='error')err='';end()}});
  if(over)throw Error(err||'Ola did not answer. Try again.');
  sess=s;since=Date.now();
  if(!$('ola').open)await s.endSession();else{recap(s,said.length);olaTick=setInterval(show,1000);show();awake(true);hold(true,'Ola');devices()}
 }catch(e){over=true;sess=null;olaLine(/NotAllowed|Permission/i.test(e.name+e.message)?why({code:31401}):/NotFound/.test(e.name)?why({code:31402}):e.message||'Ola did not answer. Try again.')}
 olaBusy=false;olaUi();
}
function olaClear(){sess?.endSession();chat?.endSession();chat=null;clearTimeout(olaWait);said.length=0;$('ola-log').replaceChildren()}

async function start(){
 const to=norm($('num').value);if(busy||call||sess||!allowed(to))return;
 busy=true;say();setMode('call');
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
 const ended={kind:'out',sid:c.parameters?.CallSid,who:meta.to,at:meta.at,seconds:meta.since?Math.round((Date.now()-meta.since)/1000):0,status:meta.since?'completed':'no-answer',was:result,waiting:true},ok=!meta.error;
 call=null;meta=null;view();$('hint').textContent=`Call ended. ${result}.`;
 setTimeout(()=>{logAt=0;history30()},4000);if(ended.sid&&ok)info(ended,true);
}

const pad=(box,keys,press)=>$(box).append(...keys.map(k=>{const b=el('button','',k);b.type='button';if(k==='⌫')b.setAttribute('aria-label','Delete last digit');b.onclick=()=>press(k);return b}));
pad('keys',['1','2','3','4','5','6','7','8','9','+','0','⌫'],k=>{const n=$('num');n.value=k==='⌫'?n.value.replace(/\D*\d\D*$|\+$/,''):n.value+k;hint()});
pad('tones',['1','2','3','4','5','6','7','8','9','*','0','#'],k=>call?.sendDigits(k));
let typed=0;$('num').oninput=()=>{hint();if(mode==='text'){clearTimeout(typed);typed=setTimeout(texts,400)}};
for(const b of $('mode').children)b.onclick=()=>setMode(b.dataset.mode);
$('body').oninput=()=>{const t=$('body');t.style.height='auto';t.style.height=Math.min(t.scrollHeight+3,120)+'px'};
$('compose').onsubmit=async e=>{e.preventDefault();const to=norm($('num').value),body=$('body').value.trim();if(sending||!allowed(to)||!body)return;
 sending=true;$('send').disabled=true;$('send').textContent='Sending';say();
 try{await texting({to,body});$('body').value='';$('body').oninput();$('thread').dataset.n='';await texts();clearTimeout(poll);poll=setTimeout(texts,3000)}catch(x){say(x.message)}
 sending=false;$('send').disabled=false;$('send').textContent='Send'};
$('info').onclose=()=>{if($('info').open)return;open=null;clearTimeout(infoWait)};$('info-x').onclick=()=>$('info').close();$('info').onclick=e=>{if(e.target===$('info'))$('info').close()};
$('info-call').onclick=()=>{const n=open?.who;$('info').close();$('num').value=nice(n);go('keypad');start()};$('info-text').onclick=()=>{const n=open?.who;$('info').close();$('num').value=nice(n);go('keypad');setMode('text')};
$('dots').onclick=()=>{devices();$('menu').showModal()};$('menu-x').onclick=()=>$('menu').close();$('menu').onclick=e=>{if(e.target===$('menu'))$('menu').close()};
$('num').onkeydown=e=>{if(e.key==='Enter'){if(mode==='call')start();else $('num').blur()}};$('call').onclick=()=>start();$('ola-w').onclick=openOla;$('ola-go').onclick=talk;$('ola-end').onclick=()=>sess?.endSession();$('ola-x').onclick=()=>$('ola').close();
$('ola').onclose=()=>sess?.endSession();$('ola-form').onsubmit=e=>{e.preventDefault();tell($('ola-in').value)};
$('ola-in').oninput=()=>{const t=$('ola-in');t.style.height='auto';t.style.height=Math.min(t.scrollHeight+3,140)+'px'};$('ola-in').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!mob&&!e.isComposing){e.preventDefault();tell($('ola-in').value)}};
for(const b of $('ola-ask').children)b.onclick=()=>tell(b.textContent);
$('ola-mute').onclick=()=>{if(!sess)return;olaQuiet=!olaQuiet;sess.setMicMuted(olaQuiet);olaUi()};
$('end').onclick=()=>{if(call)call.disconnect()};
$('mute').onclick=()=>{if(!call)return;const m=!call.isMuted();call.mute(m);$('mute').textContent=m?'Muted':'Mute';$('mute').setAttribute('aria-pressed',m);};
$('inst-no').onclick=()=>{store.set('wd-later',Date.now()+6048e5);banner()};
$('inst-yes').onclick=async()=>{const o=offer;offer=null;banner();try{await o.prompt()}catch{say('Open the browser menu and choose Add to Home screen.')}};
$('forget').onclick=()=>signOut('Signed out on this device. Contacts and recent calls stay here.');
$('login').onsubmit=async e=>{e.preventDefault();$('enter').disabled=true;say();try{const k=$('key').value.trim().replace(/^WEB_DIALER_KEY=/,''),n=k.toLowerCase().replace(/[^a-z2-7]/g,'').length;
 if(n!==20)throw Error(`The key is 5 groups of 4 letters and numbers, like abcd-efgh-ijkl-mnop-qrst. What you entered is ${n<20?'too short':'too long'}. Clear the box and paste it again.`);await pass(k);key=k;store.set('wd-key',k);$('key').value=''}catch(x){say(x.message)}$('enter').disabled=false;view()};
$('show').onchange=()=>{$('key').type=$('show').checked?'text':'password'};
$('add').onclick=()=>{$('c-num').value=$('num').value;$('cform').hidden=false;$('c-name').focus()};$('ccancel').onclick=()=>{$('cerr').hidden=true;$('cform').hidden=true;$('cform').reset()};
$('cform').onsubmit=e=>{e.preventDefault();const number=norm($('c-num').value),name=$('c-name').value.trim();if(!name||!number){$('cerr').textContent='Give a name, and a number with + and the country code.';$('cerr').hidden=false;return};contacts=[...contacts.filter(c=>c.number!==number),{name,number}];store.set('wd-contacts',contacts);$('cerr').hidden=true;$('cform').hidden=true;$('cform').reset();view()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)return;if(call||sess)awake(true);if(!call){texts();history30()}});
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

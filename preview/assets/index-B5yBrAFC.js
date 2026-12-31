(function(){let e=document.createElement(`link`).relList;if(e&&e.supports&&e.supports(`modulepreload`))return;for(let e of document.querySelectorAll(`link[rel="modulepreload"]`))t(e);new MutationObserver(e=>{for(let n of e)if(n.type===`childList`)for(let e of n.addedNodes)e.tagName===`LINK`&&e.rel===`modulepreload`&&t(e)}).observe(document,{childList:!0,subtree:!0});function t(e){var t;if(e.ep)return;e.ep=!0;let n=(t={},e.integrity&&(t.integrity=e.integrity),e.referrerPolicy&&(t.referrerPolicy=e.referrerPolicy),t.credentials=e.crossOrigin===`use-credentials`?`include`:e.crossOrigin===`anonymous`?`omit`:`same-origin`,t);fetch(e.href,n).catch(()=>{})}})();var e=`paint-tasks-token`,t=`paint-tasks-name`,n=`paint-tasks-device`;function r(){return localStorage.getItem(e)}function i(n,r){localStorage.setItem(e,n),localStorage.setItem(t,r)}var a=class extends Error{status;constructor(e,t){super(t),this.status=e}};function o(){return`https://script.google.com/macros/s/AKfycbwapy3hEQS53ynAp3Ft8KWeprevqfjQzkdXxYdB2LSts16qC_0M3ci_mglxdYJmf4I_yA/exec`}async function s(e){let t=o();if(!t)throw new a(0,`This copy of the app is not connected yet.`);let i=r(),s={...e,deviceId:function(){let e=localStorage.getItem(n);return e||(e=crypto.randomUUID(),localStorage.setItem(n,e)),e}(),...i?{token:i}:{}},c,l;try{c=await fetch(t,{method:`POST`,redirect:`follow`,headers:{"Content-Type":`text/plain;charset=utf-8`},body:JSON.stringify(s)})}catch{throw new a(0,`Could not reach the sheet. Check cell signal and try again.`)}try{l=await c.json()}catch{throw new a(c.status,`The sheet sent a reply the app could not read.`)}if(!l.ok)throw new a(l.status||c.status,l.error||`Something went wrong.`);return l.data}async function c(e,t){return s({action:`login`,name:e,pin:t})}async function l(){return s({action:`whoami`})}async function u(){return s({action:`list`})}async function d(e){return s({action:`setPct`,...e})}async function f(e){return s({action:`addNote`,...e})}var p=[0,25,50,75,100],m={screen:`boot`,name:``,pin:``,houses:[],houseName:null,task:null,noteOpen:!1,doneOpen:!1,busy:!1,banner:``,stale:!1,error:``},h=document.querySelector(`#app`);if(!h)throw Error(`Missing app root`);var g=h;function _(){return m.houses.find(e=>e.name===m.houseName)}function v(e){return e.replaceAll(`&`,`&amp;`).replaceAll(`<`,`&lt;`).replaceAll(`>`,`&gt;`).replaceAll(`"`,`&quot;`)}function y(e){var t,n,r;e.tasks=(t=e.tasks,n=t.filter(e=>!e.done),r=t.filter(e=>e.done),n.sort((e,t)=>e.deadlineIso&&t.deadlineIso?e.deadlineIso<t.deadlineIso?-1:e.deadlineIso>t.deadlineIso?1:e.row-t.row:e.deadlineIso&&!t.deadlineIso?-1:!e.deadlineIso&&t.deadlineIso?1:e.row-t.row),r.sort((e,t)=>e.row-t.row),[...n,...r]),e.done=e.tasks.filter(e=>e.done).length,e.open=e.tasks.length-e.done}function b(n){if(n instanceof a){if(n.status===401){localStorage.removeItem(e),localStorage.removeItem(t),m.screen=`pin`,m.pin=``,m.error=n.message,m.banner=``,m.stale=!1,E();return}if(n.status===409){m.stale=!0,m.banner=n.message,m.task=null,m.noteOpen=!1,E();return}m.banner=n.message,E()}else m.banner=`Something went wrong.`,E()}async function x(){if(!r())m.screen=`pin`,E();else{m.busy=!0,E();try{m.name=(await l()).name,m.houses=(await u()).houses,m.banner=``,m.stale=!1,m.error=``,m.houseName&&!m.houses.some(e=>e.name===m.houseName)?(m.houseName=null,m.screen=`home`):m.screen=m.houseName?`house`:`home`,m.task&&=_()?.tasks.find(e=>e.row===m.task?.row)??null}catch(e){b(e)}finally{m.busy=!1,E()}}}function S(e,t=!1){return`
    <div class="top">
      <div>
        ${t?`<button class="ghost" data-action="back" type="button">Houses</button>`:``}
        <h1 class="brand">${v(e)}</h1>
        <p class="who">Signed in as ${v(m.name||`crew`)}</p>
      </div>
      <div class="row-actions">
        <button class="plain" data-action="refresh" type="button" ${m.busy?`disabled`:``}>Refresh</button>
      </div>
    </div>
  `}function C(){if(!m.banner)return``;let e=m.stale?`<button data-action="refresh" type="button">Refresh</button>`:``;return`<div class="banner" role="alert">${v(m.banner)}${e}</div>`}function w(){let e=m.houses.map(e=>`
      <button class="house-card" data-house="${v(e.name)}" type="button">
        <h2>${v(e.name)}</h2>
        <div class="counts"><span>Open ${e.open}</span><span>Done ${e.done}</span></div>
      </button>`).join(``);return`
    ${S(`Paint Tasks`)}
    <div class="pull" id="pull" hidden></div>
    ${C()}
    <div class="house-list">${e||`<p class="muted">No houses yet.</p>`}</div>
  `}function T(e){var t;let n=e.paintLines.map(e=>`<li>${v(e)}</li>`).join(``),r=e.deadline?`<p class="deadline ${e.overdue?`overdue`:``}">Deadline ${v(e.deadline)}</p>`:``,i=e.notes?`<p class="notes">${v(e.notes)}</p>`:``;return`
    <button class="task-card ${e.done?`done`:``}" data-row="${e.row}" type="button">
      <div class="task-meta">
        <h2>${v(e.task)}</h2>
        <div class="pct">${(t=e.pct)==null?``:`${t}%`}</div>
      </div>
      <div class="muted">${v(e.who||`Unassigned`)}</div>
      ${n?`<ul class="paint">${n}</ul>`:``}
      ${r}
      ${i}
    </button>
  `}function E(){g.innerHTML=m.screen===`boot`?`<p class="muted">Loading…</p>`:m.screen===`pin`?function(){let e=[0,1,2,3].map(e=>`<span class="${m.pin.length>e?`on`:``}"></span>`).join(``),t=[`1`,`2`,`3`,`4`,`5`,`6`,`7`,`8`,`9`,`clear`,`0`,`go`].map(e=>e===`clear`?`<button class="plain" data-pin="clear" type="button">Clear</button>`:e===`go`?`<button data-action="login" type="button" ${m.busy?`disabled`:``}>Go</button>`:`<button class="plain" data-pin="${e}" type="button">${e}</button>`).join(``);return`
    <h1 class="brand">Paint Tasks</h1>
    <p class="muted">Sign in with your name and PIN.</p>
    ${m.error?`<div class="banner" role="alert">${v(m.error)}</div>`:``}
    <label for="name">Name</label>
    <input id="name" name="name" autocomplete="name" value="${v(m.name)}" />
    <div class="pin-dots" aria-label="PIN length ${m.pin.length}">${e}</div>
    <div class="pin-pad">${t}</div>
  `}():m.screen===`house`?function(){let e=_();if(!e)return w();let t=e.tasks.filter(e=>!e.done),n=e.tasks.filter(e=>e.done),r=n.length?`<button class="plain done-toggle" data-action="toggle-done" type="button">${m.doneOpen?`Hide`:`Show`} done (${n.length})</button>
       ${m.doneOpen?`<div class="task-list">${n.map(T).join(``)}</div>`:``}`:``;return`
    ${S(e.name,!0)}
    <div class="pull" id="pull" hidden></div>
    ${C()}
    <div class="task-list">${t.map(T).join(``)||`<p class="muted">No open tasks.</p>`}</div>
    ${r}
    ${m.task?function(e){let t=p.map(t=>`<button class="${e.pct===t?`current`:``}" data-pct="${t}" type="button" ${m.busy?`disabled`:``}>${t}%</button>`).join(``),n=m.noteOpen?`<label for="note">Add a note</label>
       <textarea id="note" maxlength="500" placeholder="What changed?"></textarea>
       <button data-action="save-note" type="button" ${m.busy?`disabled`:``}>Save note</button>`:`<button class="ghost" data-action="open-note" type="button">Add a note</button>`;return`
    <div class="panel" data-overlay="1">
      <div class="sheet" data-sheet="1">
        <h2>${v(e.task)}</h2>
        <p class="muted">${v(e.who||`Unassigned`)}</p>
        <div class="pct-grid">${t}</div>
        ${n}
        <button class="plain" data-action="close-sheet" type="button">Close</button>
      </div>
    </div>
  `}(m.task):``}
  `}():w()}async function D(){if(m.name=document.querySelector(`#name`)?.value.trim()||m.name,!m.name||m.pin.length!==4)m.error=`Enter your name and 4-digit PIN.`,E();else{m.busy=!0,E();try{let e=await c(m.name,m.pin);i(e.token,e.name),m.name=e.name,m.pin=``,m.error=``,await x()}catch(e){m.pin=``,m.busy=!1,m.error=e instanceof a?e.message:`Could not sign in.`,E()}}}async function O(e){let t=_(),n=m.task;if(t&&n){m.busy=!0,E();try{let r=await d({house:t.name,row:n.row,task:n.task,currentPct:n.pct,pct:e}),i=t.tasks.findIndex(e=>e.row===n.row);i>=0&&(t.tasks[i]=r.task),y(t),m.task=r.task,m.banner=``,m.stale=!1}catch(e){b(e)}finally{m.busy=!1,E()}}}async function k(){let e=_(),t=m.task,n=document.querySelector(`#note`);if(e&&t&&n){m.busy=!0,E();try{let r=await f({house:e.name,row:t.row,task:t.task,text:n.value}),i=e.tasks.findIndex(e=>e.row===t.row);i>=0&&(e.tasks[i]=r.task),m.task=r.task,m.noteOpen=!1,m.banner=``}catch(e){b(e)}finally{m.busy=!1,E()}}}g.addEventListener(`click`,e=>{let t=e.target,n=t.closest(`[data-pin]`);if(n){let e=document.querySelector(`#name`);e&&(m.name=e.value);let t=n.dataset.pin||``;t===`clear`?m.pin=``:m.pin.length<4&&(m.pin+=t),E();return}let r=t.closest(`[data-pct]`);if(r?.dataset.pct){O(Number(r.dataset.pct));return}let i=t.closest(`[data-action]`)?.dataset.action;if(i===`login`){D();return}if(i===`refresh`){x();return}if(i===`back`){m.screen=`home`,m.houseName=null,m.task=null,m.doneOpen=!1,E();return}if(i===`toggle-done`){m.doneOpen=!m.doneOpen,E();return}if(i===`open-note`){m.noteOpen=!0,E();return}if(i===`save-note`){k();return}if(i===`close-sheet`||t.dataset.overlay===`1`){m.task=null,m.noteOpen=!1,E();return}let a=t.closest(`[data-house]`);if(a?.dataset.house){m.houseName=a.dataset.house,m.screen=`house`,m.task=null,m.doneOpen=!1,E();return}let o=t.closest(`[data-row]`);if(o?.dataset.row){let e=_(),t=Number(o.dataset.row);m.task=e?.tasks.find(e=>e.row===t)??null,m.noteOpen=!1,E()}}),g.addEventListener(`input`,e=>{let t=e.target;t.id===`name`&&(m.name=t.value)});var A=0,j=!1;g.addEventListener(`touchstart`,e=>{window.scrollY>0||(A=e.touches[0]?.clientY??0,j=!0)},{passive:!0}),g.addEventListener(`touchmove`,e=>{if(!j)return;let t=document.querySelector(`#pull`),n=e.touches[0]?.clientY??0;t&&n-A>56&&(t.hidden=!1,t.textContent=`Pull to refresh`,t.classList.add(`show`))},{passive:!0}),g.addEventListener(`touchend`,()=>{let e=document.querySelector(`#pull`);e?.classList.contains(`show`)&&(e.classList.remove(`show`),e.hidden=!0,e.textContent=``,x()),j=!1}),E(),async function(){o().length>0?r()?await x():(m.screen=`pin`,m.name=localStorage.getItem(t)||``,E()):(m.screen=`pin`,m.error=`This copy of the app is not connected yet.`,E())}();
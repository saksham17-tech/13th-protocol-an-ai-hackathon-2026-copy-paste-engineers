// Shared runtime branch: chat + speech utilities
(function(){
function formatMsgTime(d){
  try {
    return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(d || new Date());
  } catch {
    const x = d || new Date();
    let h = x.getHours(), m = x.getMinutes();
    const ap = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return h + ':' + String(m).padStart(2, '0') + ' ' + ap;
  }
}

function escapeHtml(s){
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
/** Escape HTML first, then allow only <b>, <br>, and <em>. */
function formatChatText(text){
  let h = escapeHtml(text);
  h = h.replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
  h = h.replace(/\*([^*]+)\*/g, '<em>$1</em>');
  h = h.replace(/(^|\n)[•\*]\s+/g, '$1• ');
  h = h.replace(/\n/g, '<br>');
  h = h.replace(/<(?!\/?b\b|\/?em\b|br\b)[^>]*>/gi, '');
  return h;
}
function setBubbleHtml(bubble, text){
  while (bubble.firstChild) bubble.removeChild(bubble.firstChild);
  const html = formatChatText(text);
  const range = document.createRange();
  range.selectNodeContents(bubble);
  bubble.appendChild(range.createContextualFragment(html));
}
function setBotAvatar(avatar, logId){
  while (avatar.firstChild) avatar.removeChild(avatar.firstChild);
  if (logId === 'ovulaLog') {
    const video = document.createElement('video');
    video.className = 'msg-avatar-lotus';
    video.autoplay = true; video.muted = true; video.loop = true; video.playsInline = true;
    video.setAttribute('aria-hidden', 'true');
    const source = document.createElement('source');
    source.src = '/assets/ovula-lotus.mp4'; source.type = 'video/mp4';
    video.appendChild(source);
    const icon = document.createElement('i');
    icon.className = 'fa-solid fa-spa msg-avatar-lotus-fallback';
    icon.setAttribute('aria-hidden', 'true');
    avatar.append(video, icon);
    return;
  }
  const img = document.createElement('img');
  img.className = 'msg-avatar-img';
  img.src = '/assets/vyora-logo.png'; img.alt = 'VYORA'; img.width = 40; img.height = 40;
  img.onerror = function(){ this.onerror=null; this.src='/assets/vyora-avatar.svg'; };
  avatar.appendChild(img);
}
function addMsg(logId, cls, text){
  const log = document.getElementById(logId);
  if (!log) return null;
  const isBot = cls === 'bot';
  const isSystem = cls === 'system';
  if (isSystem) {
    const d = document.createElement('div');
    d.className = 'msg-row system';
    d.textContent = text;
    log.appendChild(d);
    log.scrollTop = log.scrollHeight;
    return d;
  }
  const row = document.createElement('div');
  row.className = 'msg-row ' + (isBot ? 'bot' : 'user');
  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  avatar.setAttribute('aria-hidden', 'true');
  if (isBot) {
    setBotAvatar(avatar, logId);
  } else {
    {
      const img = document.createElement('img');
      img.className = 'msg-avatar-img';
      img.src = '/assets/user-avatar.svg'; img.alt = 'You'; img.width = 36; img.height = 36;
      avatar.appendChild(img);
    }

  }

  const col = document.createElement('div');
  col.className = 'msg-col';
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble';
  setBubbleHtml(bubble, text);
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  meta.textContent = formatMsgTime();
  col.append(bubble, meta);

  if (isBot) row.append(avatar, col);
  else row.append(col, avatar);

  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return row;
}

/** Compact typing indicator — loader sized like the avatar (~36px). */
function addTypingMsg(logId){
  const log = document.getElementById(logId);
  if (!log) return null;
  const row = document.createElement('div');
  row.className = 'msg-row bot typing';
  row.setAttribute('aria-live', 'polite');
  row.setAttribute('aria-label', logId === 'ovulaLog' ? 'OVULA is thinking' : 'VYORA is thinking');

  const avatar = document.createElement('div');
  avatar.className = 'msg-avatar';
  setBotAvatar(avatar, logId);

  const col = document.createElement('div');
  col.className = 'msg-col';
  const bubble = document.createElement('div');
  bubble.className = 'msg-bubble typing-bubble';
  const loader = document.createElement('div');
  loader.className = 'msg-loader';
  {
    const img = document.createElement('img');
    img.className = 'msg-loader-icon';
    img.src = '/assets/loading_animation.svg'; img.alt = ''; img.width = 28; img.height = 28; img.decoding = 'async';
    img.onerror = function(){ this.style.display = 'none'; };
    loader.appendChild(img);
  }

  const text = document.createElement('div');
  text.className = 'msg-typing-text';
  text.hidden = true;
  bubble.append(loader, text);
  const meta = document.createElement('div');
  meta.className = 'msg-meta';
  meta.textContent = formatMsgTime();
  col.append(bubble, meta);

  row.append(avatar, col);
  log.appendChild(row);
  log.scrollTop = log.scrollHeight;
  return row;
}

function setTypingText(el, value){
  if (!el) return;
  const loader = el.querySelector('.msg-loader');
  const text = el.querySelector('.msg-typing-text');
  const bubble = el.querySelector('.msg-bubble');
  if (text) {
    text.hidden = false;
    text.textContent = value;
  } else if (bubble) {
    bubble.textContent = value;
  }
  if (loader) loader.hidden = true;
  el.classList.remove('typing');
  el.removeAttribute('aria-label');
  if (bubble) bubble.classList.remove('typing-bubble');
  const log = el.closest('.chat-log') || el.parentElement;
  if (log) log.scrollTop = log.scrollHeight;
}

function speakWithOrb(text, orb, status){
  if(!orb) return;
  orb.classList.remove("think","listen","lip-open","lip-shut");
  orb.classList.add("talk");
  // Do not show "Speaking…" — the face + equalizer express it
  if(status){ status.dataset.prev = status.textContent; status.textContent = ""; }

  let lipTimer = null;
  const clearLip = () => {
    if(lipTimer){ clearInterval(lipTimer); lipTimer = null; }
    orb.classList.remove("lip-open","lip-shut","talk");
    if(status) status.textContent = "Ready";
  };

  const startFallbackLip = () => {
    // Approximate lip flaps when boundary events are unavailable
    let open = false;
    lipTimer = setInterval(() => {
      open = !open;
      orb.classList.toggle("lip-open", open);
      orb.classList.toggle("lip-shut", !open);
    }, 140);
  };

  try{
    if("speechSynthesis" in window){
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(String(text || ""));
      u.rate = 1.02;
      u.pitch = 1.05;
      // Boundary events drive more natural lip sync when the engine supports them
      let gotBoundary = false;
      u.onboundary = (ev) => {
        if(ev.name === "word" || ev.name === "sentence"){
          gotBoundary = true;
          if(lipTimer){ clearInterval(lipTimer); lipTimer = null; }
          orb.classList.add("lip-open");
          orb.classList.remove("lip-shut");
          setTimeout(() => {
            if(orb.classList.contains("talk")){
              orb.classList.remove("lip-open");
              orb.classList.add("lip-shut");
            }
          }, 90);
        }
      };
      u.onstart = () => {
        setTimeout(() => { if(!gotBoundary && orb.classList.contains("talk")) startFallbackLip(); }, 400);
      };
      u.onend = clearLip;
      u.onerror = clearLip;
      window.speechSynthesis.speak(u);
    } else {
      startFallbackLip();
      setTimeout(clearLip, Math.min(4500, 1200 + String(text||"").length * 35));
    }
  }catch(e){
    startFallbackLip();
    setTimeout(clearLip, 1500);
  }
}
function wireChat(inputId, sendId, logId, orbId, replyFn){
  const input=document.getElementById(inputId), orb=document.getElementById(orbId);
  const status=document.getElementById(orbId+"Status");
  const sendBtn=document.getElementById(sendId);
  let busy=false;
  async function send(){
    const val=input.value.trim();
    if(!val || busy) return;
    busy=true;
    if(sendBtn) sendBtn.disabled=true;
    addMsg(logId,"user",val); input.value="";
    orb.classList.remove("talk","listen");
    orb.classList.add("think");
    if(status) status.textContent="Thinking…";
    const typing=addTypingMsg(logId);
    try {
      const reply=await replyFn(val, {
        onDelta(chunk, full){
          setTypingText(typing, full);
        }
      });
      orb.classList.remove("think");
      if(typing) setTypingText(typing, reply);
      else addMsg(logId,"bot",reply);
      speakWithOrb(reply, orb, status);
    } catch(e) {
      orb.classList.remove("think");
      if(status) status.textContent="Error";
      const reply=e?.message || "I couldn't connect to the AI service right now.";
      if(typing) setTypingText(typing, reply);
      else addMsg(logId,"bot",reply);
    } finally {
      busy=false;
      if(sendBtn) sendBtn.disabled=false;
      if(status && status.textContent==="Thinking…") status.textContent="Ready";
    }
  }
  sendBtn?.addEventListener("click",send);
  input.addEventListener("keydown",e=>{if(e.key==="Enter")send();});
  return {send};
}

function wireMic(btnId, inputId, orbId, onVoice){
  const btn=document.getElementById(btnId), input=document.getElementById(inputId);
  const orb=document.getElementById(orbId), status=document.getElementById(orbId+"Status");
  const SR = window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!SR){ btn.addEventListener("click",()=>alert("Voice input isn't supported in this browser — please type instead.")); return; }
  const rec=new SR(); rec.lang="en-US"; rec.interimResults=false; rec.continuous=false;
  let on=false;
  btn.addEventListener("click",()=>{
    if(on){ rec.stop(); return; }
    try{ rec.start(); on=true; btn.classList.add("on"); orb.classList.add("listen"); if(status) status.textContent="Listening…"; }catch(e){}
  });
  rec.onresult=(e)=>{
    const transcript=e.results[0][0].transcript.trim();
    input.value=transcript;
    if(typeof onVoice==='function') onVoice(transcript);
  };
  rec.onend=()=>{ on=false; btn.classList.remove("on"); orb.classList.remove("listen"); if(status) status.textContent="Ready"; };
  rec.onerror=()=>{ on=false; btn.classList.remove("on"); orb.classList.remove("listen"); if(status) status.textContent="Ready"; };
}
function triggerWave(id){
  const el=document.getElementById(id); if(!el) return;
  el.classList.add("show");
  el.addEventListener("animationend",()=>el.classList.remove("show"),{once:true});
}
function navigate(target){
  const b=document.querySelector('[data-target="'+target+'"]');
  if(b) b.click();
  else { const v=document.getElementById(target); if(v) v.classList.add('active'); }
}
window.VyoraCore={addMsg,addTypingMsg,setTypingText,speakWithOrb,wireChat,wireMic,triggerWave,navigate};
})();

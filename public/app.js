const $ = s => document.querySelector(s);
const login = $("#login"), app = $("#app"), notice = $("#notice");
async function api(path, options={}) {
  const response = await fetch(path,{...options,headers:{"content-type":"application/json",...(options.headers||{})}});
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`);
  return data;
}
function showApp(on){login.classList.toggle("hidden",on);app.classList.toggle("hidden",!on);$("#logout").classList.toggle("hidden",!on);}
$("#login-form").addEventListener("submit",async e=>{
  e.preventDefault(); $("#login-error").textContent="";
  try {await api("/api/login",{method:"POST",body:JSON.stringify({password:$("#password").value})});showApp(true);await load();}
  catch(err){$("#login-error").textContent=err.message;}
});
$("#logout").addEventListener("click",async()=>{await api("/api/logout",{method:"POST"});showApp(false);});
$("#bootstrap").addEventListener("click",async()=>{try{const r=await api("/api/bootstrap",{method:"POST"});notice.textContent=r.message;await load();}catch(e){notice.textContent=e.message;}});
$("#refresh").addEventListener("click",()=>load());
$("#project-form").addEventListener("submit",async e=>{
  e.preventDefault();const f=new FormData(e.target);
  try{await api("/api/projects",{method:"POST",body:JSON.stringify(Object.fromEntries(f))});e.target.reset();notice.textContent="Proyek dibuat.";await load();}
  catch(err){notice.textContent=err.message;}
});
$("#task-form").addEventListener("submit",async e=>{
  e.preventDefault();const f=new FormData(e.target);
  try{const r=await api("/api/tasks",{method:"POST",body:JSON.stringify(Object.fromEntries(f))});e.target.reset();notice.textContent=`Tugas dibuat: ${r.status}`;await load();}
  catch(err){notice.textContent=err.message;}
});
async function load(){
  try{
    const [overview,agents,tasks,projects]=await Promise.all([
      api("/api/overview"),api("/api/agents"),api("/api/tasks"),api("/api/projects")
    ]);
    $("#agent-count").textContent=overview.agents;$("#project-count").textContent=overview.projects;
    $("#task-count").textContent=overview.tasks.reduce((n,x)=>n+x.n,0);
    $("#agents").innerHTML=agents.agents.map(a=>`<tr><td>${esc(a.name)}</td><td>${esc(a.division)}</td><td>${esc(a.specialty)}</td><td>${esc(a.provider)}</td><td>${esc(a.status)}</td></tr>`).join("");
    $("#agent-select").innerHTML='<option value="">Belum ditentukan</option>'+agents.agents.map(a=>`<option value="${esc(a.id)}">${esc(a.name)} — ${esc(a.division)}</option>`).join("");
    $("#tasks").innerHTML=tasks.tasks.map(t=>`<tr><td>${esc(t.title)}</td><td>${esc(t.agent_name||"Belum ditentukan")}</td><td>${esc(t.status)}</td><td>${esc(t.priority)}</td><td>${esc(t.created_at)}</td></tr>`).join("");
    $("#projects").innerHTML=projects.projects.map(p=>`<div class="project"><strong>${esc(p.title)}</strong><div class="muted">${esc(p.genre||"Genre belum ditentukan")} · ${esc(p.status)}</div></div>`).join("")||'<p class="muted">Belum ada proyek.</p>';
  }catch(e){notice.textContent=e.message;if(e.message==="Unauthorized")showApp(false);}
}
function esc(value){return String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));}
api("/api/overview").then(()=>{showApp(true);return load();}).catch(()=>{});

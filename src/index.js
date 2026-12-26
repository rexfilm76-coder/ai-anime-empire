import { seedAgents } from "./agents.js";
import { createSession, validSession, sessionCookie, clearCookie } from "./auth.js";

const json = (data, status=200, headers={}) => new Response(JSON.stringify(data), {
  status, headers: {"content-type":"application/json; charset=utf-8", ...headers}
});
const id = () => crypto.randomUUID();
const nowIso = () => new Date().toISOString();

async function log(db, actor, action, entityType=null, entityId=null, details=null) {
  await db.prepare(`INSERT INTO activity_logs(actor,action,entity_type,entity_id,details) VALUES(?,?,?,?,?)`)
    .bind(actor,action,entityType,entityId,details ? JSON.stringify(details) : null).run();
}
async function requireAuth(request, env) {
  return validSession(request, env.SESSION_SECRET);
}
async function route(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  if (path === "/api/health" && request.method === "GET") {
    return json({ok:true,app:env.APP_NAME || "AI ANIME EMPIRE",environment:env.ENVIRONMENT || "development",time:nowIso()});
  }
  if (path === "/api/login" && request.method === "POST") {
    if (!env.CEO_PASSWORD || !env.SESSION_SECRET) return json({error:"CEO_PASSWORD dan SESSION_SECRET belum dikonfigurasi."},503);
    const ip = request.headers.get("CF-Connecting-IP") || "local";
    if (env.LOGIN_LIMITER && !(await env.LOGIN_LIMITER.limit({key:ip})).success)
      return json({error:"Terlalu banyak percobaan. Coba lagi 1 menit lagi."},429,{"retry-after":"60"});
    const body = await request.json().catch(()=>null);
    if (!body || typeof body.password !== "string" || body.password.length > 256) return json({error:"Input tidak valid."},400);
    if (body.password !== env.CEO_PASSWORD) return json({error:"Password salah."},401);
    const token = await createSession(env.SESSION_SECRET);
    return json({ok:true},200,{ "set-cookie":sessionCookie(token) });
  }
  if (path === "/api/logout" && request.method === "POST") {
    return json({ok:true},200,{"set-cookie":clearCookie});
  }
  if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
  if (!(await requireAuth(request,env))) return json({error:"Unauthorized"},401);

  if (path === "/api/bootstrap" && request.method === "POST") {
    await seedAgents(env.DB);
    await log(env.DB,"CEO","bootstrap");
    return json({ok:true,message:"Agent roster berhasil diinisialisasi."});
  }
  if (path === "/api/agents" && request.method === "GET") {
    const {results=[]} = await env.DB.prepare(`SELECT id,name,role,division,specialty,provider,model,status,created_at FROM agents ORDER BY division,name`).all();
    return json({agents:results});
  }
  if (path === "/api/projects" && request.method === "GET") {
    const {results=[]} = await env.DB.prepare(`SELECT * FROM projects ORDER BY created_at DESC LIMIT 100`).all();
    return json({projects:results});
  }
  if (path === "/api/projects" && request.method === "POST") {
    const body = await request.json().catch(()=>null);
    if (!body || typeof body.title !== "string" || !body.title.trim() || body.title.length > 160) return json({error:"Judul proyek wajib diisi (maks. 160 karakter)."},400);
    const projectId = id();
    await env.DB.prepare(`INSERT INTO projects(id,title,genre,description) VALUES(?,?,?,?)`)
      .bind(projectId,body.title.trim(),String(body.genre||"").slice(0,80),String(body.description||"").slice(0,5000)).run();
    await log(env.DB,"CEO","project_created","project",projectId,{title:body.title.trim()});
    return json({ok:true,id:projectId},201);
  }
  if (path === "/api/tasks" && request.method === "GET") {
    const {results=[]} = await env.DB.prepare(`SELECT t.*,a.name AS agent_name,p.title AS project_title
      FROM tasks t LEFT JOIN agents a ON a.id=t.agent_id LEFT JOIN projects p ON p.id=t.project_id
      ORDER BY t.created_at DESC LIMIT 100`).all();
    return json({tasks:results});
  }
  if (path === "/api/tasks" && request.method === "POST") {
    const body = await request.json().catch(()=>null);
    if (!body || typeof body.title !== "string" || !body.title.trim() || typeof body.description !== "string" || !body.description.trim()) return json({error:"Judul dan deskripsi tugas wajib diisi."},400);
    if (body.title.length > 160 || body.description.length > 5000) return json({error:"Input terlalu panjang."},400);
    const taskId = id();
    const agent = body.agent_id ? await env.DB.prepare("SELECT id FROM agents WHERE id=?").bind(body.agent_id).first() : null;
    if (body.agent_id && !agent) return json({error:"Agent tidak ditemukan."},404);
    const project = body.project_id ? await env.DB.prepare("SELECT id FROM projects WHERE id=?").bind(body.project_id).first() : null;
    if (body.project_id && !project) return json({error:"Proyek tidak ditemukan."},404);
    const priority = ["low","normal","high","urgent"].includes(body.priority) ? body.priority : "normal";
    await env.DB.prepare(`INSERT INTO tasks(id,project_id,agent_id,title,description,priority,status) VALUES(?,?,?,?,?,?,?)`)
      .bind(taskId,body.project_id||null,body.agent_id||null,body.title.trim(),body.description.trim(),priority,"pending").run();
    await log(env.DB,"CEO","task_created","task",taskId,{agent_id:body.agent_id||null});
    // Queue is optional at runtime; task remains recorded even if queue is not configured.
    if (env.TASK_QUEUE) {
      await env.TASK_QUEUE.send({task_id:taskId,created_at:nowIso()});
      await env.DB.prepare("UPDATE tasks SET status='queued',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(taskId).run();
    }
    return json({ok:true,id:taskId,status:env.TASK_QUEUE ? "queued" : "pending"},201);
  }
  if (path === "/api/overview" && request.method === "GET") {
    const [agents,projects,tasks] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) AS n FROM agents").first(),
      env.DB.prepare("SELECT COUNT(*) AS n FROM projects").first(),
      env.DB.prepare("SELECT status,COUNT(*) AS n FROM tasks GROUP BY status").all()
    ]);
    return json({agents:agents?.n||0,projects:projects?.n||0,tasks:tasks.results||[]});
  }
  return json({error:"Not found"},404);
}

export default {
  async fetch(request, env) {
    try {
      if (new URL(request.url).pathname === "/telegram" && request.method === "POST") {
        return await telegram(request,env);
      }
      return await route(request,env);
    } catch (error) {
      console.error("Request failed",error);
      return json({error:"Internal server error"},500);
    }
  },
  async queue(batch, env) {
    for (const message of batch.messages) {
      const taskId = message.body?.task_id;
      if (!taskId) { message.ack(); continue; }
      // This starter records queue delivery. It does not call paid model APIs yet.
      await env.DB.prepare("UPDATE tasks SET status='in_progress',updated_at=CURRENT_TIMESTAMP WHERE id=? AND status='queued'").bind(taskId).run();
      await log(env.DB,"queue","task_received","task",taskId);
      message.ack();
    }
  }
};

async function telegram(request,env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID || !env.TELEGRAM_WEBHOOK_SECRET) return json({error:"Telegram belum dikonfigurasi."},503);
  if (request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.TELEGRAM_WEBHOOK_SECRET) return json({error:"Unauthorized"},401);
  const update = await request.json().catch(()=>null);
  const message = update?.message;
  const chatId = String(message?.chat?.id || "");
  const text = String(message?.text || "").trim();
  if (chatId !== String(env.TELEGRAM_CHAT_ID)) return json({ok:true});
  let reply = "Perintah tersedia: /start, /status, /agents";
  if (text === "/start") reply = "AI ANIME EMPIRE aktif. Perintah: /status dan /agents.";
  if (text === "/status") {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM agents").first();
    const tasks = await env.DB.prepare("SELECT COUNT(*) AS n FROM tasks").first();
    reply = `AI ANIME EMPIRE\nAgent terdaftar: ${row?.n||0}\nTotal tugas: ${tasks?.n||0}`;
  }
  if (text === "/agents") {
    const row = await env.DB.prepare("SELECT division,COUNT(*) AS n FROM agents GROUP BY division ORDER BY division").all();
    reply = "Agent per divisi:\n" + (row.results||[]).map(x=>`${x.division}: ${x.n}`).join("\n");
  }
  const telegramUrl = `https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`;
  await fetch(telegramUrl,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({chat_id:chatId,text:reply})});
  return json({ok:true});
}

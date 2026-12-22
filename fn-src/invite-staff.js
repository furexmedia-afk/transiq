// ../kh-supabase/functions/invite-staff/index.ts
var {  createClient  } = globalThis.__deps["jsr:@supabase/supabase-js@2"]
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
var ALLOWED_ROLES = /* @__PURE__ */ new Set(["owner", "dispatch", "billing"]);
var EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}
globalThis.__fnHandler = (async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json({ error: "Missing Authorization header" }, 401);
  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json({ error: "Function is missing Supabase env configuration" }, 500);
  }
  const callerClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  const {
    data: { user: caller },
    error: callerError
  } = await callerClient.auth.getUser();
  if (callerError || !caller) return json({ error: "Invalid or expired session" }, 401);
  const admin = createClient(supabaseUrl, serviceRoleKey);
  const { data: callerRoles, error: rolesError } = await admin.from("user_roles").select("role").eq("user_id", caller.id);
  if (rolesError) return json({ error: `Role lookup failed: ${rolesError.message}` }, 500);
  const callerIsOwner = (callerRoles ?? []).some((row) => row.role === "owner");
  if (!callerIsOwner) return json({ error: "Owner role required to invite staff" }, 403);
  let body;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Request body must be JSON" }, 400);
  }
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";
  if (!EMAIL_PATTERN.test(email)) return json({ error: "A valid email is required" }, 400);
  if (fullName.length < 2) return json({ error: "Full name is required" }, 400);
  if (!ALLOWED_ROLES.has(role)) return json({ error: "Role must be one of: owner, dispatch, billing" }, 400);
  const origin = req.headers.get("origin") ?? "http://localhost:5173";
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    data: { full_name: fullName, role },
    redirectTo: `${origin}/admin/login`
  });
  if (error) {
    const msg = /already|exists|registered/i.test(error.message) ? "That email already has an account \u2014 assign roles from the Staff list instead." : error.message;
    return json({ error: msg }, 400);
  }
  return json({ ok: true, user_id: data.user?.id ?? null, email });
});

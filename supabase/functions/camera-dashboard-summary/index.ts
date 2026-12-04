import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Method not allowed" });
  try {
    const url = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const token = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
    if (!token) return reply(401, { error: "Missing bearer token" });
    const authClient = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: auth, error: authError } = await authClient.auth.getUser(token);
    if (authError || !auth.user) return reply(401, { error: "Invalid or expired session" });

    const db = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: gps, error: gpsError } = await db.from("gps_platform_admins").select("user_id").eq("user_id", auth.user.id).maybeSingle();
    if (gpsError) throw gpsError;
    const { data: access, error: accessError } = await db.from("sdp_user_access")
      .select("role,account_status,scope_type,scope_value,full_name")
      .eq("user_id", auth.user.id).maybeSingle();
    if (accessError) throw accessError;
    if (!gps && (!access || access.account_status !== "active" ||
      !["camera_admin","lga_camera_coordinator","ward_camera_focal_officer"].includes(access.role))) {
      return reply(403, { error: "Active camera administration access is required." });
    }

    const scope = gps ? { role: "gps_admin", scope_type: "state", scope_value: null } : access!;
    if (scope.role === "camera_admin" && scope.scope_type !== "state") return reply(403, { error: "State Camera Administrator must have statewide scope." });
    if (scope.role === "lga_camera_coordinator" && scope.scope_type !== "lga") return reply(403, { error: "LGA Camera Coordinator must have one LGA scope." });
    if (scope.role === "ward_camera_focal_officer" && scope.scope_type !== "ward") return reply(403, { error: "Ward Camera Focal Officer must have one ward scope." });

    let puQuery = db.from("benue_polling_units").select("id,lga_name,ward_name,ward_code,full_code,pu_name").eq("verification_status","verified");
    if (scope.scope_type === "lga") puQuery = puQuery.eq("lga_name", scope.scope_value);
    if (scope.scope_type === "ward") {
      const parts = String(scope.scope_value || "").split("|");
      if (parts.length !== 2) return reply(403, { error: "Ward scope is invalid." });
      puQuery = puQuery.eq("lga_name", parts[0]).eq("ward_code", parts[1]);
    }
    const { data: pus, error: puError } = await puQuery;
    if (puError) throw puError;
    const puIds = (pus || []).map((p: any) => p.id);

    let assignmentsQuery = db.from("camera_assignments")
      .select("id,camera_device_id,polling_unit_id,polling_unit_code,polling_unit_name,ward_name,lga_name,assigned_user_id,assignment_status,created_at")
      .order("created_at", { ascending: false }).limit(300);
    if (scope.scope_type !== "state") assignmentsQuery = assignmentsQuery.in("polling_unit_id", puIds.length ? puIds : ["00000000-0000-0000-0000-000000000000"]);
    const { data: assignments, error: assignmentError } = await assignmentsQuery;
    if (assignmentError) throw assignmentError;

    const { data: allDevices, error: deviceError } = await db.from("camera_devices")
      .select("id,device_code,device_name,device_type,connection_method,device_status,last_seen_at,last_connection_status,created_at,registered_by,owner_user_id")
      .order("created_at", { ascending: false }).limit(500);
    if (deviceError) throw deviceError;
    const assignedCameraIds = new Set((assignments || []).map((a: any) => a.camera_device_id));
    const devices = scope.scope_type === "state" ? (allDevices || []) :
      (allDevices || []).filter((d: any) => assignedCameraIds.has(d.id) || d.registered_by === auth.user.id || d.owner_user_id === auth.user.id);

    const { data: allOperators, error: operatorsError } = await db.from("sdp_user_access")
      .select("user_id,full_name,email,role,account_status,scope_type,scope_value")
      .eq("role","camera_operator").eq("account_status","active").order("full_name");
    if (operatorsError) throw operatorsError;
    const puCodes = new Set((pus || []).map((p: any) => p.full_code));
    const operators = scope.scope_type === "state" ? (allOperators || []) :
      (allOperators || []).filter((o: any) =>
        o.scope_type === "lga" && o.scope_value === scope.scope_value ||
        o.scope_type === "ward" && o.scope_value === scope.scope_value ||
        o.scope_type === "polling_unit" && puCodes.has(o.scope_value)
      );

    const visibleEntityIds = new Set([
      ...devices.map((d: any) => d.id),
      ...(assignments || []).map((a: any) => a.id)
    ]);
    const { data: allAudit, error: auditError } = await db.from("camera_device_audit")
      .select("id,entity_type,entity_id,operation,changed_at,changed_by")
      .order("changed_at", { ascending: false }).limit(200);
    if (auditError) throw auditError;
    const audit = scope.scope_type === "state" ? (allAudit || []).slice(0,20) :
      (allAudit || []).filter((a: any) => visibleEntityIds.has(a.entity_id)).slice(0,20);

    const counts = {
      total_devices: devices?.length || 0,
      pending_devices: devices?.filter((d: any) => d.device_status === "pending").length || 0,
      approved_devices: devices?.filter((d: any) => d.device_status === "approved").length || 0,
      online_devices: devices?.filter((d: any) => d.last_connection_status === "online").length || 0,
      offline_devices: devices?.filter((d: any) => d.last_connection_status === "offline" || d.last_connection_status === "error").length || 0,
      active_assignments: assignments?.filter((a: any) => a.assignment_status === "active").length || 0,
      pending_assignments: assignments?.filter((a: any) => a.assignment_status === "pending").length || 0,
      operators: operators?.length || 0,
    };
    return reply(200, {
      success: true,
      scope: { role: scope.role, scope_type: scope.scope_type, scope_value: scope.scope_value, full_name: scope.full_name || auth.user.email },
      counts, devices: devices || [], assignments: assignments || [], operators: operators || [],
      polling_units: (pus || []).slice(0, 500), audit: audit || [], generated_at: new Date().toISOString(),
    });
  } catch (e) {
    console.error("camera-dashboard-summary", e);
    return reply(400, { error: e instanceof Error ? e.message : "Request failed" });
  }
});

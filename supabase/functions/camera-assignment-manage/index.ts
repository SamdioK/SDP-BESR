const corsHeaders={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type","Access-Control-Allow-Methods":"POST, OPTIONS"};
const jsonResponse=(status:number,payload:Record<string,unknown>)=>new Response(JSON.stringify(payload),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});
const getEnv=(n:string)=>{const v=Deno.env.get(n);if(!v)throw new Error("Missing server environment variable: "+n);return v;};
const adminClient=()=>createClient(getEnv("SUPABASE_URL"),getEnv("SUPABASE_SERVICE_ROLE_KEY"),{auth:{autoRefreshToken:false,persistSession:false}});
const authenticate=async(req:Request)=>{const m=(req.headers.get("Authorization")||"").match(/^Bearer\\s+(.+)$/i);if(!m)return {error:"Missing bearer token",status:401 as const};const client=adminClient();const {data,error}=await client.auth.getUser(m[1]);if(error||!data.user)return {error:"Invalid or expired session",status:401 as const};return {user:data.user,client};};
const requireCameraAdmin=async(db:ReturnType<typeof adminClient>,id:string)=>{const {data:gps,error:ge}=await db.from("gps_platform_admins").select("user_id").eq("user_id",id).maybeSingle();if(ge)throw ge;if(gps)return true;const {data,error}=await db.from("sdp_user_access").select("user_id").eq("user_id",id).eq("role","camera_admin").eq("account_status","active").eq("scope_type","state").maybeSingle();if(error)throw error;return !!data;};
const isUuid=(v:unknown):v is string=>typeof v==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
const parseBody=async(req:Request)=>{try{const b=await req.json();if(!b||typeof b!=="object"||Array.isArray(b))throw 0;return b as Record<string,unknown>;}catch{throw new Error("Invalid JSON request body");}};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return jsonResponse(405, { error: "Method not allowed" });

  try {
    const auth = await authenticate(req);
    if ("error" in auth) return jsonResponse(auth.status, { error: auth.error });

    const client = adminClient();
    const { data: gps } = await client.from("gps_platform_admins").select("user_id").eq("user_id", auth.user.id).maybeSingle();
    const { data: access } = await client.from("sdp_user_access").select("role,account_status,scope_type,scope_value").eq("user_id", auth.user.id).maybeSingle();
    const role = gps ? "gps_admin" : access?.role;
    if (!gps && (!access || access.account_status !== "active" || !["camera_admin","lga_camera_coordinator","ward_camera_focal_officer"].includes(String(role)))) {
      return jsonResponse(403, { error: "Active camera administration access required" });
    }
    const body = await parseBody(req);
    const action = body.action;

    if (action === "create") {
      if (!isUuid(body.camera_device_id) || !isUuid(body.polling_unit_id) || (body.assigned_user_id && !isUuid(body.assigned_user_id))) {
        return jsonResponse(422, { error: "camera_device_id and polling_unit_id must be UUIDs; assigned_user_id is optional" });
      }

      const { data: camera, error: cameraError } = await client
        .from("camera_devices")
        .select("id, device_status")
        .eq("id", body.camera_device_id)
        .maybeSingle();
      if (cameraError) throw new Error("Could not load camera");
      if (!camera) return jsonResponse(404, { error: "Camera not found" });
      if (camera.device_status !== "approved") {
        return jsonResponse(409, { error: "Only approved cameras can be assigned" });
      }

      const { data: pu, error: puError } = await client
        .from("benue_polling_units")
        .select("id, full_code, lga_name, ward_name, pu_name, verification_status")
        .eq("id", body.polling_unit_id)
        .eq("verification_status", "verified")
        .maybeSingle();
      if (puError) throw new Error("Could not verify polling unit");
      if (!pu) return jsonResponse(422, { error: "Polling unit not found or not verified" });
      if (!gps && access?.scope_type === "lga" && access.scope_value !== pu.lga_name) return jsonResponse(403, { error: "Polling unit is outside your LGA scope" });
      if (!gps && access?.scope_type === "ward") {
        const [lga, ward] = String(access.scope_value || "").split("|");
        if (pu.lga_name !== lga || String(pu.ward_code || "") !== ward) return jsonResponse(403, { error: "Polling unit is outside your ward scope" });
      }

      let assignedOperatorId: string | null = null;
      if (body.assigned_user_id) {
        const { data: operatorAccess, error: accessError } = await client
          .from("sdp_user_access")
          .select("user_id,scope_type,scope_value")
          .eq("user_id", String(body.assigned_user_id))
          .eq("role", "camera_operator")
          .eq("account_status", "active")
          .maybeSingle();
        if (accessError) throw new Error("Could not verify camera operator access");
        if (!operatorAccess) return jsonResponse(422, { error: "Assigned account must have active Camera Operator access" });
        const allowed = operatorAccess.scope_type === "state" ||
          (operatorAccess.scope_type === "lga" && operatorAccess.scope_value === pu.lga_name) ||
          (operatorAccess.scope_type === "ward" && operatorAccess.scope_value === pu.lga_name + "|" + pu.ward_code) ||
          (operatorAccess.scope_type === "polling_unit" && operatorAccess.scope_value === pu.full_code);
        if (!allowed) return jsonResponse(403, { error: "Operator is not authorised for this polling unit" });
        assignedOperatorId = operatorAccess.user_id;
      }

      const { data, error } = await client
        .from("camera_assignments")
        .insert({
          camera_device_id: camera.id,
          polling_unit_id: pu.id,
          polling_unit_code: pu.full_code,
          polling_unit_name: pu.pu_name,
          ward_name: pu.ward_name,
          lga_name: pu.lga_name,
          assigned_user_id: assignedOperatorId,
          assignment_status: "pending",
          created_by: auth.user.id,
        })
        .select("*")
        .single();

      if (error) {
        console.error("assignment create failed", error.message);
        return jsonResponse(500, { error: "Could not create assignment" });
      }
      return jsonResponse(201, { success: true, assignment: data });
    }

    if (action === "activate" || action === "suspend" || action === "end") {
      if (!["gps_admin","camera_admin"].includes(String(role))) return jsonResponse(403, { error: "Only statewide Camera Administrator can approve, suspend or end deployments" });
      if (!isUuid(body.assignment_id)) return jsonResponse(422, { error: "assignment_id must be a UUID" });
      const { data: assignment, error: readError } = await client
        .from("camera_assignments")
        .select("id, camera_device_id, polling_unit_id, assignment_status")
        .eq("id", body.assignment_id)
        .maybeSingle();
      if (readError) throw new Error("Could not load assignment");
      if (!assignment) return jsonResponse(404, { error: "Assignment not found" });

      if (action === "activate") {
        const { data: camera } = await client
          .from("camera_devices")
          .select("device_status")
          .eq("id", assignment.camera_device_id)
          .maybeSingle();
        if (!camera || camera.device_status !== "approved") {
          return jsonResponse(409, { error: "Camera must be approved before activation" });
        }
        const { data: pu } = await client
          .from("benue_polling_units")
          .select("id")
          .eq("id", assignment.polling_unit_id)
          .eq("verification_status", "verified")
          .maybeSingle();
        if (!pu) return jsonResponse(409, { error: "Polling unit is no longer verified" });
      }

      const next = action === "activate" ? "active" : action === "suspend" ? "suspended" : "ended";
      const update: Record<string, unknown> = { assignment_status: next };
      if (action === "activate") {
        update.approved_by = auth.user.id;
        update.approved_at = new Date().toISOString();
        update.starts_at = new Date().toISOString();
        update.ends_at = null;
      }
      if (action === "end") update.ends_at = new Date().toISOString();

      const { data, error } = await client
        .from("camera_assignments")
        .update(update)
        .eq("id", assignment.id)
        .select("*")
        .single();

      if (error) {
        if (error.code === "23505") return jsonResponse(409, { error: "This camera already has another active assignment" });
        throw new Error("Could not update assignment");
      }
      return jsonResponse(200, { success: true, assignment: data });
    }

    return jsonResponse(422, { error: "action must be create, activate, suspend or end" });
  } catch (error) {
    console.error("camera-assignment-manage error", error);
    return jsonResponse(400, { error: error instanceof Error ? error.message : "Request failed" });
  }
});

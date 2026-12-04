import { adminClient, authenticate, corsHeaders, jsonResponse, parseBody, requiredText } from "../_shared/camera-common.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:corsHeaders});
  if (req.method !== "POST") return jsonResponse(405,{error:"Method not allowed"});
  try {
    const auth=await authenticate(req);
    if ("error" in auth) return jsonResponse(auth.status,{error:auth.error});
    const body=await parseBody(req);
    const deviceName=requiredText(body.device_name,"device_name",100);
    const deviceType=body.device_type, connectionMethod=body.connection_method;
    if (!["mobile","fixed"].includes(String(deviceType))) return jsonResponse(422,{error:"device_type must be mobile or fixed"});
    const methods=deviceType==="mobile"?["webrtc_mobile","usb_gateway"]:["rtsp_gateway","usb_gateway"];
    if (!methods.includes(String(connectionMethod))) return jsonResponse(422,{error:"connection_method is not valid for this device type"});
    const client=adminClient();
    const {data:gps,error:gpsError}=await client.from("gps_platform_admins").select("user_id").eq("user_id",auth.user.id).maybeSingle();
    if(gpsError) throw new Error("Could not verify platform administration access");
    const {data:access,error:accessError}=await client.from("sdp_user_access").select("role,account_status,scope_type,scope_value").eq("user_id",auth.user.id).maybeSingle();
    if(accessError) throw new Error("Could not verify camera administration access");
    const permitted=!!gps||!!access&&access.account_status==="active"&&["camera_admin","lga_camera_coordinator","ward_camera_focal_officer"].includes(access.role);
    if(!permitted) return jsonResponse(403,{error:"Active camera administration access is required to register devices"});
    if(!gps&&access?.role==="camera_admin"&&access.scope_type!=="state") return jsonResponse(403,{error:"State Camera Administrator requires statewide scope"});
    if(!gps&&access?.role==="lga_camera_coordinator"&&access.scope_type!=="lga") return jsonResponse(403,{error:"LGA Camera Coordinator requires an LGA scope"});
    if(!gps&&access?.role==="ward_camera_focal_officer"&&access.scope_type!=="ward") return jsonResponse(403,{error:"Ward Camera Focal Officer requires a ward scope"});
    const deviceCode="SDP-CAM-"+crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
    const {data,error}=await client.from("camera_devices").insert({device_code:deviceCode,device_name:deviceName,device_type:deviceType,connection_method:connectionMethod,device_status:"pending",owner_user_id:auth.user.id,registered_by:auth.user.id,metadata:{}}).select("id,device_code,device_name,device_type,connection_method,device_status,created_at").single();
    if(error) throw new Error("Could not register camera device");
    return jsonResponse(201,{success:true,camera:data});
  } catch(error) { console.error("camera-device-register",error); return jsonResponse(400,{error:error instanceof Error?error.message:"Request failed"}); }
});
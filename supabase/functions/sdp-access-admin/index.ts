
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const allowedRoles = [
  "situation_room_admin",
  "camera_admin",
  "lga_camera_coordinator",
  "ward_camera_focal_officer",
  "camera_operator",
  "lga_coordinator",
  "ward_officer",
  "incident_verifier",
  "evidence_officer",
  "legal_officer",
  "read_only",
];

const allowedScopes = [
  "state",
  "lga",
  "ward",
  "polling_unit",
];

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return json({ error: "Method not allowed" }, 405);
  }

  try {
    const url = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!url || !anonKey || !serviceKey) {
      throw new Error("Server configuration incomplete.");
    }

    // Authenticate the requesting user.
    const authHeader = req.headers.get("Authorization") || "";
    const token = authHeader.replace(/^Bearer\s+/i, "");

    if (!token || token === authHeader) {
      return json({ error: "Missing bearer token" }, 401);
    }

    const userClient = createClient(url, anonKey, {
      global: {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return json({ error: "Unauthorised" }, 401);
    }

    // Server-side administrative client.
    const admin = createClient(url, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const actorId = authData.user.id;

    const { data: actor, error: actorError } = await admin
      .from("sdp_user_access")
      .select("role,account_status")
      .eq("user_id", actorId)
      .maybeSingle();

    if (actorError) throw actorError;

    // Retain compatibility with the existing GPS administrator system.
    const legacy = await userClient.rpc("is_gps_admin");

    const isLegacyGpsAdmin =
      !legacy.error && legacy.data === true;

    const isPrivileged =
      actor?.account_status === "active" &&
      ["gps_admin", "super_admin"].includes(actor.role);

    if (!isPrivileged && !isLegacyGpsAdmin) {
      return json({
        error: "Only an active platform administrator can manage access.",
      }, 403);
    }

    const body = await req.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return json({ error: "Invalid request body." }, 400);
    }

    const action = String(body.action || "");

    // ADMIN-LED REGISTRATION: create identity, assign role/scope and email invitation.
    if (action === "create") {
      const fullName = String(body.full_name || "").trim();
      const email = String(body.email || "").trim().toLowerCase();
      const role = String(body.role || "");
      const scopeType = String(body.scope_type || "state");
      const lgaName = String(body.lga_name || "").trim();
      const wardCode = String(body.ward_code || "").trim();
      const fullCode = String(body.full_code || "").trim();

      if (fullName.length < 2 || fullName.length > 120) return json({ error: "Enter a full name (2–120 characters)." }, 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return json({ error: "Enter a valid email address." }, 400);
      if (!allowedRoles.includes(role)) return json({ error: "Select a permitted operational role." }, 400);
      if (!allowedScopes.includes(scopeType)) return json({ error: "Invalid access scope." }, 400);
      if (role === "camera_admin" && scopeType !== "state") return json({ error: "The State Camera Network Administrator must have statewide scope." }, 400);
      if (role === "lga_camera_coordinator" && scopeType !== "lga") return json({ error: "An LGA Camera Coordinator must be assigned to exactly one LGA." }, 400);
      if (role === "ward_camera_focal_officer" && scopeType !== "ward") return json({ error: "A Ward Camera Focal Officer must be assigned to exactly one ward." }, 400);

      let scopeValue: string | null = null;
      if (scopeType === "lga") {
        if (!lgaName) return json({ error: "Select an LGA." }, 400);
        const { data, error } = await admin.from("benue_polling_units").select("lga_name").eq("verification_status", "verified").eq("lga_name", lgaName).limit(1);
        if (error) throw error;
        if (!data?.length) return json({ error: "Selected LGA is not in the verified directory." }, 400);
        scopeValue = lgaName;
      } else if (scopeType === "ward") {
        if (!lgaName || !wardCode) return json({ error: "Select an LGA and ward." }, 400);
        const { data, error } = await admin.from("benue_polling_units").select("lga_name,ward_code").eq("verification_status", "verified").eq("lga_name", lgaName).eq("ward_code", wardCode).limit(1);
        if (error) throw error;
        if (!data?.length) return json({ error: "Selected ward does not match the verified directory." }, 400);
        scopeValue = `${lgaName}|${wardCode}`;
      } else if (scopeType === "polling_unit") {
        if (!lgaName || !wardCode || !fullCode) return json({ error: "Select an LGA, ward and polling unit." }, 400);
        const { data, error } = await admin.from("benue_polling_units").select("full_code").eq("verification_status", "verified").eq("lga_name", lgaName).eq("ward_code", wardCode).eq("full_code", fullCode).limit(1);
        if (error) throw error;
        if (!data?.length) return json({ error: "Selected polling unit does not match the verified directory." }, 400);
        scopeValue = fullCode;
      }

      const appUrl = "https://samdiok.github.io/SDP-BESR/";
      const issuedAt = new Date();
      const issuedParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Africa/Lagos",
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      }).formatToParts(issuedAt).reduce((parts, part) => {
        parts[part.type] = part.value;
        return parts;
      }, {} as Record<string, string>);
      const invitationIssuedAt = `${issuedParts.weekday} ${issuedParts.month} ${issuedParts.day}, ${issuedParts.year} | ${issuedParts.hour}:${issuedParts.minute} ${issuedParts.dayPeriod} WAT`;
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        redirectTo: appUrl,
        data: {
          full_name: fullName,
          invitation_issued_at: invitationIssuedAt,
          sdp_besr_admin_registered: true
        }
      });
      if (inviteError || !invited.user) return json({ error: inviteError?.message || "Could not send the account invitation." }, 400);

      // Explicitly persist the invitation metadata after Auth creates the identity.
      // This keeps the email template and access register on the same name and WAT timestamp.
      const { error: metadataError } = await admin.auth.admin.updateUserById(invited.user.id, {
        user_metadata: {
          ...(invited.user.user_metadata || {}),
          full_name: fullName,
          invitation_issued_at: invitationIssuedAt,
          sdp_besr_admin_registered: true
        }
      });
      if (metadataError) {
        await admin.auth.admin.deleteUser(invited.user.id);
        return json({ error: `Invitation metadata could not be saved: ${metadataError.message}` }, 500);
      }

      // The auth.users trigger may already have provisioned a pending
      // sdp_user_access row for this invited identity. Upsert by user_id
      // so the administrator's approved role and scope replace that
      // trigger-created default instead of causing a duplicate-PK failure.
      const { error: accessError } = await admin.from("sdp_user_access").upsert({
        user_id: invited.user.id, full_name: fullName, email, role,
        account_status: "active", scope_type: scopeType, scope_value: scopeValue,
        approved_by: actorId, approved_at: new Date().toISOString()
      }, { onConflict: "user_id" });
      if (accessError) {
        await admin.auth.admin.deleteUser(invited.user.id);
        throw accessError;
      }

      const { error: auditError } = await admin.from("sdp_access_audit").insert({
        actor_user_id: actorId, target_user_id: invited.user.id, action: "approved",
        new_role: role, new_status: "active", scope_type: scopeType, scope_value: scopeValue,
        notes: "Account created and invitation sent by platform administrator."
      });
      if (auditError) {
        await admin.from("sdp_user_access").delete().eq("user_id", invited.user.id);
        await admin.auth.admin.deleteUser(invited.user.id);
        throw auditError;
      }

      return json({ success: true, user_id: invited.user.id, message: "Account registered. An invitation email has been sent so the user can set their password." }, 201);
    }

    // LIST USERS WITH AUTH INVITATION STATE
    if (action === "list") {
      const { data: accessRows, error } = await admin
        .from("sdp_user_access")
        .select(
          "user_id,full_name,email,role,account_status,scope_type,scope_value,created_at"
        )
        .order("created_at", { ascending: true });
      if (error) throw error;

      const { data: authUsers, error: authListError } =
        await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (authListError) throw authListError;

      const authById = new Map((authUsers?.users || []).map((u) => [u.id, u]));
      const users = (accessRows || []).map((row) => {
        const authUser = authById.get(row.user_id);
        const confirmedAt = authUser?.confirmed_at || authUser?.email_confirmed_at || null;
        return {
          ...row,
          invitation_pending: Boolean(authUser && !confirmedAt),
          invited_at: authUser?.invited_at || null,
          confirmation_sent_at: authUser?.confirmation_sent_at || null,
          confirmed_at: confirmedAt,
        };
      });
      return json({ users });
    }

    // RESEND INVITATION: only for an existing, unconfirmed account.
    if (action === "resend_invitation") {
      const targetId = String(body.user_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
        return json({ error: "A valid user_id is required." }, 400);
      }

      const { data: target, error: targetError } = await admin
        .from("sdp_user_access")
        .select("user_id,full_name,email,role,account_status")
        .eq("user_id", targetId)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) return json({ error: "Officer account not found." }, 404);
      if (target.account_status !== "active") {
        return json({ error: "Only active officer accounts can receive a new invitation." }, 400);
      }

      const { data: authResult, error: authError } = await admin.auth.admin.getUserById(targetId);
      if (authError || !authResult?.user) {
        return json({ error: authError?.message || "The authentication account could not be found." }, 404);
      }
      const authUser = authResult.user;
      if (authUser.confirmed_at || authUser.email_confirmed_at) {
        return json({ error: "This account has already accepted its invitation. A new invitation is not required." }, 409);
      }

      const issuedAt = new Date();
      const issuedParts = new Intl.DateTimeFormat("en-US", {
        timeZone: "Africa/Lagos",
        weekday: "long",
        month: "long",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        hour12: true
      }).formatToParts(issuedAt).reduce((parts, part) => {
        parts[part.type] = part.value;
        return parts;
      }, {} as Record<string, string>);
      const invitationIssuedAt = `${issuedParts.weekday} ${issuedParts.month} ${issuedParts.day}, ${issuedParts.year} | ${issuedParts.hour}:${issuedParts.minute} ${issuedParts.dayPeriod} WAT`;

      const previousMetadata = authUser.user_metadata || {};
      const nextMetadata = {
        ...previousMetadata,
        full_name: target.full_name || previousMetadata.full_name || "",
        invitation_issued_at: invitationIssuedAt,
        sdp_besr_admin_registered: true
      };
      const { error: metadataError } = await admin.auth.admin.updateUserById(targetId, {
        user_metadata: nextMetadata
      });
      if (metadataError) throw metadataError;

      // Supabase Auth does not expose an invite-specific resend operation.
      // Its supported resend endpoint reissues the confirmation/activation link
      // for an existing unconfirmed identity without deleting or recreating it.
      const { error: resendError } = await admin.auth.resend({
        type: "signup",
        email: target.email,
        options: {
          emailRedirectTo: "https://samdiok.github.io/SDP-BESR/"
        }
      });
      if (resendError) {
        await admin.auth.admin.updateUserById(targetId, { user_metadata: previousMetadata });
        return json({ error: resendError.message }, 400);
      }

      const { error: auditError } = await admin.from("sdp_access_audit").insert({
        actor_user_id: actorId,
        target_user_id: targetId,
        action: "invitation_resent",
        old_role: target.role,
        new_role: target.role,
        old_status: target.account_status,
        new_status: target.account_status,
        notes: `Activation link resent to ${target.email} at ${invitationIssuedAt}.`
      });
      if (auditError) throw auditError;

      return json({
        success: true,
        message: `A fresh activation email has been sent to ${target.email}.`,
        invitation_issued_at: invitationIssuedAt
      });
    }

    // SEND PASSWORD-SETUP LINK: for an already confirmed active officer,
    // use Supabase's recovery flow. The portal treats type=recovery as password setup.
    if (action === "resend_password_setup") {
      const targetId = String(body.user_id || "");
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(targetId)) {
        return json({ error: "A valid user_id is required." }, 400);
      }
      const { data: target, error: targetError } = await admin
        .from("sdp_user_access")
        .select("user_id,full_name,email,role,account_status")
        .eq("user_id", targetId)
        .maybeSingle();
      if (targetError) throw targetError;
      if (!target) return json({ error: "Officer account not found." }, 404);
      if (target.account_status !== "active") return json({ error: "Only active officers can receive a password setup link." }, 400);
      const { data: authResult, error: authError } = await admin.auth.admin.getUserById(targetId);
      if (authError || !authResult?.user) return json({ error: authError?.message || "Authentication account not found." }, 404);
      const authUser = authResult.user;
      if (!authUser.confirmed_at && !authUser.email_confirmed_at) {
        return json({ error: "This officer has not accepted the original invitation. Use Resend activation link instead." }, 409);
      }
      // Send the recovery email through a clean public Auth client.
      // userClient carries the administrator's bearer token, which must not
      // be forwarded as the target officer's recovery request.
      const recoveryClient = createClient(url, anonKey, {
        auth: { persistSession: false, autoRefreshToken: false }
      });
      const { error: resetError } = await recoveryClient.auth.resetPasswordForEmail(target.email, {
        redirectTo: "https://samdiok.github.io/SDP-BESR/"
      });
      if (resetError) return json({ error: resetError.message }, 400);
      const { error: auditError } = await admin.from("sdp_access_audit").insert({
        actor_user_id: actorId, target_user_id: targetId, action: "password_setup_link_sent",
        old_role: target.role, new_role: target.role, old_status: target.account_status,
        new_status: target.account_status, notes: `Password setup/recovery link sent to ${target.email}.`
      });
      if (auditError) throw auditError;
      return json({ success: true, message: `A password setup link has been sent to ${target.email}. Ask the officer to check Inbox and Spam.` });
    }

    // VALIDATE ACTION
    if (!["approve", "suspend", "reinstate", "deregister"].includes(action)) {
      return json({ error: "Unsupported action." }, 400);
    }

    // VALIDATE TARGET USER
    const targetId = String(body.user_id || "");

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        targetId
      )
    ) {
      return json({ error: "A valid user_id is required." }, 400);
    }

    if (targetId === actorId && action !== "approve") {
      return json({
        error: "You cannot suspend or reinstate your own account.",
      }, 400);
    }

    const { data: target, error: targetError } = await admin
      .from("sdp_user_access")
      .select("role,account_status,scope_type,scope_value")
      .eq("user_id", targetId)
      .maybeSingle();

    if (targetError) throw targetError;

    if (!target) {
      return json({ error: "Access request not found." }, 404);
    }

    // APPROVE USER
    if (action === "approve") {
      const role = String(body.role || "");
      const scopeType = String(body.scope_type || "state");

      // Geographical values supplied by the dropdowns.
      // These are validated below against the database.
      const lgaName = String(body.lga_name || "").trim();
      const wardCode = String(body.ward_code || "").trim();
      const fullCode = String(body.full_code || "").trim();

      if (!allowedRoles.includes(role)) {
        return json({
          error:
            "Select a permitted role. GPS Admin and Super Admin cannot be assigned through this request screen.",
        }, 400);
      }

      if (!allowedScopes.includes(scopeType)) {
        return json({ error: "Invalid access scope." }, 400);
      }

      if (role === "camera_admin" && scopeType !== "state") return json({ error: "The State Camera Network Administrator must have statewide scope." }, 400);
      if (role === "lga_camera_coordinator" && scopeType !== "lga") return json({ error: "An LGA Camera Coordinator must be assigned to exactly one LGA." }, 400);
      if (role === "ward_camera_focal_officer" && scopeType !== "ward") return json({ error: "A Ward Camera Focal Officer must be assigned to exactly one ward." }, 400);

      // This value is derived from verified database records.
      // Never trust body.scope_value for approval.
      let scopeValue: string | null = null;

      // STATEWIDE ACCESS
      if (scopeType === "state") {
        scopeValue = null;
      }

      // LGA ACCESS
      else if (scopeType === "lga") {
        if (!lgaName) {
          return json({ error: "Select an LGA." }, 400);
        }

        const { data, error } = await admin
          .from("benue_polling_units")
          .select("lga_name")
          .eq("verification_status", "verified")
          .eq("lga_name", lgaName)
          .limit(1);

        if (error) throw error;

        if (!data || data.length === 0) {
          return json({
            error:
              "The selected LGA was not found in the verified Benue geographical directory.",
          }, 400);
        }

        scopeValue = lgaName;
      }

      // WARD ACCESS
      else if (scopeType === "ward") {
        if (!lgaName || !wardCode) {
          return json({
            error: "Select both an LGA and a ward.",
          }, 400);
        }

        const { data, error } = await admin
          .from("benue_polling_units")
          .select("lga_name,ward_code")
          .eq("verification_status", "verified")
          .eq("lga_name", lgaName)
          .eq("ward_code", wardCode)
          .limit(1);

        if (error) throw error;

        if (!data || data.length === 0) {
          return json({
            error:
              "The selected ward does not belong to the selected LGA in the verified directory.",
          }, 400);
        }

        // Include LGA to prevent duplicate ward-code ambiguity.
        scopeValue = `${lgaName}|${wardCode}`;
      }

      // POLLING UNIT ACCESS
      else if (scopeType === "polling_unit") {
        if (!lgaName || !wardCode || !fullCode) {
          return json({
            error: "Select an LGA, ward and polling unit.",
          }, 400);
        }

        const { data, error } = await admin
          .from("benue_polling_units")
          .select("lga_name,ward_code,full_code")
          .eq("verification_status", "verified")
          .eq("lga_name", lgaName)
          .eq("ward_code", wardCode)
          .eq("full_code", fullCode)
          .limit(1);

        if (error) throw error;

        if (!data || data.length === 0) {
          return json({
            error:
              "The selected polling unit does not match the selected LGA and ward in the verified directory.",
          }, 400);
        }

        scopeValue = fullCode;
      }

      // UPDATE USER ACCESS
      const { error: updateError } = await admin
        .from("sdp_user_access")
        .update({
          role,
          account_status: "active",
          scope_type: scopeType,
          scope_value: scopeValue,
          approved_by: actorId,
          approved_at: new Date().toISOString(),
        })
        .eq("user_id", targetId);

      if (updateError) throw updateError;

      // RECORD APPROVAL IN AUDIT LOG
      const { error: auditError } = await admin
        .from("sdp_access_audit")
        .insert({
          actor_user_id: actorId,
          target_user_id: targetId,
          action: "approved",
          old_role: target.role,
          new_role: role,
          old_status: target.account_status,
          new_status: "active",
          scope_type: scopeType,
          scope_value: scopeValue,
        });

      if (auditError) throw auditError;

      return json({
        success: true,
        message:
          "Account approved. Operational module access remains subject to module-level authorisation.",
      });
    }

    // PROTECT PLATFORM ADMINISTRATORS
    if (
      ["gps_admin", "super_admin"].includes(target.role) &&
      actor?.role !== "super_admin"
    ) {
      return json({
        error:
          "Only a super administrator may change another platform administrator's status.",
      }, 403);
    }

    // SUSPEND OR REINSTATE
    const nextStatus =
      action === "suspend" ? "suspended" : action === "deregister" ? "deregistered" : "active";

    if (action === "deregister" && target.account_status !== "active") {
      return json({ error: "Only an active officer can be deregistered." }, 400);
    }
    if (action === "reinstate" && !["suspended", "deregistered"].includes(target.account_status)) {
      return json({ error: "Only a suspended or deregistered officer can be reinstated." }, 400);
    }

    const reason = String(body.notes || "").trim().slice(0, 1000);

    const { error: updateError } = await admin
      .from("sdp_user_access")
      .update({
        account_status: nextStatus,
        ...(action === "reinstate"
          ? {
              approved_by: actorId,
              approved_at: new Date().toISOString(),
            }
          : {}),
      })
      .eq("user_id", targetId);

    if (updateError) throw updateError;

    // RECORD STATUS CHANGE IN AUDIT LOG
    const { error: auditError } = await admin
      .from("sdp_access_audit")
      .insert({
        actor_user_id: actorId,
        target_user_id: targetId,
        action:
          action === "suspend" ? "suspended" : action === "deregister" ? "deregistered" : "reinstated",
        old_role: target.role,
        new_role: target.role,
        old_status: target.account_status,
        new_status: nextStatus,
        scope_type: target.scope_type,
        scope_value: target.scope_value,
        notes: reason || (action === "deregister" ? "Officer appointment deregistered by platform administrator; historical records retained." : action === "reinstate" ? "Former officer reinstated by platform administrator." : "Account suspended by platform administrator.")
      });

    if (auditError) throw auditError;

    return json({
      success: true,
      message:
        action === "suspend"
          ? "Account suspended."
          : action === "deregister"
            ? "Officer deregistered. Access is disabled and historical records are retained. The same person can be reinstated later."
            : "Officer reinstated. Previous identity and historical records are preserved.",
    });

  } catch (error) {
    console.error("sdp-access-admin:", error);

    return json({
      error: error?.message || "Unexpected server error.",
    }, 500);
  }
});

function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders,
      "Content-Type": "application/json",
    },
  });
}

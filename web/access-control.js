(function () {
  const client = window.sdpSupabase;
  const gate = document.getElementById("sdpAuthGate");
  const app = document.getElementById("sdpProtectedApp");
  const form = document.getElementById("sdpAuthForm");
  const message = document.getElementById("sdpAuthMessage");
  const submit = document.getElementById("sdpAuthSubmit");

  // Do not retain login credentials in the page.
  form.setAttribute("autocomplete", "off");

  const loginEmail = document.getElementById("sdpAuthEmail");
  const loginPassword = document.getElementById("sdpAuthPassword");

  loginEmail.setAttribute("autocomplete", "off");
  loginEmail.setAttribute("autocapitalize", "none");
  loginEmail.setAttribute("spellcheck", "false");

  loginPassword.setAttribute("autocomplete", "off");
  loginPassword.setAttribute("autocapitalize", "none");
  loginPassword.setAttribute("spellcheck", "false");

  // Start with empty login fields.
  loginEmail.value = "";
  loginPassword.value = "";

  const loginPanel = document.getElementById("sdpLoginPanel");
  const requestPanel = document.getElementById("sdpRequestPanel");

  // SDP-BESR accounts are provisioned by authorised platform administrators.
  // Public self-registration is disabled; administrators send invitations.
  document.getElementById("sdpShowRequest").hidden = true;
  requestPanel.hidden = true;

  function say(text, colour = "#ffc38e") {
    message.textContent = text;
    message.style.color = colour;
  }
  function lock() {
    app.style.visibility = "hidden";
    gate.style.display = "flex";
  }
  function showLogin() {
    loginPanel.hidden = false;
    requestPanel.hidden = true;
  }
  function showRequest() {
    loginPanel.hidden = true;
    requestPanel.hidden = false;
  }
  // Supabase invite links establish a temporary session. Require the recipient
  // to choose a permanent password before granting access to the protected app.
  const inviteHash = new URLSearchParams((location.hash || "").replace(/^#/, ""));
  const inviteQuery = new URLSearchParams(location.search || "");
  // Supabase may return recovery links as a URL hash, query parameters, or
  // exchange a PKCE code before the page finishes initialising.
  let inviteFlow = ["invite", "recovery"].includes(inviteHash.get("type")) ||
    ["invite", "recovery"].includes(inviteQuery.get("type")) ||
    Boolean(inviteQuery.get("code"));
  let passwordPanel = document.getElementById("sdpPasswordSetupPanel");
  if (!passwordPanel) {
    passwordPanel = document.createElement("section");
    passwordPanel.id = "sdpPasswordSetupPanel";
    passwordPanel.hidden = true;
    passwordPanel.style.cssText = "padding:22px;background:#102f2a;border:1px solid #456b60;border-radius:12px;color:#fff";
    passwordPanel.innerHTML = `
      <div style="font-size:11px;letter-spacing:1.5px;color:#edb66e;font-weight:800">ACCOUNT ACTIVATION</div>
      <h2 style="margin:9px 0;color:#fff">Create your password</h2>
      <p style="font-size:13px;line-height:1.6;color:#c4d8ce">Your invitation has been verified. Set a private password now. You will use this password for future sign-ins.</p>
      <form id="sdpSetPasswordForm" autocomplete="off">
        <label for="sdpNewPassword" style="display:block;margin:14px 0 6px;font-size:12px">New password</label>
        <input id="sdpNewPassword" type="password" minlength="10" autocomplete="new-password" required style="width:100%;box-sizing:border-box;padding:12px;border-radius:7px;border:1px solid #648579;background:#09251f;color:#fff">
        <label for="sdpConfirmPassword" style="display:block;margin:12px 0 6px;font-size:12px">Confirm password</label>
        <input id="sdpConfirmPassword" type="password" minlength="10" autocomplete="new-password" required style="width:100%;box-sizing:border-box;padding:12px;border-radius:7px;border:1px solid #648579;background:#09251f;color:#fff">
        <button id="sdpSavePassword" type="submit" style="width:100%;padding:13px;margin-top:17px;border:0;border-radius:7px;background:#ed8735;color:#1d211c;font-weight:800">Save password and continue</button>
      </form>
      <p id="sdpPasswordSetupMessage" role="status" style="font-size:12px;color:#ffc38e;margin-top:12px"></p>
    `;
    loginPanel.parentNode.insertBefore(passwordPanel, loginPanel.nextSibling);
  }

  function showPasswordSetup() {
    lock();
    loginPanel.hidden = true;
    requestPanel.hidden = true;
    passwordPanel.hidden = false;
  }

  document.getElementById("sdpSetPasswordForm").addEventListener("submit", async function(event) {
    event.preventDefault();
    const password = document.getElementById("sdpNewPassword").value;
    const confirmation = document.getElementById("sdpConfirmPassword").value;
    const status = document.getElementById("sdpPasswordSetupMessage");
    const button = document.getElementById("sdpSavePassword");
    if (password.length < 10) { status.textContent = "Use at least 10 characters."; return; }
    if (password !== confirmation) { status.textContent = "The passwords do not match."; return; }
    button.disabled = true;
    button.textContent = "Saving password...";
    try {
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      if (sessionError || !sessionData.session) throw new Error("Your invitation session has expired. Ask an administrator to resend the activation link.");
      const { error } = await client.auth.updateUser({ password });
      if (error) throw error;
      history.replaceState(null, document.title, location.pathname + location.search);
      passwordPanel.hidden = true;
      document.getElementById("sdpSetPasswordForm").reset();
      say("Password created successfully. Opening your authorised workspace...", "#9ce0bd");
      await verifyAccess();
    } catch (error) {
      status.textContent = error.message || "Password could not be saved.";
      status.style.color = "#ffaaa4";
      button.disabled = false;
      button.textContent = "Save password and continue";
    }
  });

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, c => ({
      "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"
    }[c]));
  }

  function installLogoutControl() {
    const nav = document.querySelector(".sidebar .nav");
    if (!nav) return;

    let button = document.getElementById("sdpLogoutBtn");
    if (!button) {
      button = document.createElement("button");
      button.id = "sdpLogoutBtn";
      button.type = "button";
      button.innerHTML = '<span class="ico">↪</span>Log out';
      nav.appendChild(button);
    }

    button.style.setProperty("display", "flex", "important");
    button.style.setProperty("visibility", "visible", "important");
    button.style.setProperty("opacity", "1", "important");
    button.style.setProperty("width", "100%", "important");
    button.style.setProperty("margin-top", "10px", "important");
    button.style.setProperty("border", "1px solid #a94743", "important");
    button.style.setProperty("background", "#642b2b", "important");
    button.style.setProperty("color", "#fff", "important");
    button.style.setProperty("font-weight", "800", "important");
    button.setAttribute("aria-label", "Sign out of SDP-BESR");

    // appendChild also moves an existing button to the final position.
    nav.appendChild(button);

    if (button.dataset.logoutBound === "1") return;
    button.dataset.logoutBound = "1";
    button.addEventListener("click", async function () {
      if (!window.confirm("Are you sure you want to sign out of SDP-BESR?")) return;
      button.disabled = true;
      button.textContent = "Signing out...";
      const { error } = await client.auth.signOut({ scope: "local" });
      if (error) {
        button.disabled = false;
        button.innerHTML = '<span class="ico">↪</span>Log out';
        say("Sign out failed: " + error.message, "#ffaaa4");
      }
    });
  }

  function installAdminNav() {
    if (document.getElementById("sdpAccessNav")) {
      installLogoutControl();
      return;
    }
    const nav = document.querySelector(".sidebar .nav");
    if (!nav) return;
    const btn = document.createElement("button");
    btn.id = "sdpAccessNav";
    btn.innerHTML = '<span class="ico">♙</span>User access management';
    btn.onclick = manageAccess;
    nav.appendChild(btn);

    // Keep sign-out as the final item after all administrator-only links.
    installLogoutControl();
  }

  const ROLE_WORKSPACES = {
    situation_room_admin: {
      title: "Situation Room Administrator",
      description: "Coordinate situation room operations, review activity and oversee authorised escalation.",
      modules: ["Command overview", "Incident coordination", "Operational reporting", "Notifications", "Activity review"]
    },
    camera_admin: {
      title: "State Camera Network Administrator",
      description: "Oversee the statewide camera network, approve devices, coordinate LGA camera teams and review equipment health and audit records.",
      modules: ["Statewide camera inventory", "LGA camera coordination", "Device approvals", "Network health", "Camera audit"]
    },
    lga_camera_coordinator: {
      title: "LGA Camera Coordinator",
      description: "Coordinate approved camera equipment and operators within your assigned Local Government Area.",
      modules: ["LGA camera inventory", "Ward deployment coordination", "Operator coordination", "Device health", "LGA camera reports"]
    },
    ward_camera_focal_officer: {
      title: "Ward Camera Focal Officer",
      description: "Coordinate authorised camera deployment and report equipment status within your assigned ward.",
      modules: ["Ward camera assignments", "Operator check-ins", "Equipment status", "Escalation to LGA coordinator"]
    },
    camera_operator: {
      title: "Camera Operator",
      description: "Operate only assigned cameras under approved privacy procedures.",
      modules: ["Assigned cameras", "Connection status", "Incident references"]
    },
    lga_coordinator: {
      title: "LGA Coordinator",
      description: "Coordinate authorised field activity within your assigned LGA.",
      modules: ["LGA overview", "Ward coordination", "Field reports", "Incident escalation"]
    },
    ward_officer: {
      title: "Ward Officer",
      description: "Coordinate authorised reporting within your assigned ward.",
      modules: ["Ward overview", "Polling-unit directory", "Field reports", "Incident reporting"]
    },
    incident_verifier: {
      title: "Incident Verification Desk",
      description: "Review incident submissions and document verification decisions.",
      modules: ["Incident queue", "Verification checklist", "Evidence references", "Escalation history"]
    },
    evidence_officer: {
      title: "Evidence Management Desk",
      description: "Catalogue authorised evidence and maintain traceable handling records.",
      modules: ["Evidence register", "Case references", "Chain of custody", "Evidence audit"]
    },
    legal_officer: {
      title: "Legal and Compliance Desk",
      description: "Review legal and compliance issues and support statement clearance.",
      modules: ["Compliance matters", "Statement review", "Legal guidance", "Decision records"]
    },
    read_only: {
      title: "Read-only Monitoring Workspace",
      description: "View only information authorised for your geographical assignment.",
      modules: ["Situation summary", "Permitted reports", "Notifications"]
    }
  };

  function renderRoleWorkspace(access) {
  const config = ROLE_WORKSPACES[access.role];
  const overview = document.getElementById("view-overview");

  if (!config || !overview) return;

  const scopes = {
    state: "Benue State (Statewide)",
    lga: access.scope_value || "Assigned LGA",
    ward: access.scope_value || "Assigned Ward",
    polling_unit: access.scope_value || "Assigned Polling Unit"
  };

  let panel = document.getElementById("sdpRoleWorkspace");

  if (!panel) {
    panel = document.createElement("section");
    panel.id = "sdpRoleWorkspace";
    panel.style.cssText =
      "margin-bottom:16px;padding:20px;border:1px solid #8755a8;border-radius:12px;background:linear-gradient(120deg,#173d38,#302447)";
    overview.prepend(panel);
  }

  panel.innerHTML = `
    <div style="font-size:9px;letter-spacing:2px;color:#dfc5f4;font-weight:800">
      AUTHORISED ROLE WORKSPACE
    </div>

    <h1 style="font-size:23px;margin:10px 0;color:white">
      ${escapeHtml(config.title)}
    </h1>

    <p style="font-size:11px;line-height:1.6;color:#c4d8ce">
      ${escapeHtml(config.description)}
    </p>

    <div style="display:flex;gap:8px;flex-wrap:wrap;margin:14px 0">
      <span class="election-scope">
        ROLE: ${escapeHtml(access.role.replaceAll("_"," ").toUpperCase())}
      </span>
      <span class="election-scope">
        SCOPE: ${escapeHtml(scopes[access.scope_type] || "Unspecified")}
      </span>
      <span class="election-scope">ACCOUNT: ACTIVE</span>
    </div>

    <div id="sdpOverviewLive">
      <div style="padding:18px;border:1px solid #456b60;border-radius:9px;background:#092d28;color:#c4d8ce">
        Loading authorised operational information...
      </div>
    </div>
  `;

  // Hide all operational pages that are not yet authorised.
  // Keep only the Command Centre navigation entry.
  document.querySelectorAll(".sidebar .nav [data-page]").forEach(button => {
    if (button.dataset.page === "overview") {
      button.style.display = "";
    } else {
      button.style.display = "none";
    }
  });

  document.querySelectorAll(".sidebar .nav-label").forEach(label => {
    label.textContent = "Authorised workspace";
  });

  // Hide the old general preview dashboard underneath
  // the new role-specific workspace.
  Array.from(overview.children).forEach(element => {
    if (element !== panel) {
      element.style.display = "none";
    }
  });

  const workspaceName =
    document.querySelector(".sidebar .workspace strong");

  if (workspaceName) workspaceName.textContent = config.title;

  const title = document.getElementById("topTitle");
  if (title) title.textContent = config.title;

  const avatar = document.querySelector(".topbar .avatar");

  if (avatar) {
    avatar.textContent = access.role
      .split("_")
      .map(part => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();
  }

  // Load the server-authorised operational overview.
  async function loadCameraDashboard() {
    const root = document.getElementById("sdpOverviewLive");
    if (!root) return;
    root.innerHTML = '<div style="padding:18px;background:#092d28;border-radius:9px;color:#c4d8ce">Loading camera network...</div>';
    const { data, error } = await window.sdpSupabase.functions.invoke("camera-dashboard-summary", { body: {} });
    if (error || data?.error) {
      root.innerHTML = '<div style="padding:15px;border:1px solid #b75c51;border-radius:9px;background:#3b2526;color:#ffd0c8"><b>Camera dashboard could not load</b><p style="font-size:10px">' +
        escapeHtml(data?.error || error?.message || "Request failed") +
        '</p><button id="sdpCameraRefresh" class="secondary">Retry</button></div>';
      root.querySelectorAll("[data-assignment-action]").forEach(btn=>btn.addEventListener("click",async()=>{
      const action=btn.dataset.assignmentAction;
      if(!confirm(action==="activate"?"Approve and activate this camera deployment?":"Suspend this camera deployment?")) return;
      btn.disabled=true;
      const result=await window.sdpSupabase.functions.invoke("camera-assignment-manage",{body:{action,assignment_id:btn.dataset.assignmentId}});
      if(result.error || result.data?.error){alert(result.data?.error || result.error.message);btn.disabled=false;return;}
      await loadCameraDashboard();
    }));
    document.getElementById("sdpCreateCameraAssignment")?.addEventListener("click",async()=>{
      const btn=document.getElementById("sdpCreateCameraAssignment"),msg=document.getElementById("sdpAssignmentMessage");
      const camera_device_id=document.getElementById("sdpAssignCamera").value;
      const polling_unit_id=document.getElementById("sdpAssignPu").value;
      const assigned_user_id=document.getElementById("sdpAssignOperator").value;
      if(!camera_device_id || !polling_unit_id){msg.textContent="Select an approved camera and verified polling unit.";return;}
      btn.disabled=true;btn.textContent="Creating assignment...";
      const result=await window.sdpSupabase.functions.invoke("camera-assignment-manage",{body:{action:"create",camera_device_id,polling_unit_id,assigned_user_id}});
      if(result.error || result.data?.error){msg.textContent=result.data?.error || result.error.message;btn.disabled=false;btn.textContent="Create deployment assignment";return;}
      msg.textContent=result.data?.message || "Deployment assignment created.";
      await loadCameraDashboard();
    });
    document.getElementById("sdpCameraRefresh")?.addEventListener("click", loadCameraDashboard);
      return;
    }
    const counts = data.counts || {};
    const canApprove = data.scope?.role === "camera_admin" || data.scope?.role === "gps_admin";
    const fmt = n => Number(n || 0).toLocaleString("en-GB");
    const cards = [
      ["REGISTERED DEVICES",counts.total_devices],["PENDING APPROVAL",counts.pending_devices],
      ["APPROVED DEVICES",counts.approved_devices],["ONLINE",counts.online_devices],
      ["OFFLINE / ERROR",counts.offline_devices],["ACTIVE ASSIGNMENTS",counts.active_assignments],
      ["PENDING ASSIGNMENTS",counts.pending_assignments],["ACTIVE OPERATORS",counts.operators]
    ];
    const deviceRows = (data.devices || []).map(d => '<tr><td><b>'+escapeHtml(d.device_code)+'</b><br>'+escapeHtml(d.device_name)+'</td><td>'+escapeHtml(d.device_type)+'</td><td>'+escapeHtml(d.connection_method)+'</td><td>'+escapeHtml(d.device_status)+'</td><td>'+escapeHtml(d.last_connection_status || "never_connected")+'</td><td>'+(canApprove && d.device_status === "pending" ? '<button data-cam-action="approve" data-cam-id="'+escapeHtml(d.id)+'" class="secondary">Approve</button>' : '—')+'</td></tr>').join("");
    const operatorNames = new Map((data.operators || []).map(o => [o.user_id, o.full_name || o.email || o.user_id]));
    const assignmentRows = (data.assignments || []).map(a => '<tr><td>'+escapeHtml(a.polling_unit_code || "—")+'</td><td>'+escapeHtml(a.polling_unit_name || "—")+'</td><td>'+escapeHtml(a.ward_name || "—")+'</td><td>'+escapeHtml(a.lga_name || "—")+'</td><td>'+escapeHtml(operatorNames.get(a.assigned_user_id) || "Unassigned")+'</td><td>'+escapeHtml(a.assignment_status)+'</td><td>'+(canApprove && a.assignment_status === "pending" ? '<button data-assignment-action="activate" data-assignment-id="'+escapeHtml(a.id)+'" class="secondary">Approve & activate</button>' : canApprove && a.assignment_status === "active" ? '<button data-assignment-action="suspend" data-assignment-id="'+escapeHtml(a.id)+'" class="secondary">Suspend</button>' : '—')+'</td></tr>').join("");
    const approvedDevices = (data.devices || []).filter(d => d.device_status === "approved");
    const pollingUnits = data.polling_units || [];
    const activeOperators = data.operators || [];
    const deviceOptions = approvedDevices.map(d => '<option value="'+escapeHtml(d.id)+'">'+escapeHtml(d.device_code+' · '+d.device_name)+'</option>').join("");
    const puOptions = pollingUnits.map(p => '<option value="'+escapeHtml(p.id)+'">'+escapeHtml(p.full_code+' · '+p.pu_name+' · '+p.ward_name+' · '+p.lga_name)+'</option>').join("");
    const operatorOptions = activeOperators.map(o => '<option value="'+escapeHtml(o.user_id)+'">'+escapeHtml((o.full_name || o.email || 'Camera Operator')+' · '+(o.email || ''))+'</option>').join("");
    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div><b style="font-size:11px;color:#f0c17c">CAMERA NETWORK CONTROL</b>
          <div style="font-size:9px;color:#a9c7b8;margin-top:4px">Authorised scope: ${escapeHtml(data.scope?.scope_value || "Benue State (Statewide)")} · ${escapeHtml(data.scope?.role || "")}</div>
        </div>
        <button id="sdpCameraRefresh" class="secondary">↻ Refresh</button>
      </div>
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px">
        ${cards.map(([label,value])=>'<div style="padding:13px;background:#092d28;border:1px solid #456b60;border-radius:9px"><div style="font-size:8px;color:#a9c7b8">'+label+'</div><div style="font-size:25px;font-weight:800;color:#fff;margin-top:6px">'+fmt(value)+'</div></div>').join("")}
      </div>
      <section style="margin-top:17px;padding:14px;background:#123a33;border:1px solid #456b60;border-radius:10px">
        <b style="font-size:11px;color:#f0c17c">REGISTER A CAMERA DEVICE</b>
        <div style="display:grid;gap:9px;margin-top:10px">
          <input id="sdpCamName" placeholder="Device name / asset label" maxlength="100" style="padding:11px;border:1px solid #456b60;border-radius:7px;background:#092d28;color:white">
          <select id="sdpCamType" style="padding:11px;border:1px solid #456b60;border-radius:7px;background:#092d28;color:white"><option value="mobile">Mobile phone camera</option><option value="fixed">Fixed camera</option></select>
          <select id="sdpCamMethod" style="padding:11px;border:1px solid #456b60;border-radius:7px;background:#092d28;color:white"><option value="webrtc_mobile">Mobile WebRTC</option><option value="usb_gateway">USB gateway</option></select>
          <button id="sdpCamRegister" class="primary">Register device for review</button>
          <div id="sdpCamMessage" style="font-size:10px;color:#a9c7b8"></div>
        </div>
      </section>
      <section style="margin-top:17px">
        <b style="font-size:11px;color:#f0c17c">CAMERA INVENTORY</b>
        <div style="overflow:auto;margin-top:9px"><table class="data-table" style="min-width:700px"><thead><tr><th>Device</th><th>Type</th><th>Connection</th><th>Approval</th><th>Health</th><th>Action</th></tr></thead><tbody>${deviceRows || '<tr><td colspan="6">No camera devices registered in this scope.</td></tr>'}</tbody></table></div>
      </section>
      <section style="margin-top:17px;padding:14px;background:#123a33;border:1px solid #456b60;border-radius:10px">
        <b style="font-size:11px;color:#f0c17c">DEPLOY CAMERA TO POLLING UNIT</b>
        <p style="font-size:10px;color:#b8ccc4">Only approved cameras and verified polling units can be selected. Deployment remains pending until statewide approval.</p>
        <div style="display:grid;gap:9px;margin-top:10px">
          <select id="sdpAssignCamera" style="padding:11px;background:#092d28;color:white;border:1px solid #456b60;border-radius:7px"><option value="">Select approved camera</option>${deviceOptions}</select>
          <select id="sdpAssignPu" style="padding:11px;background:#092d28;color:white;border:1px solid #456b60;border-radius:7px"><option value="">Select verified polling unit</option>${puOptions}</select>
          <select id="sdpAssignOperator" style="padding:11px;background:#092d28;color:white;border:1px solid #456b60;border-radius:7px"><option value="">Assign camera operator (optional)</option>${operatorOptions}</select>
          <button id="sdpCreateCameraAssignment" class="primary" ${!approvedDevices.length || !pollingUnits.length ? "disabled" : ""}>Create deployment assignment</button>
          <div id="sdpAssignmentMessage" style="font-size:10px;color:#b8ccc4"></div>
        </div>
      </section>
      <section style="margin-top:17px">
        <b style="font-size:11px;color:#f0c17c">DEPLOYMENT ASSIGNMENTS</b>
        <div style="overflow:auto;margin-top:9px"><table class="data-table" style="min-width:820px"><thead><tr><th>PU code</th><th>Polling unit</th><th>Ward</th><th>LGA</th><th>Operator</th><th>Status</th><th>Action</th></tr></thead><tbody>${assignmentRows || '<tr><td colspan="7">No camera assignments have been created.</td></tr>'}</tbody></table></div>
      </section>
      <section style="margin-top:17px">
        <b style="font-size:11px;color:#f0c17c">ACTIVE CAMERA OPERATORS</b>
        <div style="overflow:auto;margin-top:9px"><table class="data-table" style="min-width:620px"><thead><tr><th>Officer</th><th>Email</th><th>Scope</th><th>Geography</th><th>Status</th></tr></thead><tbody>${activeOperators.map(o=>'<tr><td>'+escapeHtml(o.full_name || 'Name not supplied')+'</td><td>'+escapeHtml(o.email || '—')+'</td><td>'+escapeHtml(o.scope_type || '—')+'</td><td>'+escapeHtml(o.scope_value || 'Statewide')+'</td><td>'+escapeHtml(o.account_status)+'</td></tr>').join('') || '<tr><td colspan="5">No active camera operators in this scope.</td></tr>'}</tbody></table></div>
      </section>
      <section style="margin-top:17px">
        <b style="font-size:11px;color:#f0c17c">CAMERA AUDIT TRAIL</b>
        <div style="overflow:auto;margin-top:9px"><table class="data-table" style="min-width:600px"><thead><tr><th>Entity</th><th>Record</th><th>Operation</th><th>Changed at</th></tr></thead><tbody>${(data.audit || []).map(a=>'<tr><td>'+escapeHtml(a.entity_type)+'</td><td>'+escapeHtml(a.entity_id)+'</td><td>'+escapeHtml(a.operation)+'</td><td>'+escapeHtml(a.changed_at || '—')+'</td></tr>').join('') || '<tr><td colspan="4">No audit entries recorded.</td></tr>'}</tbody></table></div>
      </section>
      <div style="font-size:9px;color:#a9c7b8;margin-top:12px">Device registration creates a pending record. It does not activate recording or authorise deployment. Deployment and any recording must follow applicable law, election rules and privacy safeguards.</div>
    `;
    document.getElementById("sdpCameraRefresh")?.addEventListener("click", loadCameraDashboard);
    document.getElementById("sdpCamType")?.addEventListener("change", e => {
      const type = e.target.value, method = document.getElementById("sdpCamMethod");
      method.innerHTML = type === "mobile" ? '<option value="webrtc_mobile">Mobile WebRTC</option><option value="usb_gateway">USB gateway</option>' : '<option value="rtsp_gateway">RTSP gateway</option><option value="usb_gateway">USB gateway</option>';
    });
    document.getElementById("sdpCamRegister")?.addEventListener("click", async e => {
      const btn=e.currentTarget, name=document.getElementById("sdpCamName").value.trim();
      const message=document.getElementById("sdpCamMessage");
      if (!name) { message.textContent="Enter a device name."; return; }
      btn.disabled=true; btn.textContent="Registering...";
      const result=await window.sdpSupabase.functions.invoke("camera-device-register",{body:{device_name:name,device_type:document.getElementById("sdpCamType").value,connection_method:document.getElementById("sdpCamMethod").value}});
      if(result.error || result.data?.error) { message.textContent=result.data?.error || result.error.message; btn.disabled=false; btn.textContent="Register device for review"; return; }
      message.textContent="Device registered. Code: "+(result.data?.camera?.device_code || "created")+" · Awaiting approval.";
      await loadCameraDashboard();
    });
    root.querySelectorAll("[data-cam-action='approve']").forEach(btn=>btn.addEventListener("click",async()=>{
      if(!confirm("Approve this registered camera device?")) return;
      btn.disabled=true;
      const result=await window.sdpSupabase.functions.invoke("camera-admin-manage",{body:{action:"approve",camera_device_id:btn.dataset.camId}});
      if(result.error || result.data?.error) { alert(result.data?.error || result.error.message); btn.disabled=false; return; }
      await loadCameraDashboard();
    }));
  }

  async function loadOperationalOverview() {
    if (["camera_admin","lga_camera_coordinator","ward_camera_focal_officer"].includes(access?.role)) {
      await loadCameraDashboard();
      return;
    }

    const root = document.getElementById("sdpOverviewLive");
    if (!root) return;

    root.innerHTML = `
      <div style="padding:18px;background:#092d28;border-radius:9px;color:#c4d8ce">
        Loading operational data...
      </div>
    `;

    const { data, error } = await window.sdpSupabase.rpc(
      "sdp_situation_room_overview"
    );

    if (error) {
      root.innerHTML = `
        <div style="padding:15px;border:1px solid #b75c51;border-radius:9px;background:#3b2526;color:#ffd0c8">
          <b>Operational data could not be loaded.</b>
          <p style="font-size:10px">${escapeHtml(error.message)}</p>
          <button id="sdpOverviewRefresh" style="padding:10px;border:0;border-radius:7px;background:#ed8a36;color:#172b25;font-weight:700">
            Retry
          </button>
        </div>
      `;

      document.getElementById("sdpOverviewRefresh")
        ?.addEventListener("click", loadOperationalOverview);

      return;
    }

    const statuses = data.incidents_by_status || {};
    const total = Number(data.total_incidents || 0);
    const units = Number(data.verified_polling_units || 0);

    const pending = Number(
      statuses.submitted || 0
    );

    const reviewing = Number(
      statuses.under_review || 0
    );

    const closed = Number(
      statuses.closed || 0
    );

    const reports = Array.isArray(data.recent_incidents)
      ? data.recent_incidents
      : [];

    function formatDate(value) {
      if (!value) return "Date not recorded";

      const date = new Date(value);

      if (Number.isNaN(date.getTime())) {
        return "Date not available";
      }

      return date.toLocaleString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit"
      });
    }

    root.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px">
        <div>
          <b style="font-size:11px;color:#f0c17c">LIVE OPERATIONAL OVERVIEW</b>
          <div style="font-size:9px;color:#a9c7b8;margin-top:4px">
            Server-authorised geographical data
          </div>
        </div>

        <button id="sdpOverviewRefresh" style="padding:9px 13px;border:1px solid #a36bc1;border-radius:7px;background:#302447;color:white;font-size:10px">
          ↻ Refresh
        </button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px">

        <div style="padding:15px;background:#092d28;border:1px solid #456b60;border-radius:9px">
          <div style="font-size:9px;color:#a9c7b8">VERIFIED POLLING UNITS</div>
          <div style="font-size:27px;font-weight:800;color:#fff;margin-top:7px">
            ${units.toLocaleString("en-GB")}
          </div>
        </div>

        <div style="padding:15px;background:#092d28;border:1px solid #456b60;border-radius:9px">
          <div style="font-size:9px;color:#a9c7b8">TOTAL INCIDENTS</div>
          <div style="font-size:27px;font-weight:800;color:#fff;margin-top:7px">
            ${total.toLocaleString("en-GB")}
          </div>
        </div>

        <div style="padding:15px;background:#092d28;border:1px solid #456b60;border-radius:9px">
          <div style="font-size:9px;color:#a9c7b8">AWAITING REVIEW</div>
          <div style="font-size:24px;font-weight:800;color:#ffc47e;margin-top:7px">
            ${pending.toLocaleString("en-GB")}
          </div>
        </div>

        <div style="padding:15px;background:#092d28;border:1px solid #456b60;border-radius:9px">
          <div style="font-size:9px;color:#a9c7b8">UNDER REVIEW</div>
          <div style="font-size:24px;font-weight:800;color:#d8b5f1;margin-top:7px">
            ${reviewing.toLocaleString("en-GB")}
          </div>
        </div>

        <div style="padding:15px;background:#092d28;border:1px solid #456b60;border-radius:9px">
          <div style="font-size:9px;color:#a9c7b8">CLOSED INCIDENTS</div>
          <div style="font-size:24px;font-weight:800;color:#9ce0bd;margin-top:7px">
            ${closed.toLocaleString("en-GB")}
          </div>
        </div>

      </div>

      <div style="margin-top:18px">
        <b style="font-size:11px;color:#f0c17c">RECENT INCIDENT REPORTS</b>

        <div style="font-size:9px;color:#a9c7b8;margin:5px 0 10px">
          Latest reports within your assigned geographical scope
        </div>

        ${
          reports.length
            ? reports.map(report => `
              <article style="padding:12px;margin-bottom:8px;background:#092d28;border:1px solid #456b60;border-radius:8px">
                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <b style="font-size:10px;color:#fff">
                    ${escapeHtml(report.category || "Uncategorised incident")}
                  </b>

                  <span style="font-size:8px;color:#f0c17c">
                    ${escapeHtml(report.status || "Unknown status").replaceAll("_"," ").toUpperCase()}
                  </span>
                </div>

                <p style="font-size:10px;line-height:1.5;color:#c4d8ce;margin:8px 0">
                  ${escapeHtml(report.description || "No description supplied")}
                </p>

                <div style="font-size:9px;line-height:1.7;color:#a9c7b8">
                  ${escapeHtml(report.lga || "")} LGA ·
                  ${escapeHtml(report.ward || "Ward unavailable")} Ward<br>
                  ${escapeHtml(report.polling_unit || "Polling unit unavailable")}<br>
                  PU code: ${escapeHtml(report.polling_unit_code || "Not recorded")}<br>
                  Reported: ${escapeHtml(formatDate(report.reported_at))}
                </div>
              </article>
            `).join("")
            : `
              <div style="padding:18px;background:#092d28;border:1px solid #456b60;border-radius:9px;color:#a9c7b8;font-size:10px">
                No incident reports have been recorded within this assigned scope.
              </div>
            `
        }
      </div>

      <div style="font-size:9px;color:#a9c7b8;line-height:1.6;margin-top:14px">
        Last updated: ${escapeHtml(formatDate(data.generated_at))}.
        This is an internal operational overview, not an official election result or declaration.
      </div>
    `;

    document.getElementById("sdpOverviewRefresh")
      ?.addEventListener("click", loadOperationalOverview);
  }

  // PHASE 4.2: Incident Coordination Desk
  function openIncidentCoordinationDesk() {
    let desk = document.getElementById("sdpIncidentDesk");

    if (!desk) {
      desk = document.createElement("section");
      desk.id = "sdpIncidentDesk";
      desk.style.cssText =
        "position:fixed;inset:0;z-index:1000002;background:#061f1c;overflow-y:auto;padding:14px;color:#e5f1e9";

      desk.innerHTML = `
        <div style="max-width:850px;margin:0 auto;padding-bottom:35px">

          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div>
              <div style="font-size:9px;letter-spacing:2px;color:#d8b5f1;font-weight:800">
                SDP-BESR · OPERATIONS
              </div>
              <h2 style="font-size:22px;margin:8px 0">Incident Coordination Desk</h2>
              <div id="sdpIncidentScope" style="font-size:11px;color:#a9c7b8">
                Loading authorised scope...
              </div>
            </div>
            <button id="sdpIncidentClose"
              style="padding:11px;border:1px solid #8755a8;border-radius:8px;background:#302447;color:white">
              Close
            </button>
          </div>

          <div style="margin-top:18px;padding:14px;background:#123a33;border:1px solid #456b60;border-radius:10px">
            <b style="font-size:11px;color:#f0c17c">REPORT SEARCH</b>

            <input id="sdpIncidentSearch"
              type="search"
              placeholder="Search description, ward or polling-unit code..."
              style="width:100%;box-sizing:border-box;margin-top:10px;padding:13px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white">

            <select id="sdpIncidentStatus"
              style="width:100%;margin-top:10px;padding:13px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white">
              <option value="">All statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under review</option>
              <option value="referred">Referred</option>
              <option value="closed">Closed</option>
              <option value="unsubstantiated">Unsubstantiated</option>
            </select>

            <select id="sdpIncidentCategory"
              style="width:100%;margin-top:10px;padding:13px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white">
              <option value="">All categories</option>
              <option value="security_concern">Security concern</option>
              <option value="access_obstruction">Access obstruction</option>
              <option value="equipment_issue">Equipment issue</option>
              <option value="procedure_concern">Procedure concern</option>
              <option value="other">Other</option>
            </select>

            <button id="sdpIncidentSearchButton"
              style="width:100%;padding:13px;margin-top:12px;border:0;border-radius:8px;background:#ed8a36;color:#172b25;font-weight:800">
              SEARCH INCIDENT REGISTER
            </button>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:18px 0 10px">
            <b style="font-size:12px;color:#f0c17c">INCIDENT REGISTER</b>
            <span id="sdpIncidentCount" style="font-size:10px;color:#a9c7b8">Loading...</span>
          </div>

          <div id="sdpIncidentResults">
            <div style="padding:20px;background:#123a33;border-radius:9px">
              Loading incident reports...
            </div>
          </div>

          <div style="display:flex;gap:10px;margin-top:14px">
            <button id="sdpIncidentPrevious"
              style="flex:1;padding:12px;border:1px solid #456b60;border-radius:8px;background:#123a33;color:white">
              Previous
            </button>
            <button id="sdpIncidentNext"
              style="flex:1;padding:12px;border:1px solid #8755a8;border-radius:8px;background:#302447;color:white">
              Next
            </button>
          </div>

          <p style="font-size:9px;line-height:1.6;color:#a9c7b8;margin-top:18px">
            Reports are observations or allegations awaiting appropriate review.
            Displaying a report does not establish that the allegation is true.
            This desk is currently read-only.
          </p>
        </div>
      `;

      document.body.appendChild(desk);

      let offset = 0;
      const pageSize = 50;
      let total = 0;

      const results = desk.querySelector("#sdpIncidentResults");
      const count = desk.querySelector("#sdpIncidentCount");

      async function loadIncidentReports() {
        results.innerHTML = `
          <div style="padding:20px;background:#123a33;border-radius:9px">
            Loading incident reports...
          </div>
        `;

        const { data, error } = await window.sdpSupabase.rpc(
          "sdp_situation_room_incident_queue",
          {
            p_status: desk.querySelector("#sdpIncidentStatus").value || null,
            p_category: desk.querySelector("#sdpIncidentCategory").value || null,
            p_search: desk.querySelector("#sdpIncidentSearch").value.trim() || null,
            p_limit: pageSize,
            p_offset: offset
          }
        );

        if (error) {
          results.innerHTML = `
            <div style="padding:15px;background:#3b2526;border:1px solid #b75c51;border-radius:9px;color:#ffd0c8">
              <b>Could not load incident register.</b>
              <p style="font-size:10px">${escapeHtml(error.message)}</p>
            </div>
          `;
          count.textContent = "Loading failed";
          return;
        }

        total = Number(data.total_matching || 0);

        desk.querySelector("#sdpIncidentScope").textContent =
          "Authorised scope: " + data.scope_value + " · " +
          data.scope_type.toUpperCase();

        count.textContent =
          total.toLocaleString("en-GB") + " matching reports";

        const reports = data.reports || [];

        if (!reports.length) {
          results.innerHTML = `
            <div style="padding:22px;background:#123a33;border:1px solid #456b60;border-radius:9px;color:#a9c7b8">
              No incident reports match the selected filters in this authorised scope.
            </div>
          `;
        } else {
          results.innerHTML = reports.map(report => {
            const date = report.reported_at
              ? new Date(report.reported_at).toLocaleString("en-GB")
              : "Date unavailable";

            return `
              <article style="padding:15px;margin-bottom:10px;background:#123a33;border:1px solid #456b60;border-radius:10px">

                <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap">
                  <b style="font-size:12px;color:#fff">
                    ${escapeHtml((report.category || "Other").replaceAll("_"," ").toUpperCase())}
                  </b>

                  <span style="font-size:9px;color:#f0c17c">
                    ${escapeHtml((report.status || "unknown").replaceAll("_"," ").toUpperCase())}
                  </span>
                </div>

                <p style="font-size:11px;line-height:1.6;color:#d0ded7">
                  ${escapeHtml(report.description || "No description supplied")}
                </p>

                <div style="font-size:10px;line-height:1.8;color:#a9c7b8">
                  <b>Location:</b> ${escapeHtml(report.lga || "")} LGA<br>
                  <b>Ward:</b> ${escapeHtml(report.ward || "Unavailable")}<br>
                  <b>Polling unit:</b> ${escapeHtml(report.polling_unit || "Unavailable")}<br>
                  <b>PU code:</b> ${escapeHtml(report.polling_unit_code || "Unavailable")}<br>
                  <b>Observed:</b> ${escapeHtml(report.observed_at || "Not recorded")}<br>
                  <b>Reported:</b> ${escapeHtml(date)}
                </div>

                <div style="margin-top:10px;padding:9px;border-left:3px solid #d69b4e;background:#092d28;font-size:9px;color:#e5c99f">
                  INFORMATION ONLY · Verification and further action require authorised procedures.
                </div>
              </article>
            `;
          }).join("");
        }

        desk.querySelector("#sdpIncidentPrevious").disabled = offset === 0;
        desk.querySelector("#sdpIncidentNext").disabled =
          offset + pageSize >= total;
      }

      desk.querySelector("#sdpIncidentClose").onclick = () => desk.remove();

      desk.querySelector("#sdpIncidentSearchButton").onclick = () => {
        offset = 0;
        loadIncidentReports();
      };

      desk.querySelector("#sdpIncidentPrevious").onclick = () => {
        offset = Math.max(0, offset - pageSize);
        loadIncidentReports();
      };

      desk.querySelector("#sdpIncidentNext").onclick = () => {
        if (offset + pageSize < total) {
          offset += pageSize;
          loadIncidentReports();
        }
      };

      loadIncidentReports();
    } else {
      desk.style.display = "block";
    }
  }

  // Add the Incident Coordination Desk entry to the administrator workspace.
  const incidentButton = document.createElement("button");
  incidentButton.type = "button";
  incidentButton.textContent = "OPEN INCIDENT COORDINATION DESK";
  incidentButton.style.cssText =
    "width:100%;padding:15px;margin-top:14px;border:1px solid #a36bc1;border-radius:9px;background:#302447;color:white;font-weight:800";

  incidentButton.onclick = openIncidentCoordinationDesk;

  const workspacePanel = document.getElementById("sdpRoleWorkspace");

  if (
    access.role === "situation_room_admin" &&
    workspacePanel &&
    !document.getElementById("sdpIncidentDeskButton")
  ) {
    incidentButton.id = "sdpIncidentDeskButton";
    workspacePanel.appendChild(incidentButton);
  }

  // PHASE 4.3C: Incident Verifier Review Desk
  if (access.role === "incident_verifier") {
    const verifierButton = document.createElement("button");

    verifierButton.id = "sdpVerifierDeskButton";
    verifierButton.type = "button";
    verifierButton.textContent = "OPEN INCIDENT VERIFICATION DESK";
    verifierButton.style.cssText =
      "width:100%;padding:15px;margin-top:14px;border:1px solid #a36bc1;border-radius:9px;background:#302447;color:white;font-weight:800";

    panel.appendChild(verifierButton);

    verifierButton.onclick = openVerifierDesk;
  }

  function openVerifierDesk() {
    let desk = document.getElementById("sdpVerifierDesk");

    if (desk) {
      desk.style.display = "block";
      return;
    }

    desk = document.createElement("section");
    desk.id = "sdpVerifierDesk";
    desk.style.cssText =
      "position:fixed;inset:0;z-index:1000003;background:#061f1c;overflow-y:auto;padding:14px;color:#e5f1e9";

    desk.innerHTML = `
      <div style="max-width:850px;margin:0 auto;padding-bottom:35px">

        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
          <div>
            <div style="font-size:9px;letter-spacing:2px;color:#d8b5f1;font-weight:800">
              SDP-BESR · VERIFICATION
            </div>
            <h2 style="font-size:22px;margin:8px 0">Incident Verification Desk</h2>
            <div id="sdpVerifierScope" style="font-size:11px;color:#a9c7b8">
              Loading authorised scope...
            </div>
          </div>

          <button id="sdpVerifierClose"
            style="padding:11px;border:1px solid #8755a8;border-radius:8px;background:#302447;color:white">
            Close
          </button>
        </div>

        <div style="margin-top:18px;padding:14px;background:#123a33;border:1px solid #456b60;border-radius:10px">

          <b style="font-size:11px;color:#f0c17c">REVIEW QUEUE</b>

          <select id="sdpVerifierStatus"
            style="width:100%;margin-top:10px;padding:13px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white">
            <option value="">All statuses</option>
            <option value="submitted">Submitted</option>
            <option value="under_review">Under review</option>
            <option value="referred">Referred</option>
            <option value="closed">Closed</option>
            <option value="unsubstantiated">Unsubstantiated</option>
          </select>

          <button id="sdpVerifierRefresh"
            style="width:100%;padding:13px;margin-top:12px;border:0;border-radius:8px;background:#ed8a36;color:#172b25;font-weight:800">
            REFRESH REVIEW QUEUE
          </button>
        </div>

        <div style="display:flex;justify-content:space-between;align-items:center;margin:18px 0 10px">
          <b style="font-size:12px;color:#f0c17c">INCIDENTS FOR REVIEW</b>
          <span id="sdpVerifierCount" style="font-size:10px;color:#a9c7b8">Loading...</span>
        </div>

        <div id="sdpVerifierResults">
          Loading reports...
        </div>

        <div style="display:flex;gap:10px;margin-top:14px">
          <button id="sdpVerifierPrevious"
            style="flex:1;padding:12px;border:1px solid #456b60;border-radius:8px;background:#123a33;color:white">
            Previous
          </button>

          <button id="sdpVerifierNext"
            style="flex:1;padding:12px;border:1px solid #8755a8;border-radius:8px;background:#302447;color:white">
            Next
          </button>
        </div>

        <p style="font-size:9px;line-height:1.6;color:#a9c7b8;margin-top:18px">
          Verification decisions must be based on documented evidence and
          careful review. A report is not proof of an allegation.
        </p>
      </div>
    `;

    document.body.appendChild(desk);

    let offset = 0;
    const pageSize = 50;
    let total = 0;

    const results = desk.querySelector("#sdpVerifierResults");
    const count = desk.querySelector("#sdpVerifierCount");

    async function loadVerifierQueue() {
      results.innerHTML = `
        <div style="padding:18px;background:#123a33;border-radius:9px">
          Loading authorised reports...
        </div>
      `;

      const { data, error } = await window.sdpSupabase.rpc(
        "sdp_incident_verifier_queue",
        {
          p_status: desk.querySelector("#sdpVerifierStatus").value || null,
          p_limit: pageSize,
          p_offset: offset
        }
      );

      if (error) {
        results.innerHTML = `
          <div style="padding:15px;background:#3b2526;border:1px solid #b75c51;border-radius:9px;color:#ffd0c8">
            <b>Could not load verification queue.</b>
            <p>${escapeHtml(error.message)}</p>
          </div>
        `;
        count.textContent = "Loading failed";
        return;
      }

      total = Number(data.total_matching || 0);

      desk.querySelector("#sdpVerifierScope").textContent =
        "Authorised scope: " + data.scope_value + " · " +
        data.scope_type.toUpperCase();

      count.textContent =
        total.toLocaleString("en-GB") + " matching reports";

      const reports = data.reports || [];

      if (!reports.length) {
        results.innerHTML = `
          <div style="padding:22px;background:#123a33;border:1px solid #456b60;border-radius:9px;color:#a9c7b8">
            No incident reports are available for the selected review filter.
          </div>
        `;
      } else {
        results.innerHTML = reports.map(report => `
          <article data-incident-id="${escapeHtml(report.id)}"
            style="padding:15px;margin-bottom:12px;background:#123a33;border:1px solid #456b60;border-radius:10px">

            <b style="font-size:12px;color:#fff">
              ${escapeHtml((report.category || "Other").replaceAll("_"," ").toUpperCase())}
            </b>

            <div style="font-size:9px;color:#f0c17c;margin-top:7px">
              STATUS: ${escapeHtml((report.status || "").replaceAll("_"," ").toUpperCase())}
            </div>

            <p style="font-size:11px;line-height:1.6;color:#d0ded7">
              ${escapeHtml(report.description || "No description supplied")}
            </p>

            <div style="font-size:10px;line-height:1.8;color:#a9c7b8">
              <b>Location:</b> ${escapeHtml(report.lga || "")} LGA<br>
              <b>Ward:</b> ${escapeHtml(report.ward || "Unavailable")}<br>
              <b>Polling unit:</b> ${escapeHtml(report.polling_unit || "Unavailable")}<br>
              <b>PU code:</b> ${escapeHtml(report.polling_unit_code || "Unavailable")}<br>
              <b>Observed:</b> ${escapeHtml(report.observed_at || "Not recorded")}
            </div>

            ${
              report.status === "submitted" ||
              report.status === "under_review"
                ? `
                  <div style="margin-top:13px;border-top:1px solid #456b60;padding-top:12px">

                    <label style="font-size:10px;color:#f0c17c">
                      REVIEW DECISION
                    </label>

                    <select data-review-action
                      style="width:100%;padding:12px;margin-top:7px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white">

                      ${
                        report.status === "submitted"
                          ? `<option value="accepted_for_review">Accept for review</option>`
                          : ""
                      }

                      ${
                        report.status === "under_review"
                          ? `
                            <option value="referred">Refer for further action</option>
                            <option value="closed">Close after review</option>
                            <option value="marked_unsubstantiated">Mark unsubstantiated</option>
                          `
                          : ""
                      }
                    </select>

                    <textarea data-review-notes
                      rows="4"
                      maxlength="3000"
                      placeholder="Enter the reasons for your decision and supporting review notes..."
                      style="width:100%;box-sizing:border-box;padding:12px;margin-top:10px;border:1px solid #456b60;border-radius:8px;background:#092d28;color:white"></textarea>

                    <button data-review-submit
                      style="width:100%;padding:13px;margin-top:10px;border:0;border-radius:8px;background:#ed8a36;color:#172b25;font-weight:800">
                      SUBMIT REVIEW DECISION
                    </button>

                    <div data-review-message
                      style="font-size:10px;margin-top:8px;color:#a9c7b8"></div>
                  </div>
                `
                : `
                  <div style="margin-top:12px;padding:10px;background:#092d28;border-radius:8px;font-size:10px;color:#a9c7b8">
                    This report is not currently available for another review decision.
                    Current status: ${escapeHtml(report.status || "Unknown")}
                  </div>
                `
            }
          </article>
        `).join("");

        // Bind review actions to each incident card.
        results.querySelectorAll("[data-review-submit]").forEach(button => {
          button.addEventListener("click", async () => {
            const card = button.closest("[data-incident-id]");
            const incidentId = card.dataset.incidentId;
            const action = card.querySelector("[data-review-action]").value;
            const notes = card.querySelector("[data-review-notes]").value.trim();
            const message = card.querySelector("[data-review-message]");

            if (notes.length < 5) {
              message.textContent = "Please provide meaningful review notes (at least 5 characters).";
              return;
            }

            const confirmed = window.confirm(
              "Submit this incident review decision? This action will be recorded in the audit history."
            );

            if (!confirmed) return;

            button.disabled = true;
            button.textContent = "SUBMITTING...";

            const { data: decision, error: decisionError } =
              await window.sdpSupabase.rpc(
                "sdp_incident_review_action",
                {
                  p_incident_id: incidentId,
                  p_action: action,
                  p_notes: notes
                }
              );

            if (decisionError) {
              button.disabled = false;
              button.textContent = "SUBMIT REVIEW DECISION";
              message.textContent = "Decision rejected: " + decisionError.message;
              return;
            }

            message.textContent =
              "Decision recorded. New status: " +
              decision.new_status.replaceAll("_"," ").toUpperCase();

            await loadVerifierQueue();
          });
        });
      }

      desk.querySelector("#sdpVerifierPrevious").disabled = offset === 0;
      desk.querySelector("#sdpVerifierNext").disabled =
        offset + pageSize >= total;
    }

    desk.querySelector("#sdpVerifierClose").onclick = () => desk.remove();

    desk.querySelector("#sdpVerifierRefresh").onclick = () => {
      offset = 0;
      loadVerifierQueue();
    };

    desk.querySelector("#sdpVerifierPrevious").onclick = () => {
      offset = Math.max(0, offset - pageSize);
      loadVerifierQueue();
    };

    desk.querySelector("#sdpVerifierNext").onclick = () => {
      if (offset + pageSize < total) {
        offset += pageSize;
        loadVerifierQueue();
      }
    };

    loadVerifierQueue();
  }

  if ([
    "situation_room_admin",
    "camera_admin",
    "lga_camera_coordinator",
    "ward_camera_focal_officer"
  ].includes(access.role)) {
    // These roles have live operational modules implemented below.
    // Render the relevant dashboard instead of the generic placeholder.
    loadOperationalOverview();
  } else {
    const root = document.getElementById("sdpOverviewLive");

    if (root) {
      root.innerHTML = `
        <div style="padding:15px;background:#092d28;border-radius:9px;color:#c4d8ce">
          This role's operational dashboard is awaiting its module integration.
        </div>
      `;
    }
  }
}

  async function verifyAccess() {
    lock();
    say("Checking your SDP-BESR access...");
    const { data, error } = await client.rpc("sdp_my_access");
    if (error) throw error;
    const access = data || {};
    if (access.account_status !== "active") {
      await client.auth.signOut();
      if (access.account_status === "pending") {
        say("Your account request has been received. An authorised administrator must approve your access before you can enter.");
      } else if (access.account_status === "suspended") {
        say("This account is suspended. Contact the platform administrator.");
      } else {
        say("No SDP-BESR access record was found for this account. Submit an access request.");
      }
      return;
    }

    installLogoutControl();

    const { data: gpsAdmin } = await client.rpc("is_gps_admin");
    if (gpsAdmin === true || ["gps_admin", "super_admin"].includes(access.role)) {
      gate.style.display = "none";
      app.style.visibility = "visible";
      say("Administrator access verified.", "#9ce0bd");
      installAdminNav();
      return;
    }

    if (!ROLE_WORKSPACES[access.role]) {
      await client.auth.signOut({ scope: "local" });
      say("Your account has an unrecognised operational role. Contact the platform administrator.", "#ffaaa4");
      return;
    }

    gate.style.display = "none";
    app.style.visibility = "visible";

    renderRoleWorkspace(access);

    say("Access verified. Opening your authorised role workspace.", "#9ce0bd");
  }

  form.addEventListener("submit", async function (event) {
    event.preventDefault();

    const email = loginEmail.value.trim();
    const password = loginPassword.value;

    if (!email || !password) {
      say("Enter your email address and password before signing in.", "#ffaaa4");
      return;
    }

    submit.disabled = true;
    submit.textContent = "Signing in...";

    // Clear the visible password immediately.
    loginPassword.value = "";

    try {
      const { error } = await client.auth.signInWithPassword({
        email,
        password
      });

      if (error) throw error;

      await verifyAccess();

    } catch (error) {
      await client.auth.signOut({ scope: "local" }).catch(() => {});
      say(error.message, "#ffaaa4");

    } finally {
      loginPassword.value = "";
      submit.disabled = false;
      submit.textContent = "Sign In";
    }
  });

  document.getElementById("sdpShowRequest").addEventListener("click", showRequest);
  document.getElementById("sdpBackToLogin").addEventListener("click", showLogin);
  document.getElementById("sdpRequestAccess").addEventListener("click", async function () {
    const fullName = document.getElementById("sdpRequestName").value.trim();
    const email = document.getElementById("sdpRequestEmail").value.trim();
    const password = document.getElementById("sdpRequestPassword").value;
    const passwordConfirm = document.getElementById("sdpRequestConfirm").value;
    if (!fullName || !email || password.length < 10) {
      say("Enter your full name, email and a password of at least 10 characters.", "#ffaaa4");
      return;
    }
    if (password !== passwordConfirm) {
      say("The passwords do not match.", "#ffaaa4");
      return;
    }
    const button = this;
    button.disabled = true;
    button.textContent = "Submitting...";
    try {
      const { data, error } = await client.auth.signUp({
        email, password, options: { data: { full_name: fullName } }
      });
      if (error) throw error;
      if (data.session) await client.auth.signOut();
      say("Access request submitted. Your account remains pending until an administrator approves it. If email confirmation is enabled, confirm your email first.", "#9ce0bd");
      showLogin();
    } catch (error) {
      say(error.message, "#ffaaa4");
    } finally {
      button.disabled = false;
      button.textContent = "Submit Access Request";
    }
  });

  async function manageAccess() {
    const { data: current } = await client.rpc("sdp_my_access");
    const { data: gpsAdmin } = await client.rpc("is_gps_admin");
    if (!(gpsAdmin === true || ["gps_admin", "super_admin"].includes(current?.role))) return;

    let panel = document.getElementById("sdpAccessPanel");
    if (!panel) {
      panel = document.createElement("section");
      panel.id = "sdpAccessPanel";
      panel.style.cssText = "position:fixed;inset:0;z-index:1000001;background:#001c1beF;overflow:auto;padding:18px";
      panel.innerHTML = `
        <div style="max-width:1050px;margin:20px auto;background:#103b35;border:1px solid #397065;border-radius:13px;padding:18px">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
            <div><b style="font-size:17px">User access management</b><p style="color:#a6c0b6;font-size:11px">Register, assign, suspend, deregister, replace or reinstate officers. Historical activity is retained.</p></div>
            <button id="sdpAccessClose" class="secondary">Close</button>
          </div>
          <div id="sdpAccessRows" style="overflow:auto;margin-top:14px">Loading accounts...</div>
        </div>`;
      document.body.appendChild(panel);
      document.getElementById("sdpAccessClose").onclick = () => panel.remove();
    }
    const rows = panel.querySelector("#sdpAccessRows");
    rows.textContent = "Loading accounts...";
    const { data, error } = await client.functions.invoke("sdp-access-admin", { body: { action: "list" } });
    if (error || data?.error) { rows.textContent = data?.error || error.message; return; }
    const users = data.users || [];


    // Load the complete verified Benue geographical directory.
    // Supabase returns a limited number of rows per request,
    // so retrieve the directory in batches.

    let geographyRows = [];
    let geographyLoadError = null;

    try {
      const PAGE_SIZE = 1000;
      let offset = 0;
      let keepLoading = true;

      while (keepLoading) {
        const { data: geo, error: geoError } = await client
          .from("benue_polling_units")
          .select(
            "lga_name,ward_code,ward_name,full_code,pu_name,pu_code"
          )
          .eq("verification_status", "verified")
          .order("lga_name", { ascending: true })
          .order("ward_code", { ascending: true })
          .order("pu_code", { ascending: true })
          .range(offset, offset + PAGE_SIZE - 1);

        if (geoError) throw geoError;

        const batch = geo || [];

        geographyRows.push(...batch);

        if (batch.length < PAGE_SIZE) {
          keepLoading = false;
        } else {
          offset += PAGE_SIZE;
        }
      }

      console.log(
        "Complete verified geographical directory loaded:",
        geographyRows.length,
        "polling-unit records"
      );

      if (!geographyRows.length) {
        throw new Error(
          "No verified polling-unit records were returned."
        );
      }

    } catch (geoError) {
      geographyLoadError = geoError;
      console.error(
        "Geographical directory loading failed:",
        geoError
      );
    }

    rows.innerHTML = (users.length ? users.map(u => `
      <article style="border:1px solid #32665b;border-radius:9px;padding:12px;margin:8px 0;background:#0c302c">
        <b>${escapeHtml(u.full_name || "Name not supplied")}</b>
        <div style="font-size:10px;color:#a6c0b6;margin:4px 0 9px">${escapeHtml(u.email || "")} · ${u.invitation_pending ? "INVITATION PENDING" : escapeHtml(u.account_status)} · ${escapeHtml(u.role || "No role")}</div>
        ${u.invitation_pending ? '<div style="display:flex;justify-content:flex-end;margin:0 0 9px"><button data-action="resend_invitation" class="secondary" style="border-color:#e5bd68;color:#f0c17c">↻ Resend activation link</button></div>' : u.account_status === "active" ? '<div style="display:flex;justify-content:flex-end;margin:0 0 9px"><button data-action="resend_password_setup" class="secondary" style="border-color:#e5bd68;color:#f0c17c">↻ Resend password setup link</button></div>' : ''}
        <div style="display:flex;gap:7px;flex-wrap:wrap;align-items:center">
          <select data-role style="padding:8px;background:#092d28;color:white;border:1px solid #39695e;border-radius:6px">
            <option value="situation_room_admin">Situation Room Admin</option><option value="camera_admin">State Camera Network Administrator</option><option value="lga_camera_coordinator">LGA Camera Coordinator</option><option value="ward_camera_focal_officer">Ward Camera Focal Officer</option><option value="camera_operator">Camera Operator</option><option value="lga_coordinator">LGA Coordinator</option><option value="ward_officer">Ward Officer</option><option value="incident_verifier">Incident Verifier</option><option value="evidence_officer">Evidence Officer</option><option value="legal_officer">Legal Officer</option><option value="read_only">Read Only</option>
          </select>
          <select data-scope style="padding:8px;background:#092d28;color:white;border:1px solid #39695e;border-radius:6px"><option value="state">Statewide</option><option value="lga">LGA</option><option value="ward">Ward</option><option value="polling_unit">Polling Unit</option></select>
          <div data-geography style="display:flex;gap:7px;flex-wrap:wrap">
            <select data-lga disabled><option value="">Loading LGAs...</option></select>
            <select data-ward disabled><option value="">Select ward</option></select>
            <select data-pu disabled><option value="">Select polling unit</option></select>
          </div>
          <button data-action="approve" class="primary">Approve / Update role</button>
          <button data-action="suspend" class="secondary" ${u.account_status !== "active" ? "hidden" : ""}>Suspend</button>
          <button data-action="deregister" class="secondary" style="border-color:#b75c51;color:#ffd0c8" ${u.account_status !== "active" ? "hidden" : ""}>Deregister</button>
          <button data-action="reinstate" class="secondary" ${!["suspended","deregistered"].includes(u.account_status) ? "hidden" : ""}>Reinstate</button>
        </div>
      </article>`).join("")
      : '<div style="padding:12px;color:#b8ccc4">No existing accounts yet.</div>') + `
      <section style="border:1px solid #b27ad0;border-radius:10px;padding:14px;margin:8px 0 16px;background:#172f35">
        <b style="color:#f0c17c">Register an authorised party officer</b>
        <p style="font-size:10px;color:#b8ccc4">The administrator registers each officer and assigns a role and geographical scope. Officers can be suspended or deregistered and replaced. Former officers can be reinstated without losing their history.</p>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:8px">
          <input id="sdpNewFullName" placeholder="Full name" autocomplete="off">
          <input id="sdpNewEmail" type="email" placeholder="Official email address" autocomplete="off">
          <select id="sdpNewRole"><option value="situation_room_admin">Situation Room Administrator</option><option value="camera_admin">State Camera Network Administrator</option><option value="lga_camera_coordinator">LGA Camera Coordinator</option><option value="ward_camera_focal_officer">Ward Camera Focal Officer</option><option value="camera_operator">Camera Operator</option><option value="lga_coordinator">LGA Coordinator</option><option value="ward_officer">Ward Officer</option><option value="incident_verifier">Incident Verifier</option><option value="evidence_officer">Evidence Officer</option><option value="legal_officer">Legal Officer</option><option value="read_only">Read-only Officer</option></select>
          <select id="sdpNewScope"><option value="state">Statewide</option><option value="lga">LGA</option><option value="ward">Ward</option><option value="polling_unit">Polling Unit</option></select>
          <div id="sdpNewGeography" style="display:flex;flex-direction:column;gap:12px;grid-column:1/-1;width:100%;min-width:0">
            <div data-new-lga-wrap style="display:flex;flex-direction:column;gap:6px;width:100%">
              <label for="sdpNewLgaSearch" style="font-weight:600;color:#e7c58a">1. Local Government Area</label>
              <input id="sdpNewLgaSearch" type="search" placeholder="🔎 Search LGA..." autocomplete="off" style="width:100%;box-sizing:border-box">
              <select id="sdpNewLga" style="width:100%;box-sizing:border-box"><option value="">Select LGA</option></select>
            </div>
            <div data-new-ward-wrap style="display:flex;flex-direction:column;gap:6px;width:100%">
              <label for="sdpNewWardSearch" style="font-weight:600;color:#e7c58a">2. Electoral Ward</label>
              <input id="sdpNewWardSearch" type="search" placeholder="🔎 Search ward..." autocomplete="off" disabled style="width:100%;box-sizing:border-box">
              <select id="sdpNewWard" disabled style="width:100%;box-sizing:border-box"><option value="">Select ward</option></select>
            </div>
            <div data-new-pu-wrap style="display:flex;flex-direction:column;gap:6px;width:100%">
              <label for="sdpNewPuSearch" style="font-weight:600;color:#e7c58a">3. Polling Unit</label>
              <input id="sdpNewPuSearch" type="search" placeholder="🔎 Search polling unit or code..." autocomplete="off" disabled style="width:100%;box-sizing:border-box">
              <select id="sdpNewPu" disabled style="width:100%;box-sizing:border-box"><option value="">Select polling unit</option></select>
            </div>
          </div>
        </div>
        <button id="sdpCreateOfficer" class="primary" style="margin-top:10px">Create account and send invitation</button>
        <span id="sdpCreateOfficerStatus" style="font-size:10px;color:#b8ccc4"></span>
      </section>`;
    // Searchable, cascading geography selectors for new officer registration.
    const newLga = rows.querySelector("#sdpNewLga");
    const newWard = rows.querySelector("#sdpNewWard");
    const newPu = rows.querySelector("#sdpNewPu");
    const newLgaSearch = rows.querySelector("#sdpNewLgaSearch");
    const newWardSearch = rows.querySelector("#sdpNewWardSearch");
    const newPuSearch = rows.querySelector("#sdpNewPuSearch");
    const newScope = rows.querySelector("#sdpNewScope");
    const lgaWrap = rows.querySelector("[data-new-lga-wrap]");
    const wardWrap = rows.querySelector("[data-new-ward-wrap]");
    const puWrap = rows.querySelector("[data-new-pu-wrap]");

    const registrationLgas = [...new Set(geographyRows.map(x => x.lga_name).filter(Boolean))]
      .sort((a,b) => a.localeCompare(b));
    const registrationWards = () => {
      const map = new Map();
      geographyRows.filter(x => x.lga_name === newLga.value).forEach(x => {
        if (x.ward_code) map.set(String(x.ward_code), x.ward_name || String(x.ward_code));
      });
      return [...map].sort((a,b) => a[1].localeCompare(b[1]));
    };
    const registrationUnits = () => geographyRows.filter(x =>
      x.lga_name === newLga.value && String(x.ward_code) === newWard.value
    ).sort((a,b) => {
      // Keep polling units in official register-code order (001, 002, 003 ...).
      const codeA = String(a.full_code || a.pu_code || "").trim();
      const codeB = String(b.full_code || b.pu_code || "").trim();
      return codeA.localeCompare(codeB, undefined, {numeric:true, sensitivity:"base"}) ||
        String(a.pu_name || "").localeCompare(String(b.pu_name || ""));
    });

    function setSelectOptions(select, entries, placeholder, query = "") {
      const selected = select.value;
      const filtered = entries.filter(entry => entry.label.toLowerCase().includes(query.trim().toLowerCase()));
      select.innerHTML = '<option value="">' + escapeHtml(placeholder) + '</option>' +
        filtered.map(entry => '<option value="' + escapeHtml(entry.value) + '">' + escapeHtml(entry.label) + '</option>').join("");
      if (filtered.some(entry => entry.value === selected)) select.value = selected;
    }
    function refreshNewLgas() {
      setSelectOptions(newLga, registrationLgas.map(x => ({value:x,label:x})), "Select LGA", newLgaSearch.value);
    }
    function refreshNewWards() {
      setSelectOptions(newWard, registrationWards().map(([code,name]) => ({value:code,label:name + " (" + code + ")"})), "Select ward", newWardSearch.value);
    }
    function refreshNewUnits() {
      setSelectOptions(newPu, registrationUnits().map(x => ({value:x.full_code,label:(x.pu_name || x.pu_code || x.full_code) + " — " + x.full_code})), "Select polling unit", newPuSearch.value);
    }
    function resetNewWardAndUnit() {
      newWard.value = ""; newWardSearch.value = ""; newWardSearch.disabled = !newLga.value;
      newPu.value = ""; newPuSearch.value = ""; newPuSearch.disabled = true;
      newPu.disabled = true; refreshNewWards(); refreshNewUnits();
      newWard.disabled = !newLga.value;
    }
    function updateNewScopeVisibility() {
      const scope = newScope.value;
      lgaWrap.hidden = scope === "state";
      wardWrap.hidden = !["ward","polling_unit"].includes(scope);
      puWrap.hidden = scope !== "polling_unit";
      if (scope === "state") {
        newLga.value = ""; newWard.value = ""; newPu.value = "";
      }
    }
    refreshNewLgas();
    newLgaSearch.addEventListener("input", refreshNewLgas);
    newWardSearch.addEventListener("input", refreshNewWards);
    newPuSearch.addEventListener("input", refreshNewUnits);
    newLga.addEventListener("change", () => { resetNewWardAndUnit(); });
    newWard.addEventListener("change", () => {
      newPu.value = ""; newPuSearch.value = "";
      newPuSearch.disabled = !newWard.value; newPu.disabled = !newWard.value;
      refreshNewUnits();
    });
    newScope.addEventListener("change", updateNewScopeVisibility);
    updateNewScopeVisibility();
    if (geographyLoadError || !geographyRows.length) {
      rows.querySelector("#sdpCreateOfficer").disabled = true;
      rows.querySelector("#sdpCreateOfficerStatus").textContent = "The verified geographical directory could not be loaded. Refresh and try again.";
    }

    rows.querySelector("#sdpCreateOfficer").onclick = async () => {
      const value = id => rows.querySelector("#"+id).value.trim();
      const payload = {action:"create",full_name:value("sdpNewFullName"),email:value("sdpNewEmail"),role:value("sdpNewRole"),scope_type:value("sdpNewScope"),lga_name:value("sdpNewLga"),ward_code:value("sdpNewWard"),full_code:value("sdpNewPu")};
      const status = rows.querySelector("#sdpCreateOfficerStatus");
      const button = rows.querySelector("#sdpCreateOfficer");
      if (!payload.full_name || !payload.email) { status.textContent="Enter the officer's full name and email."; return; }
      button.disabled=true; status.textContent="Creating account and sending invitation...";
      let result;
      try {
        result = await client.functions.invoke("sdp-access-admin",{body:payload});
      } catch (invokeError) {
        status.textContent = invokeError?.message || "The registration request could not be completed.";
        button.disabled=false;
        return;
      }
      if (result.error || result.data?.error) {
        let detail = result.data?.error || "";
        const context = result.error?.context;
        if (!detail && context && typeof context.json === "function") {
          try {
            const body = await context.json();
            detail = body?.error || body?.message || "";
          } catch (_) {}
        }
        const statusCode = context?.status;
        status.textContent = detail || (statusCode ? "Registration failed (HTTP " + statusCode + "). Please try again or contact the administrator." : result.error?.message || "Registration failed.");
        button.disabled=false;
        return;
      }
      status.textContent=result.data?.message || "Account created.";
      await manageAccess();
    };

    rows.querySelectorAll("article").forEach((card, index) => {
      const user = users[index];
      const scopeSelect = card.querySelector("[data-scope]");
      const lgaSelect = card.querySelector("[data-lga]");
      const wardSelect = card.querySelector("[data-ward]");
      const puSelect = card.querySelector("[data-pu]");
      const lgas = [...new Set(geographyRows.map(x => x.lga_name).filter(Boolean))];
      lgaSelect.innerHTML = '<option value="">Select LGA</option>' +
        lgas.map(x => `<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join("");
      lgaSelect.disabled = false;

      function fillWards() {
        const found = new Map();
        geographyRows.filter(x => x.lga_name === lgaSelect.value).forEach(x => {
          found.set(String(x.ward_code), x.ward_name);
        });
        wardSelect.innerHTML = '<option value="">Select ward</option>' +
          [...found].map(([code,name]) => `<option value="${escapeHtml(code)}">${escapeHtml(name)} (${escapeHtml(code)})</option>`).join("");
        wardSelect.disabled = !lgaSelect.value;
        puSelect.innerHTML = '<option value="">Select polling unit</option>';
        puSelect.disabled = true;
      }
      function fillPollingUnits() {
        const units = geographyRows.filter(x =>
          x.lga_name === lgaSelect.value && String(x.ward_code) === wardSelect.value);
        puSelect.innerHTML = '<option value="">Select polling unit</option>' +
          units.map(x => `<option value="${escapeHtml(x.full_code)}">${escapeHtml(x.pu_name || x.pu_code || x.full_code)} — ${escapeHtml(x.full_code)}</option>`).join("");
        puSelect.disabled = !wardSelect.value;
      }
      lgaSelect.addEventListener("change", fillWards);
      wardSelect.addEventListener("change", fillPollingUnits);
      scopeSelect.addEventListener("change", () => {
        const state = scopeSelect.value === "state";
        lgaSelect.hidden = wardSelect.hidden = puSelect.hidden = state;
        if (state) { lgaSelect.value = ""; fillWards(); }
      });
      scopeSelect.dispatchEvent(new Event("change"));

      card.querySelectorAll("button[data-action]").forEach(button => {
        button.onclick = async () => {
          const action = button.dataset.action;
          if (action === "resend_password_setup") {
            if (!window.confirm("Send a password setup link to " + (user.email || "this officer") + "?")) return;
            button.disabled = true;
            button.textContent = "Sending password link...";
            const resend = await client.functions.invoke("sdp-access-admin", {
              body: { action: "resend_password_setup", user_id: user.user_id }
            });
            if (resend.error || resend.data?.error) {
              alert(resend.data?.error || resend.error.message || "The password setup email could not be sent.");
              button.disabled = false;
              button.textContent = "↻ Resend password setup link";
            } else {
              alert(resend.data?.message || "Password setup link sent.");
              button.disabled = false;
              button.textContent = "↻ Resend password setup link";
            }
            return;
          }
          if (action === "resend_invitation") {
            if (!window.confirm("Resend a fresh activation link to " + (user.email || "this officer") + "?")) return;
            button.disabled = true;
            button.textContent = "Sending invitation...";
            const resend = await client.functions.invoke("sdp-access-admin", {
              body: { action: "resend_invitation", user_id: user.user_id }
            });
            if (resend.error || resend.data?.error) {
              alert(resend.data?.error || resend.error.message || "The activation email could not be resent.");
              button.disabled = false;
              button.textContent = "↻ Resend activation link";
            } else {
              alert(resend.data?.message || "Activation link resent.");
              await manageAccess();
            }
            return;
          }
          const role = card.querySelector("[data-role]").value;
          const scope_type = scopeSelect.value;
          const lga_name = lgaSelect.value;
          const ward_code = wardSelect.value;
          const full_code = puSelect.value;
          let scope_value = "";
          if (scope_type === "lga") scope_value = lga_name;
          if (scope_type === "ward") scope_value = lga_name && ward_code ? `${lga_name}|${ward_code}` : "";
          if (scope_type === "polling_unit") scope_value = full_code;
          if (action === "approve" && scope_type !== "state" && !scope_value) {
            alert("Select the required geography from the verified directory.");
            return;
          }
          if (action === "suspend" && !window.confirm("Suspend this account? The officer will lose access until reinstated.")) return;
          let notes = "";
          if (action === "deregister") {
            if (!window.confirm("Deregister this officer? Their access will be disabled, but their identity and historical records will be preserved. You can reinstate the same person later or register a replacement.")) return;
            notes = window.prompt("Reason for deregistration (optional):", "") || "";
          }
          if (action === "reinstate" && !window.confirm("Reinstate this same officer using their existing identity and appointment history?")) return;
          button.disabled = true;
          const result = await client.functions.invoke("sdp-access-admin", {
            body: { action, user_id: user.user_id, role, scope_type, scope_value, lga_name, ward_code, full_code, notes }
          });
          if (result.error || result.data?.error) {
            alert(result.data?.error || result.error.message);
            button.disabled = false;
          } else {
            alert(result.data?.message || "Access updated.");
            await manageAccess();
          }
        };
      });
    });
  }

  client.auth.onAuthStateChange(async function (event) {
    // Supabase emits PASSWORD_RECOVERY after a valid recovery link is consumed.
    // This is the authoritative signal even when the URL no longer contains
    // type=recovery (for example, PKCE code exchange).
    if (event === "PASSWORD_RECOVERY") {
      inviteFlow = true;
      showPasswordSetup();
      return;
    }
    if (event === "SIGNED_IN" && inviteFlow) {
      showPasswordSetup();
      return;
    }
    if (event === "SIGNED_OUT") {
      lock();
      form.reset();
      showLogin();
      say("You have signed out.");
    }
  });

  client.auth.getSession().then(async ({ data, error }) => {
    if (error) { lock(); say(error.message, "#ffaaa4"); return; }
    if (data.session) {
      if (inviteFlow) { showPasswordSetup(); return; }
      try { await verifyAccess(); }
      catch (e) { await client.auth.signOut(); say(e.message, "#ffaaa4"); }
    } else lock();
  });
})();

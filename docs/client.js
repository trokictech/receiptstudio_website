async function open_outgoing(org,call,choose) {
    "use strict";
    const picker=document.getElementById("picker");
    if(picker.hidden||document.getElementById("outgoing-mail")||document.getElementById("org-action"))return;
    const copy=document.getElementById("outgoing-template").content.cloneNode(true);
    const dialog=copy.querySelector("dialog"), form=dialog.querySelector("form");
    const {from,password,enabled}=form.elements, fields=form.querySelector("fieldset");
    const status=form.querySelector('[role="status"]'), error=form.querySelector('[role="alert"]');
    const cancel=form.querySelector('[type="button"]'), submit=form.querySelector('[type="submit"]');
    const hint=form.querySelector("#outgoing-hint");
    const active=()=>dialog.isConnected&&dialog.open;
    let pending=false;
    form.querySelector("#outgoing-org").textContent=org.name;
    function clear() {
        password.value="";
        form.reset();
        dialog.remove();
    }
    function close() {
        dialog.close();
        clear();
    }
    dialog.onclose=clear;
    dialog.oncancel=event=>{event.preventDefault();if(!pending)close();};
    cancel.onclick=close;
    form.onsubmit=event=>event.preventDefault();
    picker.append(copy);
    dialog.showModal();

    let settings;
    try {
        settings=await call("mailSettings",org.id);
    } catch(e) {
        if(!active())return;
        status.hidden=true;
        error.textContent=e.message||"Could not load email settings. Close this window and try again.";
        cancel.textContent="Close";
        return;
    }
    if(!active())return;
    const sender=settings.from||"";
    from.value=sender;
    enabled.checked=settings.enabled===true;
    fields.disabled=fields.hidden=submit.disabled=submit.hidden=false;
    status.hidden=true;
    const same_sender=()=>sender.toLowerCase()===from.value.trim().toLowerCase();
    function update() {
        const saved=settings.configured&&same_sender();
        password.required=enabled.checked&&!saved;
        password.placeholder=saved?"Leave blank to keep saved password":
            password.required?"Required for delivery":"Optional while delivery is off";
        hint.textContent=saved?"A password is saved. Enter a new app password only to replace it.":
            settings.configured&&!enabled.checked?"Saving a different sender clears the previous password.":
            "Use an app password created in the sender’s Google Account.";
        submit.textContent=password.value||enabled.checked?"Verify and save":"Save settings";
    }
    from.oninput=()=>{
        /* A password entered for one address must not follow an edit to the sender. */
        password.value="";
        update();
    };
    enabled.onchange=password.oninput=update;
    update();
    form.onsubmit=async event=>{
        event.preventDefault();
        if(pending||!active())return;
        update();
        if(!form.reportValidity())return;
        if(password.value&&!password.value.trim()) {
            password.value="";
            error.textContent="Enter the Google app password or leave the field empty.";
            password.focus();
            return;
        }
        pending=true;
        error.textContent="";
        fields.disabled=submit.disabled=cancel.disabled=true;
        const verify=!!password.value||enabled.checked;
        submit.textContent=verify?"Verifying…":"Saving…";
        status.textContent=verify?"Checking the sender’s Google sign-in…":"Saving email settings…";
        status.hidden=false;
        let saved;
        try {
            const request=call("saveMail",org.id,{
                version:org.version,revision:settings.revision,host:"smtp.gmail.com",port:465,
                from:from.value.trim(),enabled:enabled.checked,password:password.value||undefined
            });
            password.value="";
            saved=await request;
        } catch(e) {
            if(!active())return;
            pending=false;
            fields.disabled=submit.disabled=cancel.disabled=false;
            status.hidden=true;
            error.textContent=e.message||"Could not save email settings. Reopen them to check before trying again.";
            update();
            error.focus();
            return;
        } finally { password.value=""; }
        if(!active())return;
        close();
        await choose("Email settings saved for "+org.name+". Delivery is "+(saved.enabled?"enabled.":"off."));
    };
    from.focus();
}

(function(){
    "use strict";
    const $=id=>document.getElementById(id);
    const config=globalThis.STUDIO_CONFIG;
    const accounts=$("accounts"), picker=$("picker"), choices=picker.querySelector(".choices");
    const sign_out=$("sign-out"), problem=picker.querySelector('[role="alert"]');
    const actions=$("picker-actions"), history_panel=$("org-history"), org_status=$("org-status");
    const copy=id=>$(id).content.cloneNode(true);
    const invalid="Your session has expired. Sign in again and check Delivery before repeating any issue or send.";
    const interrupted="The connection was interrupted. Check Delivery before issuing or sending again.";
    let session=null, refreshing=null, mounted=null, last_activity=0, started=0, opening=false;
    function disconnected(reason) {
        $("opening").querySelector("h1").textContent="Setup pending";
        $("opening").querySelector("p").textContent=reason;
    }
    if(top!==self)return disconnected("Open Receipt Studio directly in a new tab.");
    if(!window.isSecureContext)return disconnected("Open Receipt Studio over HTTPS to sign in.");
    if(config?.origin && location.origin!==config.origin) {
        disconnected("Use the verified Receipt Studio address to sign in.");
        const link=document.createElement("a");
        link.href=link.textContent="https://receiptstudio.trokic.tech/";
        $("opening").querySelector("p").after(link);
        return;
    }
    if(!config || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(config.url) || !config.key)
        return disconnected("This website is waiting for its connection to Supabase. Sign-in will be available after setup.");

    $("opening").replaceWith(copy("login"));
    const entry=accounts.querySelector(".entry"), form=entry.querySelector("form"), submit=form.querySelector("button");
    const login_problem=form.querySelector('[role="alert"]');
    submit.before(copy("activation"));
    form.append(copy("account-actions"));
    const mode=$("auth-mode"),notice=$("activation-result");
    let activating=false;
    function show_form(activate) {
        activating=activate;
        login_problem.textContent=notice.textContent="";
        form.elements.password.value=form.elements.confirm.value="";
        form.elements.password.autocomplete=activate?"new-password":"current-password";
        form.elements.password.minLength=activate?15:0;
        $("password-hint").hidden=$("confirm-label").hidden=form.elements.confirm.disabled=!activate;
        form.querySelector("h1").textContent=submit.textContent=activate?"Activate account":"Sign in";
        form.querySelector("p").textContent=activate?
            "Use the email address your administrator approved. After verification, you still need access to an organization.":
            "Access your organization's donation receipts.";
        mode.previousElementSibling.textContent=activate?"Already registered?":"New here?";
        mode.textContent=activate?"Sign in":"Activate account";
    }
    mode.onclick=()=>{show_form(!activating);form.elements.email.focus();};
    /* Confirmation links can include temporary credentials. Never recover a
       session from the URL or leave those credentials in browser history. */
    if(location.hash || location.search) {
        const fragment=new URLSearchParams(location.hash.slice(1)), query=new URLSearchParams(location.search);
        history.replaceState(null,"",location.pathname);
        if(fragment.has("error")||query.has("error"))
            login_problem.textContent="The confirmation link could not be used. Contact your administrator for help.";
        else if(fragment.has("access_token")||query.has("code"))
            notice.textContent="Sign in with your verified email address. Your administrator manages organization access.";
    }
    const request=(path,body,token,timeout=120000)=>fetch(config.url+path,{
        method:"POST",cache:"no-store",redirect:"error",credentials:"omit",referrerPolicy:"no-referrer",
        headers:{"Content-Type":"application/json",apikey:config.key,...(token?{Authorization:"Bearer "+token}:{})},
        body:JSON.stringify(body),signal:AbortSignal.timeout(timeout)
    });
    function unmount(){
        if(mounted) {
            mounted.remove();
            mounted=null;
        }
        $("studio-style").media="not all";
        $("account-style").media="all";
        accounts.hidden=false;
        document.title="Receipt Studio";
    }
    function logout(message="") {
        const previous=session;
        session=refreshing=null;
        $("outgoing-mail")?.close();
        unmount();
        clear_picker();
        $("who").textContent=problem.textContent="";
        sign_out.hidden=picker.hidden=true;
        entry.hidden=false;
        form.reset();
        show_form(false);
        login_problem.textContent=message;
        form.elements.email.focus();
        if(previous)request("/auth/v1/logout?scope=local",{},previous.access_token,10000).catch(()=>{});
    }
    sign_out.onclick=()=>logout();
    /* Keep sign-in tokens confined to this tab's memory. Clear donor data on
       idle, eight hours of use, or a page restored from the history cache. */
    function stale() {
        return Date.now()-last_activity>=1800000 || Date.now()-started>=28800000;
    }
    function watch(event){
        if(!session)return;
        if(stale())logout(invalid);
        else if(event?.isTrusted)last_activity=Date.now();
    }
    for(const name of ["pointerdown","keydown","wheel"])document.addEventListener(name,watch,{capture:true,passive:true});
    document.addEventListener("visibilitychange",()=>watch());
    setInterval(watch,15000);
    window.addEventListener("pageshow",event=>{if(event.persisted)logout(invalid);});

    function credentials(auth) {
        if(!auth.access_token||!auth.refresh_token||!Number.isFinite(auth.expires_in))throw Error(invalid);
        return {access_token:auth.access_token,refresh_token:auth.refresh_token,expires:Date.now()+auth.expires_in*1000};
    }
    async function refresh(old) {
        try {
            const result=await request("/auth/v1/token?grant_type=refresh_token",{refresh_token:old.refresh_token},null,20000);
            if(!result.ok)throw Error(invalid);
            const replacement=credentials(await result.json());
            if(session!==old)throw Error(invalid);
            session=replacement;
        } catch {
            if(session===old)logout(invalid);
            throw Error(invalid);
        } finally {if(session)refreshing=null;}
    }
    async function call(path,org,body={},file=false) {
        if(!session||stale()) {logout(invalid);throw Error(invalid);}
        if(session.expires<Date.now()+60000)await (refreshing??=refresh(session));
        const current=session;
        let response;
        try {response=await request("/functions/v1/receiptstudio",{...body,path,org},current.access_token);}
        catch {
            if(path==="saveMail")throw Error("The connection was interrupted. Reopen outgoing email to check whether your changes were saved.");
            if(path==="mailSettings")throw Error("Unable to load outgoing email settings. Check your connection and reopen outgoing email.");
            if(path.endsWith("Organization"))throw Error("The connection was interrupted. Check the organization list before trying again.");
            throw Error(interrupted);
        }
        if(session!==current)throw Error(invalid);
        if(!response.ok) {
            const result=await response.json().catch(()=>({}));
            if(response.status===401 && session===current){logout(invalid);throw Error(invalid);}
            throw Error(typeof result.error==="string"?result.error:"Unable to complete this action. Check your account and try again.");
        }
        if(file) {
            const pdf=await response.blob();
            if(session!==current)throw Error(invalid);
            if(await pdf.slice(0,5).text()!=="%PDF-")throw Error("Invalid receipt download. Check Delivery before retrying.");
            return pdf;
        }
        const data=await response.json();
        if(session!==current)throw Error(invalid);
        return data;
    }

    /* Each request commits one receipt. Preserve progress if a later request
       fails or its response is lost. Never retry issuance automatically. */
    async function issue_batch(api,payload,mark){
        const {items,...header}=payload;
        const batch=crypto.randomUUID(), many=items.length>1;
        const zip=many?new JSZip():null;
        const rows=[["Name","Receipt Number","Receipt Filename","Email","Total CAD","Tax Year"]];
        const names=new Set(),numbers=new Set();
        for(const item of items) {
            const key=item.rx_number.toUpperCase(), name=ns_donations.filename(item).toLowerCase();
            if(names.has(name)||numbers.has(key))throw Error("Each selected receipt must have a distinct number and filename.");
            numbers.add(key);names.add(name);
        }
        let completed=0;
        try {
            for(const donor of items){
                const pdf=await api("issue",{...header,batch,items:[donor]},true);
                mark(++completed,donor.rx_number);
                if(!many)return pdf;
                const name=ns_donations.filename(donor);
                zip.file(name,await pdf.arrayBuffer());
                rows.push([donor.qb_name,donor.rx_number,name,donor.email,(donor.total/100).toFixed(2),header.fiscal_start.slice(0,4)]);
            }
            const cell=s=>'"'+String(s).replace(/^\s*[=+@-]/,match=>"'"+match).replaceAll('"','""')+'"';
            zip.file("log_receipts.csv","\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n");
            return await zip.generateAsync({type:"blob",compression:"STORE"});
        } catch(error) {
            throw Error(`${completed} of ${items.length} downloads confirmed. ${error.message} Open Delivery to check saved receipts and download originals before issuing any more.`);
        }
    }
    function clear_picker() {
        const dialog=$("org-action");
        if(dialog){dialog.close();dialog.remove();}
        for(const element of [choices,actions,history_panel,org_status,problem])element.replaceChildren();
    }
    function manage(action,org) {
        if(opening||!session||$("org-action"))return;
        picker.append(copy("org-confirmation"));
        const dialog=$("org-action"), editor=dialog.querySelector("form"), field=editor.elements.company;
        const error=dialog.querySelector('[role="alert"]'), submit=dialog.querySelector('[type="submit"]');
        const cancel=dialog.querySelector('[type="button"]'), name=dialog.querySelector(".org-name");
        const remove=action==="delete", create=action==="create";
        const label=create?"Create organization":remove?"Delete organization":"Restore organization";
        $("org-title").textContent=label;
        submit.textContent=label;
        if(!create){name.textContent=org.name;name.hidden=false;}
        if(remove)submit.className="danger";
        $("org-help").textContent=create?
            "Start with the registered name. Next, add the receipt details, logo and authorized signature.":
            remove?"Everyone will lose access. Issued receipts, settings and delivery history will remain saved. You can restore the organization here.":
            "This organization and its saved receipts will be available again. Review staff access before resuming work.";
        field.closest("label").hidden=field.disabled=!create&&!remove;
        field.previousElementSibling.textContent=create?"Registered organization name":"Type the exact name above to confirm";
        const valid=()=>create?!!field.value.trim():!remove||field.value===org.name;
        field.oninput=()=>{submit.disabled=!valid();error.textContent="";};
        field.oninput();
        let pending=false;
        const close=()=>{dialog.close();dialog.remove();};
        dialog.oncancel=event=>{event.preventDefault();if(!pending)close();};
        cancel.onclick=close;
        editor.onsubmit=async event=>{
            event.preventDefault();
            if(pending||!valid())return;
            pending=true;
            submit.disabled=cancel.disabled=field.disabled=true;
            error.textContent="";
            submit.textContent=create?"Creating…":remove?"Deleting…":"Restoring…";
            try{
                const payload=create?{company:field.value.trim()}:{name:org.name,version:org.version,confirm:true};
                const result=await call(action+"Organization",org?.id,payload);
                if(!dialog.isConnected)return;
                close();
                if(create)await choose("Organization created.",result.id);
                else await choose(org.name+(remove?" was deleted. You can restore it below.":" was restored."));
            }catch(e){
                if(!dialog.isConnected)return;
                pending=false;
                submit.disabled=cancel.disabled=false;
                field.disabled=!create&&!remove;
                submit.textContent=label;
                error.textContent=e.message;
                cancel.textContent="Refresh list";
                cancel.onclick=()=>{close();choose();};
            }
        };
        dialog.showModal();
        (field.disabled?cancel:field).focus();
    }
    function show_admin(deleted) {
        actions.append(copy("create-button"));
        actions.querySelector("button").onclick=()=>manage("create");
        if(!deleted.length)return;
        history_panel.append(copy("org-deleted"));
        history_panel.querySelector(".org-count").textContent=deleted.length;
        const list=history_panel.querySelector("ul");
        for(const org of deleted) {
            const row=copy("restore-row"), button=row.querySelector("button");
            row.querySelector(".name").textContent=org.name;
            button.setAttribute("aria-label","Restore "+org.name);
            button.onclick=()=>manage("restore",org);
            list.append(row);
        }
    }
    async function select(org) {
        if(opening || !session)return;
        opening=true;
        problem.textContent="";
        choices.setAttribute("aria-busy","true");
        try {
            const data=await call("session",org);
            if(data.org!==org || !data.profile)throw Error("Organization access could not be verified.");
            const root=document.createElement("div");
            root.append(copy("application"));
            const api=async(path,body,file)=>{
                if(root!==mounted)throw Error(invalid);
                const result=await call(path,org,body,file);
                if(root!==mounted)throw Error(invalid);
                return result;
            };
            accounts.hidden=true;
            $("account-style").media="not all";
            $("studio-style").media="all";
            mounted=root;
            document.body.append(root);
            mount_studio(data,{root,api,issue:(payload,mark)=>issue_batch(api,payload,mark),choose,logout});
            window.scrollTo(0,0);
        } catch(e) {
            unmount();
            problem.textContent=e.message;
        } finally {opening=false;choices.removeAttribute("aria-busy");}
    }
    async function choose(message="",created){
        unmount();
        clear_picker();
        org_status.textContent=message;
        entry.hidden=true;
        picker.hidden=sign_out.hidden=false;
        picker.querySelector("h1").focus();
        try {
            const user=await call("me");
            $("who").textContent=user.account+(user.admin?" · Administrator":"");
            if(user.admin===true)show_admin(user.deletedOrganizations||[]);
            for(const org of user.organizations){
                const card=copy("organization");
                card.querySelector(".name").textContent=org.name;
                card.querySelector("a").onclick=event=>{event.preventDefault();select(org.id);};
                if(user.admin===true){
                    const mail=copy("mail-button"), outgoing=mail.querySelector("button");
                    outgoing.title="Outgoing email for "+org.name;
                    outgoing.setAttribute("aria-label",outgoing.title);
                    outgoing.onclick=()=>{if(session&&!opening)open_outgoing(org,call,choose);};
                    const remove=copy("delete-button"), button=remove.querySelector("button");
                    button.title="Delete organization";
                    button.setAttribute("aria-label","Delete "+org.name);
                    button.onclick=()=>manage("delete",org);
                    card.querySelector(".org-card").append(mail,remove);
                }
                choices.append(card);
            }
            if(!user.organizations.length){
                if(user.admin)choices.textContent="Create an organization to start preparing receipts.";
                else problem.textContent="Ask your administrator for access to an organization.";
            }
            if(created && user.admin===true)await select(created);
        } catch(e) {if(session)logout(e.message);}
    }
    form.onsubmit=async event=>{
        event.preventDefault();
        if(submit.disabled||session)return;
        login_problem.textContent=notice.textContent="";
        const email=form.elements.email.value.trim(), password=form.elements.password.value;
        if(activating && (password.length<15||password.length>128||!password.trim())){
            login_problem.textContent="Use a password of 15 to 128 characters.";
            return;
        }
        if(activating && password!==form.elements.confirm.value){
            login_problem.textContent="The passwords do not match.";
            form.elements.confirm.focus();
            return;
        }
        mode.disabled=submit.disabled=true;
        try {
            if(activating) {
                const path="/auth/v1/signup?redirect_to="+encodeURIComponent(location.origin+"/");
                const response=await request(path,{email,password},null,20000);
                if(!response.ok){
                    login_problem.textContent=response.status===429?"Please wait before requesting another confirmation.":"Activation could not be completed. Check your approved email address or contact your administrator.";
                    return;
                }
                show_form(false);
                notice.textContent="Check your email for a confirmation link. After confirming, return here and sign in. Your administrator must grant access to an organization.";
                return;
            }
            const response=await request("/auth/v1/token?grant_type=password",{email,password},null,20000);
            if(!response.ok){
                login_problem.textContent=response.status===429?"Too many sign-in attempts. Please wait and try again.":"Could not sign in. Check your email and password.";
                return;
            }
            session=credentials(await response.json());
            started=last_activity=Date.now();
            await choose();
        } catch {login_problem.textContent="Could not connect to the sign-in service. Please try again.";}
        finally {form.elements.password.value=form.elements.confirm.value="";mode.disabled=submit.disabled=false;}
    };
})();

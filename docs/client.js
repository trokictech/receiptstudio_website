async function open_outgoing(org,call,choose) {
    "use strict";
    const picker=document.getElementById("picker");
    if(picker.hidden||picker.querySelector("dialog[open]"))return;
    const providers={
        gmail:{name:"Google",host:"smtp.gmail.com",help:"https://support.google.com/accounts/answer/185833",
            guide:"Turn on 2-Step Verification and create an app password in your Google Account."},
        yahoo:{name:"Yahoo",host:"smtp.mail.yahoo.com",help:"https://help.yahoo.com/kb/SLN15241.html",
            guide:"Create an app password in Yahoo Account Security under External connections."},
        microsoft:{name:"Microsoft",help:"https://learn.microsoft.com/en-us/graph/permissions-reference#mailsend"},
        aol:{name:"AOL",host:"smtp.aol.com",help:"https://help.aol.com/articles/create-and-manage-app-password",
            guide:"Create an app password in the sender's AOL account security settings."},
        fastmail:{name:"Fastmail",host:"smtp.fastmail.com",help:"https://www.fastmail.com/help/articles/360058752854/",
            guide:"In Fastmail, create an app password with Mail access for the sender's account."}
    };
    const copy=document.getElementById("outgoing-template").content.cloneNode(true);
    const dialog=copy.querySelector("dialog"), form=dialog.querySelector("form");
    const {from,password,enabled,provider,connect}=form.elements, fields=form.querySelector("fieldset");
    const status=form.querySelector('[role="status"]'), error=form.querySelector('[role="alert"]');
    const cancel=form.querySelector('[type="button"]'), submit=form.querySelector('[type="submit"]');
    const credential=form.querySelector("#outgoing-credential"), server=form.querySelector("#outgoing-server");
    const hint=form.querySelector("#outgoing-hint span"), help=form.querySelector("#outgoing-hint a");
    const change=form.querySelector("#outgoing-change"), reconnect=connect.closest("label");
    const active=()=>dialog.isConnected&&dialog.open;
    let pending=false, stop_sign_in=null;
    form.querySelector("#outgoing-org").textContent=org.name;
    function clear() {
        window.removeEventListener("pagehide",close);
        stop_sign_in?.();
        password.value="";
        form.reset();
        dialog.remove();
    }
    function close() {
        dialog.close();
        clear();
    }
    dialog.onclose=clear;
    dialog.oncancel=event=>{event.preventDefault();if(!pending||stop_sign_in)close();};
    cancel.onclick=close;
    form.onsubmit=event=>event.preventDefault();
    window.addEventListener("pagehide",close);
    picker.append(copy);
    dialog.showModal();

    let settings;
    try {
        settings=await call("mailSettings",org.id);
        if(!active())return;
        provider.value=settings.provider||"gmail";
        if(!provider.value)throw Error("This email provider is unavailable. Refresh Receipt Studio and try again.");
    } catch(e) {
        if(!active())return;
        status.hidden=true;
        error.textContent=e.message||"Could not load email settings. Close this window and try again.";
        cancel.textContent="Close";
        return;
    }
    const sender=settings.from||"", original=provider.value;
    from.value=sender;
    enabled.checked=settings.enabled===true;
    fields.disabled=fields.hidden=submit.disabled=submit.hidden=false;
    status.hidden=true;
    const microsoft=()=>provider.value==="microsoft";
    const configured=()=>settings.configured&&provider.value===original&&sender.toLowerCase()===from.value.trim().toLowerCase();
    const connecting=()=>microsoft()&&settings.microsoftReady&&(connect.checked||enabled.checked&&!configured());
    function update() {
        const saved=configured(), service=providers[provider.value];
        change.hidden=!settings.configured||saved;
        credential.hidden=password.disabled=microsoft();
        password.required=!microsoft()&&enabled.checked&&!saved;
        enabled.disabled=microsoft()&&!settings.microsoftReady;
        if(enabled.disabled)enabled.checked=false;
        reconnect.hidden=connect.disabled=!microsoft()||!settings.microsoftReady||(!saved&&enabled.checked);
        if(connect.disabled)connect.checked=false;
        if(microsoft()) {
            password.value="";
            server.textContent="Use the primary address of the Microsoft mailbox.";
            hint.textContent=!settings.microsoftReady?
                "The Receipt Studio owner must register the Microsoft app. You can save this address with delivery off.":
                saved?"This Microsoft account is connected.":
                "Sign in to Microsoft in a separate window and allow Receipt Studio to send mail.";
            help.href=settings.microsoftReady?service.help:"https://learn.microsoft.com/en-us/entra/identity-platform/quickstart-register-app";
            help.textContent=settings.microsoftReady?"Microsoft permissions":"App registration guide";
            connect.nextElementSibling.textContent=saved?"Reconnect this account when saving":"Connect now with delivery off";
        } else {
            server.textContent="Uses "+service.host+" on port 465 with TLS.";
            credential.firstElementChild.textContent=service.name+" app password";
            password.placeholder=saved?"Leave blank to keep saved password":
                password.required?"Required for delivery":"Optional while delivery is off";
            hint.textContent=saved?"Enter a new app password only to replace the saved one.":service.guide;
            help.href=service.help;
            help.textContent=service.name+" instructions";
        }
        submit.textContent=connecting()?"Connect and save":password.value||enabled.checked?"Verify and save":"Save settings";
    }
    from.oninput=provider.onchange=()=>{
        /* A password or a request to reconnect belongs to one sender and provider. */
        password.value=error.textContent="";
        connect.checked=false;
        update();
    };
    enabled.onchange=connect.onchange=password.oninput=update;
    update();

    function microsoft_sign_in(account) {
        /* Open during the submit gesture. The server holds the verifier and
           exchanges the one-time code. Only the callback can complete this dialog. */
        const popup=window.open("about:blank","_blank","popup,width=520,height=720");
        if(!popup)throw Error("Allow pop-ups for Receipt Studio, then try connecting again.");
        return new Promise((resolve,reject)=>{
            let state=null, finished=false;
            const expires=Date.now()+5*60*1000;
            const timer=setInterval(()=>{
                if(popup.closed)finish(Error("Microsoft sign-in was closed. Your changes have not been saved."));
                else if(Date.now()>=expires)finish(Error("Microsoft sign-in timed out. Try connecting again."));
            },500);
            function finish(reason,result) {
                if(finished)return;
                finished=true;
                clearInterval(timer);
                window.removeEventListener("message",receive);
                stop_sign_in=null;
                popup.close();
                if(reason)reject(reason);
                else resolve(result);
            }
            function receive(event) {
                if(!active()||!state||event.source!==popup||event.origin!==location.origin)return;
                const data=event.data;
                if(data?.kind!=="microsoft-mail"||data.state!==state)return;
                if(data.error||typeof data.code!=="string"||!data.code.trim())
                    return finish(Error("Microsoft sign-in was cancelled or denied. Your changes have not been saved."));
                finish(null,{state,code:data.code});
            }
            stop_sign_in=()=>finish(Error("Microsoft sign-in cancelled."));
            window.addEventListener("message",receive);
            call("microsoftStart",org.id,account).then(start=>{
                if(finished||!active())return;
                const url=new URL(start.url);
                if(url.protocol!=="https:"||url.origin!=="https://login.microsoftonline.com"||url.username||url.password||
                   typeof start.state!=="string"||!start.state.startsWith("rsms-")||url.searchParams.get("state")!==start.state)
                    throw Error("Receipt Studio could not verify the Microsoft sign-in link. Please try again.");
                state=start.state;
                popup.location.replace(url.href);
            }).catch(finish);
        });
    }
    form.onsubmit=async event=>{
        event.preventDefault();
        if(pending||!active())return;
        update();
        if(!form.reportValidity())return;
        if(password.value&&!password.value.trim()) {
            password.value="";
            update();
            error.textContent="Enter an app password or leave the field empty.";
            password.focus();
            return;
        }
        pending=true;
        error.textContent="";
        fields.disabled=submit.disabled=true;
        const sign_in=connecting(), verify=!!password.value||enabled.checked;
        cancel.disabled=!sign_in;
        submit.textContent=sign_in?"Connecting...":verify?"Verifying...":"Saving...";
        status.textContent=sign_in?"Finish signing in to Microsoft in the new window.":
            verify?"Checking the sender's sign-in.":"Saving email settings.";
        status.hidden=false;
        let saved;
        try {
            const account={version:org.version,revision:settings.revision,from:from.value.trim()};
            const payload={...account,provider:provider.value,enabled:enabled.checked};
            if(sign_in) {
                Object.assign(payload,await microsoft_sign_in(account));
                if(!active())return;
                cancel.disabled=true;
                submit.textContent="Saving...";
                status.textContent="Verifying the Microsoft account and saving settings.";
            } else if(!microsoft()) {
                Object.assign(payload,{host:providers[provider.value].host,port:465,password:password.value||undefined});
                password.value="";
            }
            saved=await call("saveMail",org.id,payload);
        } catch(e) {
            if(!active())return;
            pending=false;
            fields.disabled=submit.disabled=cancel.disabled=false;
            status.hidden=true;
            error.textContent=e.message||"Could not save email settings. Reopen them to check before trying again.";
            update();
            error.focus();
            return;
        } finally {password.value="";}
        if(!active())return;
        close();
        await choose("Email settings saved for "+org.name+". Delivery is "+(saved.enabled?"enabled.":"off."));
    };
    provider.focus();
}

async function open_team(org,user,call) {
    "use strict";
    const owner=user.admin===true;
    const picker=document.getElementById("picker");
    if(!(owner||org.admin===true)||picker.hidden||picker.querySelector("dialog[open]"))return;
    const copy=document.getElementById("team-template").content.cloneNode(true);
    const dialog=copy.querySelector("dialog");
    const get=selector=>dialog.querySelector(selector);
    const form=get("form"), email=form.elements.email, role=form.elements.role;
    const directory=get("#team-directory"), list=get("ul"), review=get("#team-review");
    const error=get("#team-error"), status=get("#team-status");
    const refresh=get(".team-refresh"), close=get(".team-close"), back=get(".team-back"), confirm=get(".team-confirm");
    const normalize=value=>value.trim().toLowerCase();
    const own=normalize(user.account);
    const active=()=>dialog.isConnected&&dialog.open&&!picker.hidden;
    const label=value=>value==="admin"?"Admin":"Staff";
    const manageable=member=>member.email!==own&&(owner||member.role==="staff");
    let people=new Map(), loading=false, saving=false, change=null;

    function clear() {
        change=null;
        people.clear();
        form.reset();
        dialog.remove();
    }
    function dismiss() {
        if(saving)return;
        dialog.close();
        clear();
    }
    function report(text="",warning=false) {
        status.classList.toggle("warning",warning);
        status.textContent=text;
        get(".team-body").scrollTop=0;
    }
    function problem(text) {
        error.textContent=text;
        get(".team-body").scrollTop=0;
    }
    function action(container,text,member,kind) {
        const button=document.createElement("button");
        button.type="button";
        button.textContent=text;
        button.setAttribute("aria-label",text+" for "+member.email);
        if(kind==="revoke")button.className="team-remove";
        button.onclick=()=>propose(member.email,kind);
        container.append(button);
    }
    function render(member) {
        const row=document.createElement("li"), info=document.createElement("div"), meta=document.createElement("div");
        info.className="team-info";
        info.textContent=member.email;
        meta.className="team-meta";
        meta.textContent=owner&&manageable(member)?(member.pending?"":"Active"):
            label(member.role)+(own===member.email?" · You":"");
        if(member.pending){
            const badge=document.createElement("span");
            badge.className="team-pending";
            badge.textContent="Pending";
            meta.append(badge);
        }
        info.append(meta);
        row.append(info);
        if(manageable(member)){
            const controls=document.createElement("div");
            controls.className="team-controls";
            if(owner) {
                const select=role.cloneNode(true);
                select.removeAttribute("name");
                select.value=member.role;
                select.setAttribute("aria-label","Role for "+member.email);
                select.onchange=()=>{
                    const next=select.value;
                    select.value=member.role;
                    propose(member.email,next);
                };
                controls.append(select);
            }
            if(member.pending)action(controls,"Resend",member,"resend");
            action(controls,member.pending?"Cancel invite":"Revoke",member,"revoke");
            row.append(controls);
        }
        list.append(row);
    }
    async function load(message="",warning=false,failure="") {
        if(loading||saving||!active())return;
        loading=true;
        change=null;
        people.clear();
        list.replaceChildren();
        form.hidden=review.hidden=get("#team-empty").hidden=true;
        directory.hidden=false;
        refresh.disabled=true;
        get(".org-count").textContent="";
        report(message||"Loading people.",warning);
        problem(failure);
        try {
            const result=await call("people",org.id);
            if(!active())return;
            if(!Array.isArray(result.people))throw Error("Unable to retrieve the team.");
            for(const person of result.people) {
                if(!["admin","staff"].includes(person.role)||typeof person.email!=="string"||typeof person.pending!=="boolean")
                    throw Error("Access details could not be verified. Refresh the list.");
                const id=normalize(person.email);
                if(!id||people.has(id))throw Error("The access list has changed. Refresh it before making changes.");
                people.set(id,{email:id,role:person.role,pending:person.pending});
            }
            for(const person of people.values())render(person);
            get(".org-count").textContent=people.size;
            get("#team-empty").hidden=people.size>0;
            form.hidden=false;
            report(message,warning);
        } catch(e){
            if(!active())return;
            people.clear();
            list.replaceChildren();
            report(message,warning);
            problem([failure,e.message||"Could not load people. Refresh to try again."].filter(Boolean).join(" "));
        } finally {
            loading=false;
            refresh.disabled=false;
        }
    }
    function propose(address,next) {
        if(!active()||loading||saving||change||form.hidden)return;
        const member=people.get(address);
        const revoke=next==="revoke", resend=next==="resend";
        const title=resend?"Resend invitation":revoke?(member?.pending?"Cancel invitation":"Revoke access"):member?"Change role":"Add person";
        if(address===own)return problem("You cannot change your own access.");
        if((member&&!manageable(member))||(!owner&&next==="admin"))return problem("Only the owner can manage organization administrators.");
        if((resend&&!member?.pending)||(revoke&&!member)||member?.role===next)return;
        if(!["admin","staff","resend","revoke"].includes(next))return;
        change={address,next,previous:member?.role||"none"};
        report();
        problem("");
        directory.hidden=true;
        review.hidden=false;
        review.querySelector("h3").textContent=title;
        review.querySelector("strong").textContent=address;
        const privileges=next==="admin"?
            "Admins can issue and email receipts, edit the receipt template, configure outgoing email and manage staff for this organization.":
            "Staff can view donor records, issue receipts and email donors for this organization.";
        let intent,note,button;
        if(revoke){
            intent=member.pending?"Cancel this pending invitation to "+org.name+"?":"Remove this person's "+label(member.role)+" access to "+org.name+"?";
            note="This affects only this organization. Issued receipts and delivery history will remain available.";
            button=title;
        } else if(resend){
            intent="Send another "+label(member.role)+" invitation for "+org.name+" to this email address?";
            note="Receipt Studio will send an activation email.";
            button="Resend invitation";
        } else if(member){
            intent="Change this person's role at "+org.name+" from "+label(member.role)+" to "+label(next)+"?";
            note=privileges+(member.pending?" The invitation stays pending. Use Resend to email another invitation.":"");
            button="Change role";
        } else {
            intent="Give this person "+label(next)+" access to "+org.name+"?";
            note=privileges+" New users will receive an invitation by email. Existing accounts receive access immediately.";
            button="Add and invite";
        }
        get(".team-intent").textContent=intent;
        get(".team-note").textContent=note;
        confirm.textContent=button;
        confirm.className="team-confirm "+(revoke?"danger":"primary");
        back.focus();
    }

    async function apply() {
        if(!active()||!change||loading||saving)return;
        const {address,next,previous}=change;
        const member=people.get(address);
        if((member?.role||"none")!==previous||address===own||(member&&!manageable(member))||(!owner&&next==="admin"))return;
        if(next==="resend"&&!member?.pending)return;
        saving=true;
        close.disabled=back.disabled=confirm.disabled=true;
        confirm.textContent=next==="resend"?"Sending…":"Saving…";
        let message="",failure="",warning=false;
        try {
            const result=next==="resend"?
                await call("resend",org.id,{email:address,confirm:true}):
                await call("grant",org.id,{email:address,role:next,previous,confirm:true});
            if(!active())return;
            warning=result.sent===false&&(next==="resend"||(previous==="none"&&result.pending===true));
            message=result.notice||(warning?"Invitation delivery could not be confirmed. Check the pending invitation before resending.":"Team access updated.");
            form.reset();
        } catch(e) {
            if(!active())return;
            failure=e.message||"The request was interrupted. Check the list before trying again.";
        } finally {
            saving=false;
            close.disabled=back.disabled=confirm.disabled=false;
        }
        if(!active())return;
        await load(message,warning,failure);
        if(active())close.focus({preventScroll:true});
    }
    get("#team-organization").textContent=org.name;
    if(owner)role.add(new Option("Admin","admin"));
    else {
        get(".team-role").hidden=role.disabled=true;
        form.querySelector("p").textContent="Invite staff by email. Only the owner can manage organization admins.";
    }
    form.onsubmit=event=>{
        event.preventDefault();
        if(loading||saving||change||!form.reportValidity())return;
        const address=normalize(email.value);
        if(address===own)return problem("You cannot change your own access.");
        if(people.has(address))return problem("This address is already listed. Use the existing entry to manage access.");
        propose(address,owner?role.value:"staff");
    };
    back.onclick=()=>{
        if(saving)return;
        change=null;
        review.hidden=true;
        directory.hidden=false;
        email.focus({preventScroll:true});
    };
    confirm.onclick=apply;
    refresh.onclick=()=>load();
    close.onclick=dismiss;
    dialog.oncancel=event=>{event.preventDefault();dismiss();};
    dialog.onclose=clear;
    picker.append(copy);
    dialog.showModal();
    await load();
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
    const mode=$("auth-mode"),notice=$("activation-result"),forgot=$("forgot-password");
    let activating=false,recovering=false,inviteToken="",linkVersion=0;
    function show_form(activate,recover=false) {
        activating=activate;
        recovering=recover;
        login_problem.textContent=notice.textContent="";
        form.elements.password.value=form.elements.confirm.value="";
        form.elements.password.disabled=form.elements.password.closest("label").hidden=recover;
        forgot.hidden=activate||recover;
        form.elements.password.autocomplete=activate?"new-password":"current-password";
        form.elements.password.minLength=activate?15:0;
        $("password-hint").hidden=$("confirm-label").hidden=form.elements.confirm.disabled=!activate;
        form.querySelector("h1").textContent=recover?"Reset your password":activate?"Activate account":"Sign in";
        submit.textContent=recover?"Email reset link":activate?"Activate account":"Sign in";
        form.querySelector("p").textContent=recover?
            "Enter your account email. If you started setting up an invitation, use the same address to finish creating your password.":activate?
            "Use the email address your administrator approved. After verification, you still need access to an organization.":
            "Access your organization's donation receipts.";
        mode.previousElementSibling.textContent=recover?"Remember your password?":activate?"Already registered?":"New here?";
        mode.textContent=activate||recover?"Sign in":"Activate account";
    }
    function clear_invite(){
        ++linkVersion;
        const token=inviteToken;
        inviteToken="";
        form.elements.email.readOnly=false;
        if(token)request("/auth/v1/logout?scope=local",{},token,10000).catch(()=>{});
    }
    mode.onclick=()=>{clear_invite();show_form(!activating&&!recovering);form.elements.email.focus();};
    forgot.onclick=()=>{clear_invite();show_form(false,true);form.elements.email.focus();};
    const authUser=(token,password)=>fetch(config.url+"/auth/v1/user",{
        method:password?"PUT":"GET",redirect:"error",cache:"no-store",credentials:"omit",referrerPolicy:"no-referrer",
        headers:{"Content-Type":"application/json",apikey:config.key,Authorization:"Bearer "+token},
        body:password?JSON.stringify({password}):undefined,signal:AbortSignal.timeout(20000)
    });
    const unavailable="This link is invalid or expired. Request a new password link below, or ask your administrator to resend your invitation.";
    async function invited(token,recovery) {
        const version=++linkVersion;
        forgot.disabled=mode.disabled=submit.disabled=true;
        notice.textContent=recovery?"Checking your password link…":"Checking your invitation…";
        try {
            const response=await authUser(token);
            const user=response.ok?await response.json():null;
            if(version!==linkVersion)return;
            if(!user?.email_confirmed_at||!user.email||user.is_anonymous||(!recovery&&!user.invited_at))throw Error();
            show_form(true);
            inviteToken=token;
            form.elements.email.value=user.email;
            form.elements.email.readOnly=true;
            form.querySelector("h1").textContent=recovery?"Choose a new password":"Set your password";
            form.querySelector("p").textContent=recovery?
                "Save a new password for this email address, then sign in.":
                "Welcome to Receipt Studio. Choose a password for the invited email address, then sign in.";
            submit.textContent="Save password";
            form.elements.password.focus();
        } catch {
            if(version!==linkVersion)return;
            notice.textContent="";
            login_problem.textContent=unavailable;
        } finally {forgot.disabled=mode.disabled=submit.disabled=false;}
    }
    /* Use confirmation tokens only to set a password. A fresh sign-in is
       always required before accessing an organization. */
    if(location.hash || location.search) {
        const fragment=new URLSearchParams(location.hash.slice(1)), query=new URLSearchParams(location.search);
        history.replaceState(null,"",location.pathname);
        const callback=fragment.has("state")?fragment:query, state=callback.get("state");
        if(state?.startsWith("rsms-")) {
            if(window.opener) {
                window.opener.postMessage({kind:"microsoft-mail",state,code:callback.get("code"),error:callback.get("error")},location.origin);
                window.close();
            }
            notice.textContent="Return to the original Receipt Studio tab to finish connecting Microsoft.";
            return;
        }
        if(fragment.has("error")||query.has("error"))
            login_problem.textContent=unavailable;
        else if(["invite","recovery"].includes(fragment.get("type"))) {
            if(fragment.get("access_token"))invited(fragment.get("access_token"),fragment.get("type")==="recovery");
            else login_problem.textContent=unavailable;
        }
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
        clear_invite();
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
            if(path==="microsoftStart")throw Error("Could not start Microsoft sign-in. Check your connection and try again.");
            if(path==="people")throw Error("Could not load the team. Check your connection and refresh the list.");
            if(path==="grant"||path==="resend")throw Error("The connection was interrupted. Check the current access list and invitation status before trying again.");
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
        const team=$("team");
        if(team){team.close();team.remove();}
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
                if(user.admin===true||org.admin===true){
                    const people=copy("team-button"), team=people.querySelector("button");
                    team.title="People in "+org.name;
                    team.setAttribute("aria-label",team.title);
                    team.onclick=()=>{if(session&&!opening&&team.isConnected)open_team(org,user,call);};
                    const mail=copy("mail-button"), outgoing=mail.querySelector("button");
                    outgoing.title="Outgoing email for "+org.name;
                    outgoing.setAttribute("aria-label",outgoing.title);
                    outgoing.onclick=()=>{if(session&&!opening&&outgoing.isConnected)open_outgoing(org,call,choose);};
                    card.querySelector(".org-card").append(people,mail);
                }
                if(user.admin===true){
                    const remove=copy("delete-button"), button=remove.querySelector("button");
                    button.title="Delete organization";
                    button.setAttribute("aria-label","Delete "+org.name);
                    button.onclick=()=>manage("delete",org);
                    card.querySelector(".org-card").append(remove);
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
        forgot.disabled=mode.disabled=submit.disabled=true;
        try {
            if(recovering) {
                const path="/auth/v1/recover?redirect_to="+encodeURIComponent(location.origin+"/");
                const response=await request(path,{email},null,20000);
                if(response.status>=500)throw Error();
                show_form(false);
                notice.textContent="If this address is eligible, check your email for a password link. If it doesn’t arrive, check your spam folder or ask an administrator to resend your invitation.";
                return;
            }
            if(activating&&inviteToken) {
                const version=linkVersion;
                const response=await authUser(inviteToken,password);
                if(version!==linkVersion)return;
                if(!response.ok) {
                    if([401,403].includes(response.status)){
                        clear_invite();
                        show_form(false);
                        login_problem.textContent=unavailable;
                    }else login_problem.textContent="Could not save that password. Try a different password or request a new link.";
                    return;
                }
                clear_invite();
                show_form(false);
                notice.textContent="Password saved. Sign in to access your organization.";
                form.elements.password.focus();
                return;
            }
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
        finally {form.elements.password.value=form.elements.confirm.value="";forgot.disabled=mode.disabled=submit.disabled=false;}
    };
})();

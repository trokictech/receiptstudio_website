const mail_providers={"google":{"name":"Google"},"microsoft":{"name":"Microsoft"},"gmail":{"name":"Gmail","host":"smtp.gmail.com"},"yahoo":{"name":"Yahoo Mail","host":"smtp.mail.yahoo.com"},"aol":{"name":"AOL","host":"smtp.aol.com"},"fastmail":{"name":"Fastmail","host":"smtp.fastmail.com"},"gmx":{"name":"GMX International","host":"mail.gmx.com"},"mailcom":{"name":"mail.com Premium","host":"smtp.mail.com"},"hostinger":{"name":"Hostinger Email","host":"smtp.hostinger.com"},"ionos":{"name":"IONOS Mail","host":"smtp.ionos.com"},"namecheap":{"name":"Namecheap Private Email","host":"mail.privateemail.com"},"zoho":{"name":"Zoho Mail","host":"smtp.zoho.com"},"zohopro":{"name":"Zoho Mail","host":"smtppro.zoho.com"},"zohoca":{"name":"Zoho Mail","host":"smtp.zohocloud.ca"},"zohoproca":{"name":"Zoho Mail","host":"smtppro.zohocloud.ca"},"zohoeu":{"name":"Zoho Mail","host":"smtp.zoho.eu"},"zohoproeu":{"name":"Zoho Mail","host":"smtppro.zoho.eu"},"resend":{"name":"Resend","host":"smtp.resend.com","user":"resend"},"sendgrid":{"name":"SendGrid","host":"smtp.sendgrid.net","user":"apikey"}};
function authorize_mailbox(key,start,signal) {
    "use strict";
    const providers={
        google:{name:"Google",origin:"https://accounts.google.com",prefix:"rsgo-"},
        microsoft:{name:"Microsoft",origin:"https://login.microsoftonline.com",prefix:"rsms-"}
    };
    if(!Object.hasOwn(providers,key))throw Error("Unsupported email provider.");
    const {name,origin,prefix}=providers[key];
    signal.throwIfAborted();
    /* Open during the submit gesture. The server holds the verifier and
       exchanges the one-time code. Only the callback can complete this dialog. */
    const popup=window.open("about:blank","_blank","popup,width=520,height=720");
    if(!popup)throw Error("Allow pop-ups for Receipt Studio, then try connecting again.");
    return new Promise((resolve,reject)=>{
        let state=null, finished=false;
        const expires=Date.now()+5*60*1000;
        const timer=setInterval(()=>{
            if(popup.closed)finish(Error(name+" sign-in was closed. Your changes have not been saved."));
            else if(Date.now()>=expires)finish(Error(name+" sign-in timed out. Try connecting again."));
        },500);
        function finish(reason,result) {
            if(finished)return;
            finished=true;
            clearInterval(timer);
            window.removeEventListener("message",receive);
            signal.removeEventListener("abort",cancel);
            popup.close();
            if(reason)reject(reason);
            else resolve(result);
        }
        function receive(event) {
            if(finished||!state||event.source!==popup||event.origin!==location.origin)return;
            const data=event.data;
            if(data?.kind!==key+"-mail"||data.state!==state)return;
            if(data.error||typeof data.code!=="string"||!data.code.trim())
                return finish(Error(name+" sign-in was cancelled or denied. Your changes have not been saved."));
            finish(null,{state,code:data.code});
        }
        const cancel=()=>finish(Error(name+" sign-in cancelled."));
        signal.addEventListener("abort",cancel,{once:true});
        window.addEventListener("message",receive);
        Promise.resolve().then(start).then(result=>{
            if(finished)return;
            const url=new URL(result.url);
            if(url.protocol!=="https:"||url.origin!==origin||url.username||url.password||
               typeof result.state!=="string"||!result.state.startsWith(prefix)||url.searchParams.get("state")!==result.state)
                throw Error("Receipt Studio could not verify the "+name+" sign-in link. Please try again.");
            state=result.state;
            popup.location.replace(url.href);
        }).catch(finish);
    });
}

/* Suggest only known mailbox domains. An organization's own domain does
   not identify its mail host. A deliberate selection always takes priority. */
function suggested_provider(address) {
    const parts=address.trim().toLowerCase().split("@");
    if(parts.length!==2||!parts[0])return "";
    const domains={
        google:["gmail.com","googlemail.com"],
        microsoft:["outlook.com","outlook.ca","hotmail.com","hotmail.ca","live.com","live.ca","msn.com"],
        yahoo:["yahoo.com","yahoo.ca","yahoo.co.uk","ymail.com","rocketmail.com"],
        aol:["aol.com","aim.com"],fastmail:["fastmail.com","fastmail.fm"],
        gmx:["gmx.com","gmx.us"],mailcom:["mail.com"],zoho:["zoho.com","zohomail.com","zoho.eu"],
        icloud:["icloud.com","mac.com","me.com"],proton:["proton.me","protonmail.com","pm.me","protonmail.ch"]
    };
    return Object.keys(domains).find(key=>domains[key].includes(parts[1]))||"";
}
const mail_instructions={
    gmail:{help:"https://support.google.com/accounts/answer/185833",
        guide:"Create a 16-character app password with Google 2-Step Verification. You can also choose Google sign-in above."},
    yahoo:{help:"https://help.yahoo.com/kb/SLN15241.html",
        guide:"Create an app password in Yahoo Account Security under External connections."},
    aol:{help:"https://help.aol.com/articles/create-and-manage-app-password",
        guide:"Create an app password in AOL Account Security."},
    fastmail:{help:"https://www.fastmail.com/help/articles/360058752854/",
        guide:"Create a Fastmail app password with Mail access. Use your primary account address."},
    gmx:{help:"https://support.gmx.com/security/2fa/application-specific-passwords.html",
        guide:"Enable external mail access and create an application-specific password in GMX Security Options."},
    mailcom:{help:"https://support.mail.com/security/2fa/application-specific-passwords.html",
        guide:"Use a Premium mailbox with external mail access enabled. Create an application-specific password in Security Options."},
    hostinger:{help:"https://www.hostinger.com/support/how-to-create-an-app-password-for-hostinger-email/",
        guide:"Open Mailboxes in hPanel and create a third-party app password if your plan supports it."},
    ionos:{help:"https://www.ionos.com/help/email/using-webmail/email-activate-and-configure-two-step-verification/",
        guide:"For Mail Basic or Business on smtp.ionos.com, enable two-step verification in Webmail and create an app password."},
    namecheap:{help:"https://www.namecheap.com/support/knowledgebase/article.aspx/10816/2178/how-to-use-app-passwords-for-private-email/",
        guide:"Enable SMTP in Private Email and create an app password in your security settings."},
    zoho:{help:"https://www.zoho.com/mail/help/zoho-smtp.html",
        guide:"Use the full mailbox address and generate an app password under Security in Zoho Accounts."},
    resend:{help:"https://resend.com/docs/send-with-smtp",
        guide:"Verify your domain in Resend. Create a sending-only key for that domain, then send yourself a test PDF after saving."},
    sendgrid:{help:"https://www.twilio.com/docs/sendgrid/for-developers/sending-email/integrating-with-the-smtp-api",
        guide:"Verify the sender or domain in SendGrid. Use a key with Mail Send permission, then send yourself a test PDF after saving."}
};

async function open_outgoing(org,user,call,choose) {
    "use strict";
    const picker=document.getElementById("picker");
    if(!(user.admin===true||org.admin===true)||picker.hidden||picker.querySelector("dialog[open]"))return;
    const providers=mail_providers;
    const copy=document.getElementById("outgoing-template").content.cloneNode(true);
    const dialog=copy.querySelector("dialog"), form=dialog.querySelector("form");
    const {from,password,enabled,provider,zoho}=form.elements, fields=form.querySelector("fieldset");
    const status=form.querySelector('[role="status"]'), error=form.querySelector('[role="alert"]');
    const cancel=form.querySelector("#outgoing-cancel"), submit=form.querySelector('[type="submit"]');
    const credential=form.querySelector("#outgoing-credential"), server=form.querySelector("#outgoing-server");
    const hint=form.querySelector("#outgoing-hint span"), help=form.querySelector("#outgoing-hint a");
    const change=form.querySelector("#outgoing-change"), manual=form.querySelector(".outgoing-manual");
    const services=form.querySelectorAll("[data-service]"), guide=form.querySelector("#outgoing-guide");
    const current=form.querySelector("#outgoing-current"), actions=form.querySelector("#outgoing-actions");
    const confirm=form.querySelector("#outgoing-confirm"), disconnect=form.querySelector("#outgoing-disconnect");
    const keep=form.querySelector("#outgoing-keep"), remove=form.querySelector("#outgoing-remove");
    const test_row=form.querySelector("#outgoing-test-row"), test=form.querySelector("#outgoing-test");
    const review=form.querySelector("#outgoing-test-review"), test_actions=form.querySelector("#outgoing-test-actions");
    const back=form.querySelector("#outgoing-test-back"), send=form.querySelector("#outgoing-test-send");
    const active=()=>dialog.isConnected&&dialog.open&&!picker.hidden;
    let pending=false, authorization=null;
    form.querySelector("#outgoing-org").textContent=org.name;
    function clear() {
        window.removeEventListener("pagehide",close);
        authorization?.abort();
        password.value="";
        form.reset();
        dialog.remove();
    }
    function close() {
        dialog.close();
        clear();
    }
    dialog.onclose=clear;
    dialog.oncancel=event=>{event.preventDefault();if(!pending||authorization)close();};
    cancel.onclick=close;
    form.onsubmit=event=>event.preventDefault();
    window.addEventListener("pagehide",close);
    picker.append(copy);
    dialog.showModal();

    let settings;
    try {
        settings=await call("mailSettings",org.id);
        if(!active())return;
        if(!Object.hasOwn(providers,settings.provider||"gmail"))
            throw Error("This email provider is unavailable. Refresh Receipt Studio and try again.");
    } catch(e) {
        if(!active())return;
        status.hidden=true;
        error.textContent=e.message||"Could not load email settings. Close this window and try again.";
        cancel.textContent="Close";
        return;
    }
    const sender=settings.from||"", original=settings.provider||"gmail", existing=providers[original];
    const configured=settings.configured===true;
    const matches=key=>configured&&key===original&&sender.toLowerCase()===from.value.trim().toLowerCase();
    const ready=key=>settings[key+"Ready"]===true;
    const account={version:org.version,revision:settings.revision};
    const selected=()=>provider.value==="zoho"?zoho.value:provider.value;
    const can_test=()=>!test_row.hidden&&matches(selected())&&!password.value&&enabled.checked===settings.enabled;
    for(const [key,service] of Object.entries(providers)) {
        if(key.startsWith("zoho"))zoho.add(new Option(service.host,key));
    }
    from.value=sender;
    let automatic=!configured&&!settings.revision;
    provider.value=automatic?suggested_provider(sender):original.startsWith("zoho")?"zoho":original;
    if(original.startsWith("zoho"))zoho.value=original;
    enabled.checked=settings.enabled===true;
    fields.disabled=fields.hidden=false;
    status.hidden=true;
    if(configured) {
        current.hidden=false;
        current.querySelector("strong").textContent=existing.name+" connected. Donor emails "+(settings.enabled?"on.":"paused.");
        current.querySelector("p").textContent=sender;
        confirm.querySelector("strong").textContent=sender;
        test_row.hidden=!(user.account&&sender&&settings.revision>0);
        review.querySelector("#outgoing-test-from").textContent=sender;
        review.querySelector("#outgoing-test-to").textContent=user.account;
    }
    for(const button of services)button.onclick=()=>save(button.dataset.service,true);
    function guidance() {
        switch(provider.value) {
            case "":return "For a custom domain, choose the service that hosts your email.";
            case "google":return ready("google")?"Use the primary address of your Gmail or Workspace account.":
                "Google sign-in needs site owner setup. If your account supports app passwords, choose Gmail under Use an app password.";
            case "microsoft":return ready("microsoft")?
                "Sign in with your primary Outlook, Hotmail or Microsoft 365 address. Receipt Studio requests permission to send mail and verify your address.":
                user.admin?"Set up Microsoft sign-in once to connect Outlook, Hotmail and Microsoft 365 accounts.":
                    "Ask the Receipt Studio owner to enable Microsoft sign-in for Outlook, Hotmail and Microsoft 365.";
            case "zoho":return "Choose the exact server shown in Zoho Mail under Mail Accounts. It depends on the plan and data centre.";
            case "icloud":case "proton":return (provider.value==="icloud"?"iCloud Mail":"Proton Mail")+
                " requires SMTP port 587, which this website cannot use. Choose another mailbox or download the PDFs and send them yourself.";
            case "other":return "Ask your email administrator which provider hosts your mailbox. If it isn’t listed, you can use a verified domain with Resend or SendGrid, or send downloaded PDFs yourself.";
            default:return "";
        }
    }
    function update() {
        if(pending||!active())return;
        const key=selected(), service=providers[key], saved=matches(key);
        const oauth=key==="google"||key==="microsoft", smtp=!!service?.host;
        const connect=oauth&&ready(key);
        for(const button of services) {
            button.hidden=button.disabled=!connect||key!==button.dataset.service;
            if(!button.hidden)button.querySelector("span").textContent=(saved?"Reconnect with ":"Connect with ")+service.name;
        }
        form.querySelector(".outgoing-services").hidden=!connect;
        form.querySelector(".mail-disclosure").hidden=!connect||key!=="google";
        form.querySelector("#outgoing-microsoft").hidden=key!=="microsoft"||connect||!user.admin;
        guide.textContent=saved&&connect?"":guidance();
        guide.hidden=!guide.textContent;
        zoho.disabled=zoho.parentElement.hidden=provider.value!=="zoho";
        manual.hidden=password.disabled=!smtp;
        password.required=smtp&&!saved;
        if(smtp) {
            const info=mail_instructions[provider.value], label=service.user?"API key":"app password";
            server.textContent=service.host+" · Port 465 · TLS";
            credential.firstElementChild.textContent=service.name+" "+label;
            password.placeholder=saved?"Leave blank to keep the saved "+label:service.user?"Sending API key":"App password only";
            hint.textContent=saved?"Only enter a value to replace the saved "+label+".":info.guide;
            help.href=info.help;
            help.textContent="Setup instructions";
        } else password.value="";
        const available=connect||smtp||saved;
        change.hidden=!configured||!available||saved;
        const dirty=!saved||password.value||enabled.checked!==settings.enabled;
        submit.hidden=submit.disabled=!(smtp||saved)||!dirty;
        cancel.textContent=dirty?"Cancel":"Done";
        submit.textContent=smtp&&(!saved||password.value)?"Verify and save":"Save settings";
        form.querySelector(".outgoing-delivery").hidden=enabled.disabled=!available;
        const policy=form.querySelector("#outgoing-policy");
        policy.textContent=enabled.checked?"Each delivery requires confirmation. Staff can only resend to the original recipient.":
            "You can still issue PDFs and test this mailbox. Invitations and password resets are unaffected.";
        test.disabled=!can_test();
        test_row.querySelector("small").hidden=!test.disabled;
    }
    function changed() {
        /* A credential is valid only for the address and endpoint where
           the administrator entered it, including a specific Zoho region. */
        password.value=error.textContent="";
        update();
    }
    from.oninput=()=>{
        if(automatic)provider.value=suggested_provider(from.value);
        changed();
    };
    provider.onchange=()=>{
        automatic=!provider.value;
        zoho.value="";
        changed();
    };
    zoho.onchange=()=>{automatic=false;changed();};
    enabled.onchange=password.oninput=update;
    update();

    function confirmation(panel,focus) {
        if(pending||!active())return;
        password.value=error.textContent="";
        confirm.hidden=panel!==confirm;
        review.hidden=test_actions.hidden=panel!==review;
        fields.hidden=fields.disabled=actions.hidden=!!panel;
        update();
        focus.focus();
    }
    disconnect.onclick=()=>confirmation(confirm,keep);
    keep.onclick=()=>confirmation(null,disconnect);
    remove.onclick=()=>save(original,false,true);
    test.onclick=()=>{if(can_test())confirmation(review,back);};
    back.onclick=()=>confirmation(null,test);
    send.onclick=async()=>{
        if(pending||!active()||review.hidden||send.disabled||!can_test())return;
        pending=send.disabled=back.disabled=true;
        status.textContent="Sending one sample PDF.";
        status.hidden=false;
        const uncertain="Delivery is uncertain. Check your inbox and the sender's Sent folder before trying again.";
        try {
            /* The server derives the recipient and creates the sample. This
               request contains no donor data, address or message content. */
            const result=await call("testMail",org.id,{...account,confirm:true});
            if(!active())return;
            if(result.rotated===true)org.version++;
            if(result.status==="accepted")status.textContent="Your email provider accepted the test email. Check your inbox or spam folder.";
            else {
                status.hidden=true;
                error.textContent=result.status==="failed"&&result.message?result.message:uncertain;
            }
        } catch(e) {
            if(!active())return;
            status.hidden=true;
            error.textContent=e.message||uncertain;
        }
        if(!active())return;
        pending=back.disabled=false;
        send.hidden=true;
        review.querySelector("h3").textContent="Test email";
        back.textContent="Done";
        back.onclick=close;
        back.focus();
    };

    form.onsubmit=event=>{
        event.preventDefault();
        if(fields.hidden||pending)return;
        const key=selected();
        if(!submit.disabled)save(key);
        else if(matches(key))return;
        else if(key==="google"||key==="microsoft")save(key,true);
    };
    async function save(key,connect=false,removing=false) {
        if(pending||!active()||!review.hidden||removing===confirm.hidden)return;
        if(!removing&&(key!==selected()||!Object.hasOwn(providers,key)))return;
        if(connect&&(!ready(key)||providers[key].host))return;
        update();
        if(!removing&&!from.reportValidity())return;
        if(connect||removing)password.value="";
        else {
            if(!form.reportValidity())return;
            if(password.value&&!password.value.trim()) {
                password.value="";
                update();
                error.textContent=providers[key].user?"Enter a sending API key.":"Enter an app password.";
                password.focus();
                return;
            }
        }
        pending=true;
        error.textContent="";
        fields.disabled=submit.disabled=remove.disabled=keep.disabled=true;
        cancel.disabled=!connect;
        status.textContent=connect?"Finish signing in to "+providers[key].name+" in the new window.":
            removing?"Disconnecting the saved sender.":"Saving email settings.";
        status.hidden=false;
        let saved;
        try {
            if(removing) {
                saved=await call("disconnectMail",org.id,{...account,from:sender,provider:original,confirm:true});
                if(saved.configured!==false||saved.enabled!==false)
                    throw Error("The sender may still be connected. Reopen outgoing email to check.");
            } else {
                const request={...account,from:from.value.trim()};
                const payload={...request,provider:key,enabled:enabled.checked};
                if(connect) {
                    authorization=new AbortController();
                    try {
                        const start=()=>call(key+"Start",org.id,request);
                        Object.assign(payload,await authorize_mailbox(key,start,authorization.signal));
                    } finally {authorization=null;}
                    if(!active())return;
                    cancel.disabled=true;
                    status.textContent="Verifying the "+providers[key].name+" account and saving settings.";
                } else if(providers[key].host) {
                    Object.assign(payload,{host:providers[key].host,port:465,password:password.value||undefined});
                    password.value="";
                }
                saved=await call("saveMail",org.id,payload);
            }
        } catch(e) {
            if(!active())return;
            pending=false;
            fields.disabled=removing;
            submit.disabled=cancel.disabled=remove.disabled=keep.disabled=false;
            status.hidden=true;
            error.textContent=e.message||"Could not save email settings. Reopen them to check before trying again.";
            update();
            error.focus();
            return;
        } finally {password.value="";}
        if(!active())return;
        close();
        await choose(removing?"Sender disconnected for "+org.name+". Donor emails are paused.":
            "Email settings saved for "+org.name+". "+(saved.enabled?"You can send receipts after confirmation.":"Donor emails are paused."));
    }
    from.focus();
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
    const admin=get("#team-admin"), admin_content=get("#team-admin-content"), members=get("#team-members");
    const error=get("#team-error"), status=get("#team-status");
    const refresh=get(".team-refresh"), close=get(".team-close"), back=get(".team-back"), confirm=get(".team-confirm");
    const normalize=value=>value.trim().toLowerCase();
    const own=normalize(user.account);
    const active=()=>dialog.isConnected&&dialog.open&&!picker.hidden;
    const roles=["staff","treasurer","admin"];
    const label=value=>value[0].toUpperCase()+value.slice(1);
    const privileges={
        staff:"Staff can view issued receipts, download PDFs and resend previously sent receipts to the original address. They can’t edit donations or issue receipts.",
        treasurer:"Treasurers have all Staff permissions and can import and edit donations, update donor details, issue or replace receipts and email them in bulk. The organization admin and site owner can edit their drafts.",
        admin:"The admin has all Treasurer permissions and can edit Treasurer drafts, void receipts, manage Staff and Treasurer access, and configure receipts and outgoing email. The site owner can edit the admin’s draft."
    };
    function describe_role(){
        get("#team-new-title").textContent=role.value==="admin"?"Assign admin":"Add person";
        get("#team-role-summary").textContent=privileges[role.value];
    }
    function compare_roles(){
        const table=get("#team-permissions table");
        if(!table)return;
        const permissions=[
            ["View issued receipts and delivery history","staff"],
            ["Download receipt PDFs","staff"],
            ["Resend a previously sent receipt to the original address","staff"],
            ["Import CSVs and edit donations and donor details","treasurer"],
            ["Issue or replace signed receipts","treasurer"],
            ["Send new receipts or email in bulk","treasurer"],
            ["Open and edit drafts shared by Treasurers","admin"],
            ["Void issued receipts","admin"],
            ["Edit templates, numbering, logo and signature","admin"],
            ["Configure outgoing email","admin"],
            ["Manage Staff and Treasurer access","admin"]
        ];
        function heading(row,title,scope){
            const th=document.createElement("th");
            th.scope=scope;
            th.textContent=title;
            row.append(th);
        }
        table.replaceChildren();
        const header=table.createTHead().insertRow();
        heading(header,"In this organization","col");
        for(const value of roles)heading(header,label(value),"col");
        const body=table.createTBody();
        for(const [title,minimum] of permissions){
            const row=body.insertRow();
            heading(row,title,"row");
            for(const [index,value] of roles.entries()){
                const cell=row.insertCell(), allowed=index>=roles.indexOf(minimum);
                cell.textContent=allowed?"Yes":"No";
                cell.dataset.role=label(value);
                if(!allowed)cell.className="team-denied";
            }
        }
    }
    const manageable=member=>member.email!==own&&(owner||member.role==="staff"||member.role==="treasurer");
    const people=new Map();
    let loading=false, saving=false, change=null, can_appoint=false;
    function set_roles(select,current){
        select.replaceChildren();
        for(const value of roles){
            if(value!=="admin"||can_appoint||current==="admin")select.add(new Option(label(value),value));
        }
        select.value=current;
    }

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
        button.onclick=()=>propose(member.email,typeof kind==="string"?kind:kind.value,button);
        container.append(button);
        return button;
    }
    function render(member) {
        const appointed=member.role==="admin";
        const row=document.createElement(appointed?"div":"li"), info=document.createElement("div"), meta=document.createElement("div");
        row.className="team-person";
        info.className="team-info";
        info.textContent=member.email;
        meta.className="team-meta";
        if(member.email===own)meta.textContent="You";
        else if(!appointed&&!member.pending)meta.textContent="Active";
        if(!appointed&&member.pending){
            const badge=document.createElement("span");
            badge.className="team-pending";
            badge.textContent="Pending";
            meta.append(badge);
        }
        if(!appointed||member.email===own)info.append(meta);
        row.append(info);
        if(manageable(member)){
            const controls=document.createElement("div");
            controls.className="team-controls";
            const select=document.createElement("select"), scope=document.createElement("p");
            set_roles(select,member.role);
            select.setAttribute("aria-label","Role for "+member.email);
            scope.className="team-member-summary";
            scope.setAttribute("aria-live","polite");
            controls.append(select);
            const edit=action(controls,"Review",member,select);
            edit.className="primary";
            edit.hidden=true;
            const resend=member.pending?action(controls,"Resend",member,"resend"):null;
            const remove=action(controls,member.pending?"Cancel invite":"Revoke",member,"revoke");
            select.onchange=()=>{
                const changed=select.value!==member.role;
                edit.hidden=!changed;
                if(resend)resend.hidden=changed;
                remove.hidden=changed;
                scope.textContent=changed?privileges[select.value]:"";
            };
            row.append(controls,scope);
        }
        (appointed?admin_content:list).append(row);
    }
    function render_directory(reserved){
        const all=[...people.values()], appointed=all.filter(person=>person.role==="admin");
        const count=all.length-appointed.length;
        can_appoint=owner&&!reserved&&appointed.length===0;
        const badge=get("#team-admin-state");
        badge.dataset.state=reserved?"reserved":!appointed.length?"vacant":appointed.some(person=>person.pending)?"pending":"assigned";
        badge.textContent=({vacant:"Vacant",pending:"Invitation pending",assigned:"Assigned",reserved:"Reserved"})[badge.dataset.state];
        set_roles(role,role.value==="treasurer"||role.value==="admin"&&can_appoint?role.value:"staff");
        describe_role();
        for(const person of all)render(person);
        if(reserved){
            const note=document.createElement("p");
            note.textContent="An unavailable account holds the admin role. Its access must be resolved before another admin can be appointed.";
            admin_content.append(note);
        }else if(can_appoint){
            const note=document.createElement("p"), assign=document.createElement("button");
            note.textContent=count?"Invite someone or select Admin beside an existing member.":"Invite someone to manage this organization.";
            assign.type="button";
            assign.className="team-assign";
            assign.textContent="Assign admin";
            assign.onclick=()=>{
                role.value="admin";
                describe_role();
                email.focus();
            };
            admin_content.append(note,assign);
        }else if(owner){
            const note=document.createElement("p");
            note.textContent=appointed[0].pending?"To appoint someone else, change the pending role or cancel the invitation first.":
                "To appoint someone else, change the current admin’s role or revoke access first.";
            admin_content.append(note);
        }
        get(".org-count").textContent=count;
        members.hidden=!count;
        form.hidden=admin.hidden=false;
    }
    async function load(message="",warning=false,failure="") {
        if(loading||saving||!active())return;
        loading=true;
        change=null;
        can_appoint=false;
        people.clear();
        list.replaceChildren();
        admin_content.replaceChildren();
        form.hidden=review.hidden=admin.hidden=members.hidden=true;
        directory.hidden=false;
        refresh.disabled=true;
        get(".org-count").textContent="";
        report(message||"Loading people.",warning);
        problem(failure);
        try {
            const result=await call("people",org.id);
            if(!active())return;
            if(!Array.isArray(result.people))throw Error("Unable to retrieve the team.");
            let reserved=false;
            for(const person of result.people) {
                if(person.role==="admin"&&person.reserved===true){reserved=true;continue;}
                if(!roles.includes(person.role)||typeof person.email!=="string"||typeof person.pending!=="boolean")
                    throw Error("Access details could not be verified. Refresh the list.");
                const id=normalize(person.email);
                if(!id||people.has(id))throw Error("The access list has changed. Refresh it before making changes.");
                people.set(id,{email:id,role:person.role,pending:person.pending});
            }
            render_directory(reserved);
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
    function propose(address,next,trigger=email) {
        if(!active()||loading||saving||change||form.hidden)return;
        const member=people.get(address);
        const revoke=next==="revoke", resend=next==="resend";
        const title=resend?"Resend invitation":revoke?(member?.pending?"Cancel invitation":"Revoke access"):
            next==="admin"?"Assign admin":member?"Change role":"Add person";
        if(address===own)return problem("You cannot change your own access.");
        if((member&&!manageable(member))||(!owner&&next==="admin"))return problem("Only the owner can manage organization administrators.");
        if(next==="admin"&&!can_appoint)return problem("Change the current admin’s role or remove their access before assigning someone else.");
        if((resend&&!member?.pending)||(revoke&&!member)||member?.role===next)return;
        if(!roles.includes(next)&&!resend&&!revoke)return;
        change={address,next,previous:member?.role||"none",trigger};
        report();
        problem("");
        directory.hidden=true;
        review.hidden=false;
        review.querySelector("h3").textContent=title+"?";
        get("#team-address").textContent=address;
        get("#team-current").textContent=member?label(member.role)+(member.pending?" · Pending":""):"None";
        get("#team-next").textContent=revoke?"None":resend?label(member.role)+" · Unchanged":label(next);
        let intent,note,button;
        if(revoke){
            intent=member.pending?"Cancel this pending invitation to "+org.name+"?":"Remove this person's "+label(member.role)+" access to "+org.name+"?";
            note="This affects only this organization. Issued receipts and delivery history will remain available.";
            button=title;
        } else if(resend){
            intent="Send another "+label(member.role)+" invitation for "+org.name+" to this email address?";
            note=privileges[member.role]+" Receipt Studio will send an activation email.";
            button="Resend invitation";
        } else if(member){
            intent="Change this person's role at "+org.name+" from "+label(member.role)+" to "+label(next)+"?";
            note=privileges[next]+" No new invitation will be sent.";
            button=title;
        } else {
            intent="Give this person "+label(next)+" access to "+org.name+"?";
            note=privileges[next]+" Verified users with a password get access immediately. New users receive an email invitation.";
            button=next==="admin"?"Assign admin":"Add and invite";
        }
        get(".team-intent").textContent=intent;
        get(".team-note").textContent=note;
        get(".team-impact").textContent=next==="admin"?"You keep site owner access across all organizations.":
            member?.role==="admin"&&!resend?"The admin position will be vacant until you assign someone else.":"";
        confirm.textContent=button;
        confirm.className="team-confirm "+(revoke?"danger":"primary");
        get(".team-body").scrollTop=0;
        back.focus();
    }

    async function apply() {
        if(!active()||!change||loading||saving)return;
        const {address,next,previous}=change;
        const member=people.get(address);
        if((member?.role||"none")!==previous||address===own||(member&&!manageable(member))||(next==="admin"&&!can_appoint))return;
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
    get("#team-guide").textContent=owner?"As site owner, you can assign one admin per organization.":
        "You can manage Staff and Treasurers. Only the site owner can change the organization admin.";
    compare_roles();
    role.onchange=describe_role;
    form.onsubmit=event=>{
        event.preventDefault();
        if(loading||saving||change||!form.reportValidity())return;
        const address=normalize(email.value);
        if(address===own)return problem("You cannot change your own access.");
        if(people.has(address)&&role.value!=="admin")return problem("This address is already listed. Use the existing entry to manage access.");
        propose(address,role.value);
    };
    back.onclick=()=>{
        if(saving)return;
        const trigger=change?.trigger||email;
        change=null;
        review.hidden=true;
        directory.hidden=false;
        trigger.focus();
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

async function open_site_mail(user,call) {
    "use strict";
    const picker=document.getElementById("picker");
    if(user.admin!==true||picker.hidden||picker.querySelector("dialog[open]"))return;
    const copy=document.getElementById("site-mail-template").content.cloneNode(true);
    const dialog=copy.querySelector("dialog"), get=selector=>dialog.querySelector(selector);
    const form=get("form"), fields=get("fieldset");
    const current=get("#site-mail-current"), pending=get("#site-mail-pending"), review=get("#site-mail-confirm");
    const connect=get('[type="submit"]'), disconnect=get("#site-mail-disconnect");
    const keep=get("#site-mail-keep"), remove=get("#site-mail-remove"), close=get("#site-mail-close");
    const status=get('[role="status"]'), problem=get('[role="alert"]');
    const active=()=>dialog.isConnected&&dialog.open&&!picker.hidden;
    const valid_account=value=>typeof value==="string"&&/^[^@\s]+@trokic\.tech$/i.test(value);
    let settings=null, saving=false, authorization=null;

    function clear() {
        window.removeEventListener("pagehide",dismiss);
        authorization?.abort();
        settings=null;
        form.reset();
        dialog.remove();
    }
    function dismiss() {
        dialog.close();
        clear();
    }
    function show(result,message) {
        if(!valid_account(result.account)||typeof result.from!=="string"||!result.from)
            throw Error("The site owner must configure the Google Workspace account and sender alias.");
        settings=result;
        current.hidden=!settings.configured;
        get("#site-mail-account").textContent=settings.account;
        get("#site-mail-from").textContent=review.querySelector("strong").textContent=settings.from;
        connect.querySelector("span").textContent=settings.configured?"Reconnect with Google":"Connect with Google";
        pending.hidden=settings.googleReady&&settings.hookReady;
        get("#site-mail-google").hidden=settings.googleReady===true;
        get("#site-mail-hook").hidden=settings.hookReady===true;
        connect.disabled=settings.googleReady!==true;
        review.hidden=true;
        close.hidden=fields.hidden=fields.disabled=false;
        status.textContent=message;
    }
    function confirm(removing) {
        if(saving||!active()||!settings?.configured)return;
        close.hidden=fields.hidden=fields.disabled=removing;
        review.hidden=!removing;
        problem.textContent=status.textContent="";
        (removing?keep:disconnect).focus();
    }
    async function save(removing) {
        if(!active()||saving||!settings||removing===review.hidden)return;
        if(!removing&&!settings.googleReady)return;
        if(removing&&!settings.configured)return;
        const request={from:settings.from,revision:settings.revision};
        saving=fields.disabled=keep.disabled=remove.disabled=true;
        problem.textContent="";
        try {
            let result;
            if(removing) {
                status.textContent="Disconnecting the account sender.";
                result=await call("disconnectSiteMail",null,{...request,confirm:true});
            } else {
                status.textContent="Finish signing in to Google in the new window.";
                close.textContent="Cancel";
                authorization=new AbortController();
                const start=()=>call("siteGoogleStart",null,request);
                const response=await authorize_mailbox("google",start,authorization.signal);
                if(!active())return;
                authorization=null;
                close.disabled=true;
                status.textContent="Verifying the Google account and saving settings.";
                result=await call("saveSiteMail",null,{...request,...response});
            }
            if(!active())return;
            if(result.configured!==(!removing))throw Error("Reopen Account email to check the saved connection.");
            show(result,removing?"Account sender disconnected.":"Google account saved.");
            close.disabled=false;
            close.focus();
        } catch(e) {
            if(!active())return;
            status.textContent="";
            fields.disabled=removing;
            problem.textContent=e.message||"Reopen Account email to check the saved connection.";
            problem.focus();
        } finally {
            authorization=null;
            saving=keep.disabled=remove.disabled=close.disabled=false;
            close.textContent="Close";
        }
    }
    form.onsubmit=event=>{event.preventDefault();save(false);};
    disconnect.onclick=()=>confirm(true);
    keep.onclick=()=>confirm(false);
    remove.onclick=()=>save(true);
    close.onclick=dismiss;
    dialog.onclose=clear;
    dialog.oncancel=event=>{event.preventDefault();if(!saving||authorization)dismiss();};
    window.addEventListener("pagehide",dismiss);
    picker.append(copy);
    dialog.showModal();
    try {
        const result=await call("siteMailSettings",null);
        if(!active())return;
        show(result,"");
        get("#site-mail-title").focus();
    } catch(e) {
        if(!active())return;
        status.textContent="";
        problem.textContent=e.message||"Could not load account email settings.";
    }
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
    const email_input=form.elements.email, email_label=email_input.closest("label");
    /* A browser may still have the previous login markup cached when it
       first fetches an updated script. Keep password setup available. */
    const identity=$("verified-identity")?copy("verified-identity").firstElementChild:document.createElement("div");
    if(!identity.firstElementChild){
        identity.className="verified-identity";
        identity.innerHTML='<span>Verified email address</span><bdi id="verified-email" dir="ltr"></bdi><input type="hidden" name="username" autocomplete="username">';
    }
    const verified_email=identity.querySelector("#verified-email");
    submit.before(copy("activation"));
    form.append(copy("account-actions"));
    const mode=$("auth-mode"),notice=$("activation-result"),forgot=$("forgot-password");
    let activating=false,recovering=false,inviteToken="",linkVersion=0,linked_account=null;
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
        if(linked_account){
            email_input.value=linked_account.email;
            identity.replaceWith(email_label);
            verified_email.textContent=identity.querySelector("input").value="";
            linked_account=null;
        }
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
    async function link_account(token,recovery){
        const response=await authUser(token);
        if(response.status>=500||response.status===429)throw Error("Verification unavailable.");
        const user=response.ok?await response.json():null;
        if(!user?.id||!user.email_confirmed_at||!user.email||user.is_anonymous||(!recovery&&!user.invited_at))return null;
        return {id:user.id,email:user.email,recovery};
    }
    async function invited(token,recovery) {
        const version=++linkVersion;
        forgot.disabled=mode.disabled=submit.disabled=true;
        notice.textContent=recovery?"Checking your password link…":"Checking your invitation…";
        try {
            const user=await link_account(token,recovery);
            if(version!==linkVersion)return;
            if(!user)throw Error();
            show_form(true);
            inviteToken=token;
            /* A password manager can autofill a read-only login field.
               Keep the verified address separate from all editable inputs. */
            linked_account=user;
            email_input.value="";
            verified_email.textContent=identity.querySelector("input").value=user.email;
            email_label.replaceWith(identity);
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
        const service=state?.startsWith("rsms-")?"Microsoft":state?.startsWith("rsgo-")?"Google":"";
        if(service) {
            if(window.opener) {
                window.opener.postMessage({kind:service.toLowerCase()+"-mail",state,code:callback.get("code"),error:callback.get("error")},location.origin);
                window.close();
            }
            notice.textContent="Return to the original Receipt Studio tab to finish connecting "+service+".";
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
            mounted.dispatchEvent(new Event("studio-close"));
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
            if(path==="googleStart"||path==="siteGoogleStart")throw Error("Could not start Google sign-in. Check your connection and try again.");
            if(path==="siteMailSettings")throw Error("Could not load account email settings. Check your connection and try again.");
            if(path==="saveSiteMail"||path==="disconnectSiteMail")throw Error("The connection was interrupted. Reopen Account email to check the saved sender.");
            if(path==="microsoftStart")throw Error("Could not start Microsoft sign-in. Check your connection and try again.");
            if(path==="people")throw Error("Could not load the team. Check your connection and refresh the list.");
            if(path==="grant"||path==="resend")throw Error("The connection was interrupted. Check the current access list and invitation status before trying again.");
            if(path==="saveMail"||path==="disconnectMail")throw Error("The connection was interrupted. Reopen outgoing email to check whether your changes were saved.");
            if(path==="testMail")throw Error("Delivery is uncertain. Check your inbox and the sender's Sent folder before trying again.");
            if(path==="mailSettings")throw Error("Unable to load outgoing email settings. Check your connection and reopen outgoing email.");
            if(path.endsWith("Organization"))throw Error("The connection was interrupted. Check the organization list before trying again.");
            throw Error(interrupted);
        }
        if(session!==current)throw Error(invalid);
        if(!response.ok) {
            const result=await response.json().catch(()=>({}));
            if(response.status===401 && session===current){logout(invalid);throw Error(invalid);}
            throw Object.assign(Error(typeof result.error==="string"?result.error:"Unable to complete this action. Check your account and try again."),{status:response.status});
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
        const {items,delivery_from,...header}=payload;
        const batch=crypto.randomUUID(), many=items.length>1;
        const archived=[], zip=many&&!header.archive_only?new JSZip():null;
        const rows=[["Name","Receipt Number","Receipt Filename","Email","Total "+ns_donations.normalize_currency(header.currency),"Receipt Year"]];
        const names=new Set(),numbers=new Set();
        for(const item of items) {
            const key=item.rx_number.toUpperCase(), name=ns_donations.filename(item).toLowerCase();
            if(names.has(name)||numbers.has(key))throw Error("Each selected receipt must have a distinct number and filename.");
            numbers.add(key);names.add(name);
        }
        let completed=0;
        try {
            for(const donor of items){
                const request={...header,batch,items:[donor]};
                if(header.archive_only){
                    if(delivery_from&&ns_letter.valid_email(donor.email))request.delivery_from=delivery_from;
                    const row=await api("issue",request);
                    if(row.batch!==batch||row.rx_number!==donor.rx_number||row.email!==donor.email||
                        !Number.isSafeInteger(row.id)||row.id<=0)throw Error("Could not verify the saved receipt.");
                    archived.push(row);
                    mark(++completed,donor.rx_number);
                    continue;
                }
                const pdf=await api("issue",request,true);
                mark(++completed,donor.rx_number);
                if(!many)return pdf;
                const name=ns_donations.filename(donor);
                zip.file(name,await pdf.arrayBuffer());
                rows.push([donor.qb_name,donor.rx_number,name,donor.email,(donor.total/100).toFixed(2),header.fiscal_end.slice(0,4)]);
            }
            if(header.archive_only)return {rows:archived};
            const cell=s=>'"'+String(s).replace(/^\s*[=+@-]/,match=>"'"+match).replaceAll('"','""')+'"';
            zip.file("log_receipts.csv","\uFEFF"+rows.map(row=>row.map(cell).join(",")).join("\r\n")+"\r\n");
            return await zip.generateAsync({type:"blob",compression:"STORE"});
        } catch(error) {
            throw Error(`${completed} of ${items.length} receipts confirmed. No email was sent. ${error.message} Open Issued to check saved receipts before issuing any more.`);
        }
    }
    function clear_picker() {
        $("site-mail")?.close();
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
        const purge=action==="purge", remove=action==="delete"||purge, create=action==="create";
        const label=create?"Create organization":purge?"Delete permanently":remove?"Delete organization":"Restore organization";
        $("org-title").textContent=purge?"Permanently delete organization?":label;
        submit.textContent=label;
        if(!create){name.textContent=org.name;name.hidden=false;}
        if(remove)submit.className="danger";
        $("org-help").textContent=create?
            "Start with the registered name. Next, add the receipt details and authorized signature. A logo is optional.":
            purge?"This permanently removes the organization, its settings, email connection, team access and all drafts. You can’t undo this. Organizations with issued receipts are protected.":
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
                else if(purge)await choose(org.name+" was permanently deleted.");
                else await choose(org.name+(remove?" was deleted. You can restore it below.":" was restored."));
            }catch(e){
                if(!dialog.isConnected)return;
                pending=false;
                submit.disabled=cancel.disabled=false;
                field.disabled=!create&&!remove;
                if(purge){field.value="";field.oninput();field.focus();}
                submit.textContent=label;
                error.textContent=e.message;
                cancel.textContent="Refresh list";
                cancel.onclick=()=>{close();choose();};
            }
        };
        dialog.showModal();
        (field.disabled?cancel:field).focus();
    }
    function show_admin(deleted,user) {
        actions.append(copy("create-button"));
        actions.querySelector("button").onclick=()=>manage("create");
        actions.append(copy("site-mail-button"));
        const email=actions.querySelector(".site-mail-open");
        email.onclick=()=>{if(session&&!opening&&email.isConnected)open_site_mail(user,call);};
        if(!deleted.length)return;
        history_panel.append(copy("org-deleted"));
        history_panel.querySelector(".org-count").textContent=deleted.length;
        const list=history_panel.querySelector("ul");
        for(const org of deleted) {
            const row=copy("restore-row"), restore=row.querySelector(".org-restore"), purge=row.querySelector(".org-purge");
            row.querySelector(".name").textContent=org.name;
            restore.setAttribute("aria-label","Restore "+org.name);
            restore.onclick=()=>manage("restore",org);
            purge.setAttribute("aria-label","Delete permanently — "+org.name);
            purge.onclick=()=>manage("purge",org);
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
    /* Leave the receipt icon in place until the private image loads. Old
       responses cannot populate a different chooser or signed-out page. */
    async function show_logos(badges,size) {
        if(!Number.isSafeInteger(size)||size<1)return;
        const ids=Array.from(badges.keys());
        const current=id=>session&&!accounts.hidden&&badges.get(id)?.isConnected;
        for(let i=0;i<ids.length;i+=size){
            if(!current(ids[i]))return;
            try {
                const batch=ids.slice(i,i+size);
                const {logos}=await call("organizationLogos",undefined,{ids:batch});
                for(const {id,logo} of logos){
                    if(!batch.includes(id)||!current(id)||typeof logo!=="string"||!/^data:image\/png;base64,[a-z0-9+/]+=*$/i.test(logo))continue;
                    const image=new Image();
                    image.alt="";
                    image.decoding="async";
                    image.onload=()=>{if(current(id))badges.get(id).replaceChildren(image);};
                    image.src=logo;
                }
            } catch {
                /* The organization links and their fallback icons still work. */
            }
        }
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
            const badges=new Map();
            $("who").textContent=user.account+(user.admin?" · Site owner":"");
            if(user.admin===true)show_admin(user.deletedOrganizations||[],user);
            for(const org of user.organizations){
                const card=copy("organization");
                badges.set(org.id,card.querySelector(".badge"));
                const name=card.querySelector(".name");
                name.textContent=org.name;
                if(!user.admin){
                    const role=document.createElement("small");
                    role.className="org-role";
                    role.textContent=org.admin?"Admin":org.role==="treasurer"?"Treasurer":"Staff";
                    name.append(role);
                }
                card.querySelector("a").onclick=event=>{event.preventDefault();select(org.id);};
                if(user.admin===true||org.admin===true){
                    const people=copy("team-button"), team=people.querySelector("button");
                    team.title="People in "+org.name;
                    team.setAttribute("aria-label",team.title);
                    team.onclick=()=>{if(session&&!opening&&team.isConnected)open_team(org,user,call);};
                    const mail=copy("mail-button"), outgoing=mail.querySelector("button");
                    outgoing.title="Outgoing email for "+org.name;
                    outgoing.setAttribute("aria-label",outgoing.title);
                    outgoing.onclick=()=>{if(session&&!opening&&outgoing.isConnected)open_outgoing(org,user,call,choose);};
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
            if(!accounts.hidden)show_logos(badges,user.logo_batch);
        } catch(e) {if(session)logout(e.message);}
    }
    form.onsubmit=async event=>{
        event.preventDefault();
        if(submit.disabled||session)return;
        login_problem.textContent=notice.textContent="";
        const email=linked_account?.email??email_input.value.trim(), password=form.elements.password.value;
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
                const verified=await link_account(inviteToken,linked_account.recovery);
                if(version!==linkVersion)return;
                if(!verified||verified.id!==linked_account.id||verified.email!==email||
                   !verified_email.isConnected||verified_email.textContent!==email){
                    clear_invite();
                    show_form(false,true);
                    email_input.value="";
                    login_problem.textContent="We couldn’t verify this account. Request a new link for the address you want to use.";
                    return;
                }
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
                notice.textContent="Password saved. Sign in as "+email+" to access your organization.";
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

/* MME cloud accounts + shared data. Uses only the Supabase publishable key; database access is protected by RLS. */
(() => {
  const SUPABASE_URL = "https://xlhluuwezqfzeeleqapr.supabase.co";
  const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_T3w6wGs92BJXOvyptHBNiA_kvPBcbvl";
  if (!window.supabase || !window.supabase.createClient) {
    alert("تعذر تحميل خدمة الاتصال السحابي. تحقق من الإنترنت ثم أعد فتح التطبيق.");
    return;
  }
  const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  let currentUser = null, companyId = null, cloudReady = false, channel = null, syncing = false, authLoading = false;
  const localSave = () => localStorage.setItem(KEY, JSON.stringify(db));
  const byId = id => document.getElementById(id);
  const msg = (id, value) => { const e=byId(id); if(e) e.textContent=value; };
  const showGate = html => {
    let gate=byId("mmeCloudGate");
    if(!gate){gate=document.createElement("div");gate.id="mmeCloudGate";document.body.appendChild(gate);}
    gate.innerHTML=html; gate.style.display="flex";
  };
  const hideGate = () => { const e=byId("mmeCloudGate"); if(e)e.style.display="none"; };
  function ensureLogoutButton(){
    let b=byId("mmeLogoutButton");
    if(!b){
      b=document.createElement("button");
      b.id="mmeLogoutButton";
      b.type="button";
      b.textContent="تسجيل الخروج";
      b.style.cssText="position:fixed;z-index:9998;top:8px;left:8px;padding:8px 12px;border:0;border-radius:9px;background:#173653;color:#fff;font:600 13px Arial;box-shadow:0 2px 8px #0003";
      b.onclick=async()=>{
        if(!confirm("هل تريد تسجيل الخروج من حساب MME؟ لن يتم حذف فواتير الشركة أو بياناتها."))return;
        b.disabled=true;b.textContent="جارٍ الخروج...";
        const {error}=await sb.auth.signOut();
        if(error){b.disabled=false;b.textContent="تسجيل الخروج";alert("تعذر تسجيل الخروج: "+error.message);}
      };
      document.body.appendChild(b);
    }
    b.style.display="block";
  }
  const gateCss = document.createElement("style");
  gateCss.textContent = "#mmeCloudGate{position:fixed;inset:0;z-index:10000;background:linear-gradient(145deg,#0d1b31,#1c4963);display:flex;align-items:center;justify-content:center;padding:18px;overflow:auto}#mmeCloudGate .gate-card{background:#fff;border-radius:20px;padding:22px;width:min(100%,440px);box-shadow:0 20px 60px #0004;color:#17263b}#mmeCloudGate h2{margin:0 0 8px;color:#173653}#mmeCloudGate p{color:#64748b;font-size:13px;line-height:1.7}#mmeCloudGate input{width:100%;margin:6px 0 12px;padding:12px;border:1px solid #d6e0eb;border-radius:10px;font:inherit}#mmeCloudGate button{width:100%;margin:5px 0}#mmeCloudGate .gate-alt{background:#edf2f7;color:#173653;box-shadow:none}#mmeCloudGate .gate-error{color:#b42335;font-size:13px;min-height:20px}";
  document.head.appendChild(gateCss);
  function loginView(error=""){
    showGate('<div class="gate-card"><h2>MOAD MEDICAL ENGINEERING</h2><p>تسجيل الدخول إلى نظام MME السحابي. ستظهر بيانات المنشأة نفسها على جوالات الموظفين المصرح لهم.</p><label>البريد الإلكتروني</label><input id="mmeEmail" type="email" autocomplete="username" placeholder="name@example.com"><label>كلمة المرور</label><input id="mmePassword" type="password" autocomplete="current-password" placeholder="كلمة المرور"><button id="mmeLogin">تسجيل الدخول</button><button class="gate-alt" id="mmeShowSignup">إنشاء حساب جديد / انضمام موظف</button><div class="gate-error" id="mmeGateError">'+escapeText(error)+'</div><p>إذا كنت أول مستخدم، أنشئ حساب المدير. الموظفون يحتاجون رمز دعوة من المدير.</p></div>');
    byId("mmeLogin").onclick=async()=>{msg("mmeGateError","جارٍ تسجيل الدخول...");const {error}=await sb.auth.signInWithPassword({email:byId("mmeEmail").value.trim(),password:byId("mmePassword").value});if(error)msg("mmeGateError",error.message);};
    byId("mmeShowSignup").onclick=signupView;
  }
  function escapeText(s){return String(s||"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));}
  function signupView(error=""){
    showGate('<div class="gate-card"><h2>إنشاء حساب MME</h2><p>لإنشاء حساب المدير الأول اترك رمز الدعوة فارغاً واكتب اسم المنشأة. الموظف يدخل رمز الدعوة الذي أنشأه المدير.</p><label>الاسم الكامل</label><input id="mmeName" autocomplete="name" placeholder="اسم الموظف"><label>البريد الإلكتروني</label><input id="mmeEmail" type="email" autocomplete="email"><label>كلمة المرور (8 أحرف على الأقل)</label><input id="mmePassword" type="password" autocomplete="new-password"><div class="actions"><button type="button" class="gate-alt" id="mmeEmployeeJoin">انضمام كموظف</button></div><label>اسم المنشأة (للمدير الأول فقط)</label><input id="mmeCompany" placeholder="MME Medical Engineering"><button id="mmeSignup">إنشاء حساب المدير</button><button class="gate-alt" id="mmeBackLogin">العودة لتسجيل الدخول</button><div class="gate-error" id="mmeGateError">'+escapeText(error)+'</div></div>');
    byId("mmeSignup").onclick=async()=>{
      const name=byId("mmeName").value.trim(),email=byId("mmeEmail").value.trim(),password=byId("mmePassword").value,company=byId("mmeCompany").value.trim(),invite=byId("mmeInvite").value.trim();
      if(!name||!email||password.length<8){msg("mmeGateError","أدخل الاسم والبريد وكلمة مرور من 8 أحرف على الأقل.");return;}
      if(!invite&&!company){msg("mmeGateError","اكتب اسم المنشأة لإنشاء حساب المدير الأول.");return;}
      localStorage.setItem("mme_pending_invite",invite);
      msg("mmeGateError","جارٍ إنشاء الحساب...");
      const {data,error}=await sb.auth.signUp({email,password,options:{data:{full_name:name}}});
      if(error){msg("mmeGateError",error.message);return;}
      if(data.session){await finishSetup(invite,company);}
      else {msg("mmeGateError","تم إنشاء الحساب. افتح بريدك الإلكتروني واضغط رابط التأكيد، ثم ارجع وسجّل الدخول لإكمال الإعداد.");}
    };
    byId("mmeEmployeeJoin").onclick=employeeJoinView;
    byId("mmeBackLogin").onclick=loginView;
  }
  function employeeJoinView(error=""){
    showGate('<div class="gate-card"><h2>انضمام موظف إلى MME</h2><p>أدخل بياناتك ورمز الدعوة الذي أرسله لك المدير. لا تحتاج إلى كتابة اسم المنشأة.</p><label>اسم الموظف</label><input id="mmeName" autocomplete="name" placeholder="اسمك الكامل"><label>البريد الإلكتروني</label><input id="mmeEmail" type="email" autocomplete="email"><label>كلمة المرور</label><input id="mmePassword" type="password" autocomplete="new-password" placeholder="8 أحرف على الأقل"><label>رمز الدعوة</label><input id="mmeInvite" placeholder="رمز الدعوة"><button id="mmeJoin">إنشاء حساب الموظف</button><button class="gate-alt" id="mmeBackLogin">رجوع</button><div class="gate-error" id="mmeGateError">'+escapeText(error)+'</div></div>');
    byId("mmeJoin").onclick=async()=>{
      const name=byId("mmeName").value.trim(),email=byId("mmeEmail").value.trim(),password=byId("mmePassword").value,invite=byId("mmeInvite").value.trim();
      if(!name||!email||password.length<8||!invite){msg("mmeGateError","أكمل الاسم والبريد وكلمة المرور ورمز الدعوة.");return;}
      localStorage.setItem("mme_pending_invite",invite);msg("mmeGateError","جارٍ إنشاء حساب الموظف...");
      const {data,error}=await sb.auth.signUp({email,password,options:{data:{full_name:name}}});
      if(error){msg("mmeGateError",error.message);return;}
      if(data.session){await finishSetup(invite,"");}
      else{msg("mmeGateError","تم إنشاء الحساب. افتح بريدك واضغط رابط التأكيد، ثم ارجع وسجّل الدخول لإكمال الانضمام.");}
    };
    byId("mmeBackLogin").onclick=loginView;
  }
  function setupView(error=""){
    showGate('<div class="gate-card"><h2>إكمال إعداد حساب MME</h2><p>هذا الحساب غير مرتبط بمنشأة بعد. إذا كنت المدير الأول أنشئ المنشأة. إذا كنت موظفاً أدخل رمز الدعوة الذي أرسله لك المدير.</p><label>اسم المنشأة (للمدير الأول)</label><input id="mmeCompany" placeholder="MME Medical Engineering"><label>أو رمز دعوة الموظف</label><input id="mmeInvite" placeholder="رمز الدعوة"><button id="mmeFinish">متابعة وربط الحساب</button><button class="gate-alt" id="mmeLogout">تسجيل الخروج</button><div class="gate-error" id="mmeGateError">'+escapeText(error)+'</div></div>');
    byId("mmeFinish").onclick=()=>finishSetup(byId("mmeInvite").value.trim(),byId("mmeCompany").value.trim());
    byId("mmeLogout").onclick=async()=>{await sb.auth.signOut();};
  }
  async function finishSetup(invite,company){
    msg("mmeGateError","جارٍ ربط الحساب...");
    let result;
    if(invite) result=await sb.rpc("mme_accept_employee_invite",{p_code:invite});
    else result=await sb.rpc("mme_bootstrap_company",{p_name:company||"MME Medical Engineering"});
    if(result.error){msg("mmeGateError",result.error.message);return;}
    localStorage.removeItem("mme_pending_invite");
    await loadCompany();
  }
  async function loadCompany(){
    if(!currentUser)return;
    const {data:profile,error}=await sb.from("mme_profiles").select("company_id,role,full_name").eq("user_id",currentUser.id).maybeSingle();
    if(error){setupView("تعذر قراءة ملف المستخدم: "+error.message);return;}
    if(!profile||!profile.company_id){setupView();return;}
    companyId=profile.company_id;
    window.mmeCurrentRole=profile.role;
    window.mmeCurrentUserId=currentUser.id;
    window.mmeCurrentUserEmail=currentUser.email||'';
    window.mmeCurrentUserName=profile.full_name||currentUser.email||'مستخدم';
    const {data:state,error:stateError}=await sb.from("mme_app_state").select("data").eq("company_id",companyId).maybeSingle();
    if(stateError){setupView("تعذر تحميل بيانات المنشأة: "+stateError.message);return;}
    if(state&&state.data&&Object.keys(state.data).length){
      Object.keys(db).forEach(k=>delete db[k]);
      Object.assign(db,state.data);
      db.items=db.items||[];db.sales=db.sales||[];db.purchases=db.purchases||[];db.vouchers=db.vouchers||[];db.parties=db.parties||[];db.settings=db.settings||{exchangeRate:140};
      localSave();
    } else if(profile.role==="owner"){
      const {error:saveError}=await sb.from("mme_app_state").upsert({company_id:companyId,data:db,updated_by:currentUser.id},{onConflict:"company_id"});
      if(saveError){setupView("تعذر حفظ البيانات المحلية لأول مرة: "+saveError.message);return;}
    } else { setupView("لم يتم تجهيز بيانات المنشأة بعد. تواصل مع المدير.");return; }
    cloudReady=true;hideGate();ensureLogoutButton();dashboard();
    if(channel)sb.removeChannel(channel);
    channel=sb.channel("mme-state-"+companyId).on("postgres_changes",{event:"UPDATE",schema:"public",table:"mme_app_state",filter:"company_id=eq."+companyId},payload=>{
      if(syncing||!payload.new||!payload.new.data)return;
      Object.keys(db).forEach(k=>delete db[k]);Object.assign(db,payload.new.data);localSave();dashboard();
      const active=byId("work");if(active&&!active.classList.contains("hidden")){const title=byId("heading");if(title&&title.textContent==="إدارة الأصناف")go("items");}
    }).subscribe();
  }
  async function finishAuth(session){
    if(authLoading && currentUser && currentUser.id===session.user.id)return;
    authLoading=true;
    currentUser=session.user;cloudReady=false;companyId=null;
    const invite=localStorage.getItem("mme_pending_invite");
    if(invite){
      await finishSetup(invite,"");
      if(cloudReady && window.mmeRegisterCurrentDevice) await window.mmeRegisterCurrentDevice();
      authLoading=false;
      return;
    }
    await loadCompany();
    if(cloudReady && window.mmeRegisterCurrentDevice) await window.mmeRegisterCurrentDevice();
    authLoading=false;
  }
  sb.auth.onAuthStateChange((event,session)=>{
    if(session){setTimeout(()=>finishAuth(session),0);}
    else {currentUser=null;companyId=null;window.mmeCurrentRole=null;cloudReady=false;const logoutButton=byId("mmeLogoutButton");if(logoutButton)logoutButton.style.display="none";if(channel){sb.removeChannel(channel);channel=null;}loginView();}
  });
  window.persist=function(){
    localSave();dashboard();
    if(cloudReady&&companyId&&currentUser&&!syncing){
      syncing=true;
      sb.from("mme_app_state").upsert({company_id:companyId,data:db,updated_by:currentUser.id},{onConflict:"company_id"}).then(({error})=>{
        syncing=false;if(error)alert("تعذر مزامنة البيانات مع السحابة: "+error.message);
      });
    }
  };
  // Explicitly await cloud persistence for imported backup data before reporting success.
  window.mmeSaveRestoredData=async function(){
    // Recover the authenticated company context without reloading cloud data over
    // the just-imported local backup.
    if(!cloudReady||!companyId||!currentUser){
      const {data:sessionData,error:sessionError}=await sb.auth.getSession();
      if(sessionError) throw sessionError;
      if(!sessionData.session) throw new Error("انتهت جلسة الدخول. افتح حسابك السحابي ثم أعد المحاولة.");
      currentUser=sessionData.session.user;
      const {data:profile,error:profileError}=await sb.from("mme_profiles").select("company_id,role").eq("user_id",currentUser.id).maybeSingle();
      if(profileError) throw new Error("تعذر التحقق من ربط الحساب بالمنشأة: "+profileError.message);
      if(!profile||!profile.company_id) throw new Error("الحساب غير مرتبط بمنشأة. يلزم إكمال ربط حساب المدير أو دعوة الموظف.");
      companyId=profile.company_id;
      cloudReady=true;
    }
    localSave();dashboard();syncing=true;
    try{
      const {error}=await sb.from("mme_app_state").upsert({company_id:companyId,data:db,updated_by:currentUser.id},{onConflict:"company_id"});
      if(error) throw error;
      localSave();dashboard();
    } finally { syncing=false; }
  };
  window.mmeCurrentRole = null;
  const originalGo=window.go;
  window.go=function(page){
    if(page==="employees"){employeesPage(byId("body"));byId("home").classList.add("hidden");byId("work").classList.remove("hidden");byId("heading").textContent="حسابات الموظفين";return;}
    if(page==="messages"){messagingPage(byId("body"));byId("home").classList.add("hidden");byId("work").classList.remove("hidden");byId("heading").textContent="المراسلات الداخلية";return;}
    return originalGo(page);
  };

  // MME internal messaging: private one-to-one chats, owner-managed groups, images and voice notes.
  let chatChannel = null, activeChatId = null, activeChatMeta = null, mediaRecorder = null, audioChunks = [];
  const chatEscape = escapeText;
  async function notifyChatMessage(messageId){
    try{
      const {data,error}=await sb.functions.invoke("mme-send-chat-notification",{body:{message_id:messageId}});
      if(error)console.warn("MME push notification:",error.message);
      else if(data&&data.error)console.warn("MME push notification:",data.error);
    }catch(e){console.warn("MME push notification failed:",e);}
  }
  function messagingPage(el){
    el.innerHTML = '<div class="hint">مراسلات داخلية آمنة بين حسابات موظفي المنشأة. المحادثات الخاصة لا تظهر إلا لأعضائها.</div>'+
      '<div class="actions"><button class="gold" id="mmeNewDirect">محادثة خاصة جديدة</button>'+(isOwner()?'<button class="light" id="mmeNewGroup">إنشاء مجموعة</button><button class="light" id="mmeNewGeneral">مجموعة عامة</button>':'')+'</div>'+
      '<div class="grid" style="grid-template-columns:minmax(125px, .8fr) minmax(0,2fr);align-items:start">'+
      '<div class="panel" style="padding:9px"><b>المحادثات</b><div id="mmeChatList" class="muted" style="margin-top:8px">جارٍ التحميل...</div></div>'+
      '<div class="panel" id="mmeChatRoom"><div class="empty">اختر محادثة أو ابدأ محادثة جديدة.</div></div></div>';
    byId("mmeNewDirect").onclick=()=>createChat("direct");
    if(byId("mmeNewGroup"))byId("mmeNewGroup").onclick=()=>createChat("group");
    if(byId("mmeNewGeneral"))byId("mmeNewGeneral").onclick=()=>createChat("general");
    if("Notification" in window && Notification.permission==="default") Notification.requestPermission();
    loadChatList();
  }
  function isOwner(){return !!window.mmeCurrentRole && window.mmeCurrentRole==="owner";}
  async function loadChatList(){
    const box=byId("mmeChatList");if(!box)return;
    const {data:convs,error}=await sb.from("mme_conversations").select("id,kind,title,created_at").eq("company_id",companyId).order("created_at",{ascending:false});
    if(error){box.textContent="تعذر تحميل المحادثات: "+error.message;return;}
    if(!convs||!convs.length){box.innerHTML='<div class="empty">لا توجد محادثات بعد.</div>';return;}
    const {data:profiles}=await sb.from("mme_profiles").select("user_id,full_name").eq("company_id",companyId);
    const names=new Map((profiles||[]).map(p=>[p.user_id,p.full_name||"موظف"]));
    const html=[];
    for(const c of convs){
      const {data:members}=await sb.from("mme_conversation_members").select("user_id").eq("conversation_id",c.id);
      const others=(members||[]).map(m=>m.user_id).filter(id=>id!==currentUser.id).map(id=>names.get(id)||"موظف");
      const label=c.kind==="general"?"🌐 "+(c.title||"المجموعة العامة"):c.kind==="group"?"👥 "+(c.title||"مجموعة"):"🔒 "+(others.join("، ")||"محادثة خاصة");
      html.push('<button class="light" data-chat-id="'+c.id+'" style="display:block;width:100%;text-align:right;margin:5px 0;white-space:normal">'+chatEscape(label)+'</button>');
    }
    box.innerHTML=html.join("");
    box.querySelectorAll("[data-chat-id]").forEach(b=>b.onclick=()=>openChat(b.dataset.chatId));
    if(activeChatId && convs.some(c=>c.id===activeChatId)) await openChat(activeChatId);
  }
  async function createChat(kind){
    if(kind!=="direct"&&!isOwner()){alert("إنشاء المجموعات متاح للمدير فقط.");return;}
    const {data:people,error}=await sb.from("mme_profiles").select("user_id,full_name,role").eq("company_id",companyId).order("created_at");
    if(error||!people){alert("تعذر تحميل قائمة الموظفين: "+(error&&error.message||""));return;}
    const others=people.filter(p=>kind==="direct"?p.user_id!==currentUser.id:true);
    if(kind==="direct"&&!others.length){alert("لا يوجد موظفون آخرون بعد.");return;}
    const title=kind==="direct"?"":prompt("اسم المجموعة:");
    if(kind!=="direct"&&!title)return;
    const choices=kind==="general"?people:others;
    let selected=kind==="general"?people.map(p=>p.user_id):[];
    if(kind!=="general"){
      const menu=choices.map((p,i)=>(i+1)+". "+(p.full_name||"موظف")).join("\n");
      const answer=prompt("اكتب أرقام الموظفين المطلوب إضافتهم مفصولة بفواصل:\n"+menu,kind==="direct"?"1":"");
      if(answer===null)return;
      selected=answer.split(",").map(x=>choices[Number(x.trim())-1]).filter(Boolean).map(p=>p.user_id);
    }
    if(kind==="direct"&&selected.length!==1){alert("اختر موظفاً واحداً فقط للمحادثة الخاصة.");return;}
    if(kind!=="direct"&&!selected.length){alert("اختر موظفاً واحداً على الأقل.");return;}
    const {data:conversationId,error:ce}=await sb.rpc("mme_create_conversation",{p_kind:kind,p_title:title||"",p_member_ids:selected});
    if(ce){alert("تعذر إنشاء المحادثة: "+ce.message);return;}
    await loadChatList();await openChat(conversationId);
  }
  async function openChat(id){
    activeChatId=id;
    const room=byId("mmeChatRoom");if(!room)return;
    const {data:conv,error}=await sb.from("mme_conversations").select("id,kind,title,created_by").eq("id",id).single();
    if(error){room.textContent="تعذر فتح المحادثة: "+error.message;return;}
    activeChatMeta=conv;
    const {data:members}=await sb.from("mme_conversation_members").select("user_id").eq("conversation_id",id);
    const {data:profiles}=await sb.from("mme_profiles").select("user_id,full_name").eq("company_id",companyId);
    const names=new Map((profiles||[]).map(p=>[p.user_id,p.full_name||"موظف"]));
    const otherNames=(members||[]).filter(m=>m.user_id!==currentUser.id).map(m=>names.get(m.user_id)||"موظف");
    const label=conv.kind==="direct"?otherNames.join("، ")||"محادثة خاصة":conv.title||"مجموعة";
    room.innerHTML='<div class="row"><div><b>'+chatEscape(label)+'</b><div class="muted">'+(conv.kind==="direct"?"محادثة خاصة":conv.kind==="general"?"مجموعة عامة":"مجموعة موظفين")+'</div></div>'+(isOwner()&&conv.kind!=="direct"?'<button class="light" id="mmeManageMembers">إدارة الأعضاء</button>':'')+'</div>'+
      '<div id="mmeChatMessages" style="height:330px;overflow:auto;padding:8px;background:#f6f8fb;border-radius:12px;margin:10px 0">جارٍ تحميل الرسائل...</div>'+
      '<textarea id="mmeChatText" rows="2" placeholder="اكتب رسالتك..." style="width:100%;padding:11px;border:1px solid #d6e0eb;border-radius:10px;font:inherit"></textarea>'+
      '<div class="actions"><button class="gold" id="mmeSendText">إرسال</button><label class="light" style="padding:10px 12px;border-radius:10px;cursor:pointer">📷 صورة<input id="mmeChatImage" type="file" accept="image/*" hidden></label><button class="light" id="mmeRecordVoice">🎙️ تسجيل صوتي</button><span id="mmeVoiceStatus" class="muted"></span></div>';
    byId("mmeSendText").onclick=sendChatText;
    byId("mmeChatText").onkeydown=e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();sendChatText();}};
    byId("mmeChatImage").onchange=e=>{const f=e.target.files&&e.target.files[0];if(f)sendChatAttachment(f,"image");e.target.value="";};
    byId("mmeRecordVoice").onclick=toggleVoiceRecording;
    if(byId("mmeManageMembers"))byId("mmeManageMembers").onclick=manageChatMembers;
    await loadChatMessages();
    if(chatChannel)sb.removeChannel(chatChannel);
    chatChannel=sb.channel("mme-chat-"+id)
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"mme_messages",filter:"conversation_id=eq."+id},payload=>{
        loadChatMessages();
        if(payload.new&&payload.new.sender_id!==currentUser.id&&document.hidden&&"Notification" in window&&Notification.permission==="granted"){
          new Notification("رسالة جديدة في MME",{body:"وصلتك رسالة من أحد الموظفين"});
        }
      })
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"mme_message_reads"},()=>loadChatMessages())
      .subscribe();
  }
  async function loadChatMessages(){
    const box=byId("mmeChatMessages");if(!box||!activeChatId)return;
    const {data:rows,error}=await sb.from("mme_messages").select("id,sender_id,body,attachment_path,attachment_type,created_at").eq("conversation_id",activeChatId).order("created_at",{ascending:true}).limit(150);
    if(error){box.textContent="تعذر تحميل الرسائل: "+error.message;return;}
    const incoming=(rows||[]).filter(m=>m.sender_id!==currentUser.id);
    if(incoming.length){
      const incomingIds=incoming.map(m=>m.id);
      const {data:existingReads}=await sb.from("mme_message_reads").select("message_id").eq("user_id",currentUser.id).in("message_id",incomingIds);
      const seen=new Set((existingReads||[]).map(r=>r.message_id));
      const unread=incomingIds.filter(id=>!seen.has(id));
      if(unread.length) await sb.from("mme_message_reads").insert(unread.map(message_id=>({message_id,user_id:currentUser.id})));
    }
    const ownIds=(rows||[]).filter(m=>m.sender_id===currentUser.id).map(m=>m.id);
    let readCounts={};
    if(ownIds.length){
      const {data:receipts}=await sb.from("mme_message_reads").select("message_id,user_id").in("message_id",ownIds);
      (receipts||[]).forEach(r=>{if(r.user_id!==currentUser.id)readCounts[r.message_id]=(readCounts[r.message_id]||0)+1;});
    }
    const {data:people}=await sb.from("mme_profiles").select("user_id,full_name").eq("company_id",companyId);
    const names=new Map((people||[]).map(p=>[p.user_id,p.full_name||"موظف"]));
    const parts=[];
    for(const m of rows||[]){
      let attachment="";
      if(m.attachment_path){
        const {data:signed}=await sb.storage.from("mme-chat-files").createSignedUrl(m.attachment_path,3600);
        if(signed&&signed.signedUrl){
          if((m.attachment_type||"").startsWith("image/"))attachment='<img src="'+signed.signedUrl+'" alt="صورة مرفقة" style="max-width:100%;max-height:220px;border-radius:9px;display:block;margin-top:6px">';
          else attachment='<audio controls preload="none" src="'+signed.signedUrl+'" style="max-width:100%;width:220px;margin-top:6px"></audio>';
        }else attachment='<div class="muted">تعذر تحميل المرفق</div>';
      }
      const own=m.sender_id===currentUser.id;
      const receipt=own?(readCounts[m.id]?"✓✓ تمت القراءة"+(readCounts[m.id]>1?" من "+readCounts[m.id]:""):"✓ تم الإرسال"):"";
      parts.push('<div style="max-width:88%;margin:7px '+(own?'auto 7px 0':'7px auto 7px 0')+';padding:9px 11px;border-radius:12px;background:'+(own?'#e5f2f5':'#fff')+';border:1px solid #e1e8f0"><div class="muted">'+chatEscape(own?"أنت":names.get(m.sender_id)||"موظف")+' · '+new Date(m.created_at).toLocaleString("ar")+'</div>'+(m.body?'<div style="white-space:pre-wrap;overflow-wrap:anywhere">'+chatEscape(m.body)+'</div>':'')+attachment+(own?'<div class="muted" style="text-align:left;margin-top:5px">'+receipt+'</div>':'')+'</div>');
    }
    box.innerHTML=parts.join("")||'<div class="empty">لا توجد رسائل. ابدأ المحادثة الآن.</div>';
    box.scrollTop=box.scrollHeight;
  }
  async function sendChatText(){
    const input=byId("mmeChatText"),body=input&&input.value.trim();if(!body||!activeChatId)return;
    input.value="";
    const {data:sentMessage,error}=await sb.from("mme_messages").insert({conversation_id:activeChatId,company_id:companyId,sender_id:currentUser.id,body}).select("id").single();
    if(error){alert("تعذر إرسال الرسالة: "+error.message);input.value=body;return;}
    await notifyChatMessage(sentMessage.id);
    await loadChatMessages();
  }
  async function sendChatAttachment(file,kind){
    if(!activeChatId||!file)return;
    const allowed=kind==="image"?/^image\/(jpeg|png|webp|gif)$/.test(file.type):/^audio\/(webm|ogg|mp4|mpeg|wav|aac)/.test(file.type);
    if(!allowed||file.size>15*1024*1024){alert("نوع الملف غير مدعوم أو حجمه أكبر من 15 ميجابايت.");return;}
    const status=byId("mmeVoiceStatus");if(status)status.textContent="جارٍ رفع المرفق...";
    const safeName=file.name?file.name.replace(/[^a-zA-Z0-9._-]/g,"_"):(kind==="image"?"image":"voice.webm");
    const path=companyId+"/"+activeChatId+"/"+currentUser.id+"/"+Date.now()+"-"+safeName;
    const {error:uploadError}=await sb.storage.from("mme-chat-files").upload(path,file,{upsert:false,contentType:file.type});
    if(uploadError){if(status)status.textContent="";alert("تعذر رفع المرفق: "+uploadError.message);return;}
    const {data:sentMessage,error}=await sb.from("mme_messages").insert({conversation_id:activeChatId,company_id:companyId,sender_id:currentUser.id,body:"",attachment_path:path,attachment_type:file.type}).select("id").single();
    if(error){if(status)status.textContent="";alert("تم رفع الملف لكن تعذر إرسال الرسالة: "+error.message);return;}
    await notifyChatMessage(sentMessage.id);
    if(status)status.textContent="";
    await loadChatMessages();
  }
  async function toggleVoiceRecording(){
    const button=byId("mmeRecordVoice"),status=byId("mmeVoiceStatus");
    if(mediaRecorder&&mediaRecorder.state==="recording"){mediaRecorder.stop();button.textContent="🎙️ تسجيل صوتي";return;}
    if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia||!window.MediaRecorder){alert("تسجيل الصوت غير مدعوم في هذا المتصفح. يمكنك إرسال ملف صوتي من زر المرفقات في تحديث لاحق.");return;}
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:true});
      const mime=["audio/webm;codecs=opus","audio/ogg;codecs=opus","audio/mp4"].find(t=>MediaRecorder.isTypeSupported(t));
      mediaRecorder=new MediaRecorder(stream,mime?{mimeType:mime}:{});
      audioChunks=[];
      mediaRecorder.ondataavailable=e=>{if(e.data&&e.data.size)audioChunks.push(e.data);};
      mediaRecorder.onstop=async()=>{
        const blob=new Blob(audioChunks,{type:mediaRecorder.mimeType||"audio/webm"});
        stream.getTracks().forEach(t=>t.stop());
        await sendChatAttachment(new File([blob],"voice-"+Date.now()+".webm",{type:blob.type}),"audio");
        if(status)status.textContent="";
      };
      mediaRecorder.start();button.textContent="⏹ إيقاف التسجيل";if(status)status.textContent="جارٍ التسجيل...";
    }catch(err){alert("لم يتم السماح باستخدام الميكروفون: "+(err.message||""));if(status)status.textContent="";}
  }
  async function manageChatMembers(){
    if(!activeChatMeta||!isOwner())return;
    const {data:people}=await sb.from("mme_profiles").select("user_id,full_name").eq("company_id",companyId);
    const {data:members}=await sb.from("mme_conversation_members").select("user_id").eq("conversation_id",activeChatId);
    const current=new Set((members||[]).map(m=>m.user_id));
    const menu=(people||[]).map((p,i)=>(i+1)+". "+(p.full_name||"موظف")+(current.has(p.user_id)?" [مضاف]":"")).join("\n");
    const answer=prompt("أدخل أرقام الأعضاء المطلوب إبقاؤهم/إضافتهم مفصولة بفواصل. أنت ستبقى عضواً دائماً.\n"+menu,(people||[]).filter(p=>current.has(p.user_id)).map(p=>(people||[]).indexOf(p)+1).join(","));
    if(answer===null)return;
    const desired=new Set(answer.split(",").map(x=>(people||[])[Number(x.trim())-1]).filter(Boolean).map(p=>p.user_id));desired.add(currentUser.id);
    const add=[...desired].filter(id=>!current.has(id)),remove=[...current].filter(id=>!desired.has(id));
    if(add.length){const {error}=await sb.from("mme_conversation_members").insert(add.map(user_id=>({conversation_id:activeChatId,user_id,added_by:currentUser.id})));if(error){alert("تعذر إضافة الأعضاء: "+error.message);return;}}
    for(const user_id of remove){const {error}=await sb.from("mme_conversation_members").delete().eq("conversation_id",activeChatId).eq("user_id",user_id);if(error){alert("تعذر حذف عضو: "+error.message);return;}}
    await loadChatList();await openChat(activeChatId);
  }

  function employeesPage(el){
    el.innerHTML='<div class="hint">قائمة الموظفين المرتبطين بمنشأتك سحابياً. يظهر هنا كل حساب أكمل التسجيل وربط رمز الدعوة.</div><div class="panel"><div class="row"><b>الموظفون المسجلون</b><button class="light" id="mmeRefreshEmployees">تحديث القائمة</button></div><div id="mmeEmployeeSummary" class="muted">جارٍ تحميل الموظفين...</div><div id="mmeEmployeeList"></div></div><div class="panel"><b>إضافة موظف جديد</b><p class="muted">أنشئ رمز دعوة وأرسله للموظف ليكمل التسجيل من جواله.</p><button class="gold" id="mmeMakeInvite">إنشاء رمز دعوة موظف</button><div id="mmeInviteResult" class="panel hidden"></div><p class="muted">رمز الدعوة صالح لمدة 7 أيام ويستخدم مرة واحدة.</p></div>';
    async function loadEmployees(){
      const summary=byId("mmeEmployeeSummary"),list=byId("mmeEmployeeList");
      summary.textContent="جارٍ تحميل الموظفين...";
      list.innerHTML="";
      const {data,error}=await sb.from("mme_profiles").select("user_id,full_name,role,created_at").eq("company_id",companyId).order("created_at",{ascending:true});
      if(error){summary.textContent="تعذر تحميل القائمة: "+error.message;return;}
      const people=data||[];
      summary.textContent="إجمالي الحسابات المرتبطة: "+people.length;
      if(!people.length){list.innerHTML='<div class="empty">لا يوجد موظفون مرتبطون حالياً. أنشئ دعوة للموظف الأول.</div>';return;}
      list.innerHTML=people.map((p,i)=>'<div class="row"><div style="min-width:0;flex:1"><b>'+(i+1)+'. '+escapeText(p.full_name||"بدون اسم")+'</b><div class="muted">'+(p.role==="owner"?"مدير المنشأة":"موظف")+' · '+(p.created_at?new Date(p.created_at).toLocaleDateString("ar"): "تاريخ التسجيل غير متوفر")+'</div></div><span style="white-space:nowrap;color:#18734b;font-size:12px;font-weight:700">مرتبط ✓</span></div>').join("");
    }
    byId("mmeRefreshEmployees").onclick=loadEmployees;
    byId("mmeMakeInvite").onclick=async()=>{
      const {data,error}=await sb.rpc("mme_create_employee_invite");
      const box=byId("mmeInviteResult");box.classList.remove("hidden");
      if(error){box.textContent="تعذر إنشاء الدعوة: "+error.message;return;}
      box.innerHTML="<b>رمز دعوة الموظف</b><p style='word-break:break-all'>"+escapeText(data)+"</p><button class='light' id='mmeCopyInvite'>نسخ الرمز</button>";
      byId("mmeCopyInvite").onclick=()=>navigator.clipboard.writeText(data).then(()=>alert("تم نسخ رمز الدعوة"));
    };
    loadEmployees();
  }
  document.addEventListener("change",async e=>{
    if(e.target.id!=="mmeProductImage")return;
    const file=e.target.files&&e.target.files[0];if(!file||!companyId)return;
    if(!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>5*1024*1024){alert("اختر صورة JPG أو PNG أو WEBP بحجم أقل من 5 ميجابايت.");return;}
    const path=companyId+"/"+Date.now()+"-"+file.name.replace(/[^a-zA-Z0-9._-]/g,"_");
    const {error}=await sb.storage.from("mme-product-images").upload(path,file,{upsert:true,contentType:file.type});
    if(error){alert("تعذر رفع الصورة: "+error.message);return;}
    const {data}=sb.storage.from("mme-product-images").getPublicUrl(path);
    const field=byId("mmeImageUrl");if(field)field.value=data.publicUrl;
    alert("تم رفع صورة الصنف بنجاح. اضغط حفظ الصنف لإضافتها.");
  });
  // Secure server-side SMS dispatch. Provider credentials never enter the APK.
  window.mmeSendSms = async (payload) => {
    const { data, error } = await sb.functions.invoke("mme-send-sms", { body: payload });
    if (error) throw new Error(error.message || "تعذر الاتصال بخدمة الرسائل.");
    if (data && data.error) throw new Error(data.error);
    return data;
  };
  // Native Android Firebase Messaging passes the device token through this bridge.
  window.mmeRegisterFcmToken = async (token) => {
    if(!token) return {ok:false};
    const {data,error}=await sb.functions.invoke("mme-register-device",{body:{token}});
    if(error) throw new Error(error.message||"تعذر تسجيل إشعارات هذا الجهاز.");
    if(data&&data.error) throw new Error(data.error);
    return data;
  };
  window.mmeRegisterCurrentDevice = async () => {
    try {
      if (!cloudReady || !currentUser || !window.MMEFirebase || !window.MMEFirebase.getToken) return;
      const token = window.MMEFirebase.getToken();
      if (token) await window.mmeRegisterFcmToken(token);
    } catch (e) { console.warn("MME device registration:", e.message || e); }
  };
  const authInit=async()=>{const {data}=await sb.auth.getSession();if(data.session){await finishAuth(data.session);await window.mmeRegisterCurrentDevice();}else loginView();};
  authInit();
})();
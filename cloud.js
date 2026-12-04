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
    showGate('<div class="gate-card"><h2>إنشاء حساب MME</h2><p>لإنشاء حساب المدير الأول اترك رمز الدعوة فارغاً واكتب اسم المنشأة. الموظف يدخل رمز الدعوة الذي أنشأه المدير.</p><label>الاسم الكامل</label><input id="mmeName" autocomplete="name" placeholder="اسم الموظف"><label>البريد الإلكتروني</label><input id="mmeEmail" type="email" autocomplete="email"><label>كلمة المرور (8 أحرف على الأقل)</label><input id="mmePassword" type="password" autocomplete="new-password"><label>اسم المنشأة (للمدير الأول فقط)</label><input id="mmeCompany" placeholder="MME Medical Engineering"><label>رمز دعوة الموظف (اتركه فارغاً للمدير الأول)</label><input id="mmeInvite" placeholder="رمز الدعوة"><button id="mmeSignup">إنشاء الحساب</button><button class="gate-alt" id="mmeBackLogin">العودة لتسجيل الدخول</button><div class="gate-error" id="mmeGateError">'+escapeText(error)+'</div></div>');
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
    cloudReady=true;hideGate();dashboard();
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
    if(invite){await finishSetup(invite,"");authLoading=false;return;}
    await loadCompany();
    authLoading=false;
  }
  sb.auth.onAuthStateChange((event,session)=>{
    if(session){setTimeout(()=>finishAuth(session),0);}
    else {currentUser=null;companyId=null;cloudReady=false;if(channel){sb.removeChannel(channel);channel=null;}loginView();}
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
  const originalGo=window.go;
  window.go=function(page){
    if(page==="employees"){employeesPage(byId("body"));byId("home").classList.add("hidden");byId("work").classList.remove("hidden");byId("heading").textContent="حسابات الموظفين";return;}
    return originalGo(page);
  };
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
  const authInit=async()=>{const {data}=await sb.auth.getSession();if(data.session)await finishAuth(data.session);else loginView();};
  authInit();
})();
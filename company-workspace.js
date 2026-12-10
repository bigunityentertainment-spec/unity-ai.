/* UNITY AI company workspace — staged on the licensing development branch only. */
(() => {
  'use strict';
  const SUPABASE_URL = 'https://kftfqqswyemqypbzokjc.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_t8_nIdJ1Nn10MBo1nbvt-A_ZbFi27hQ';
  const ONBOARDING_URL = SUPABASE_URL + '/functions/v1/company-onboarding';
  let client = null;
  let companies = [];
  let selectedCompany = null;
  let currentUserId = null;
  let busy = false;
  const companyChats = {};

  const css = `
  #unityCompanyButton{border-top:1px solid var(--line);margin-top:4px;padding-top:12px}
  #unityCompanyPanel{position:fixed;inset:0;z-index:10040;background:var(--bg);color:var(--text);display:none;overflow:auto;padding:calc(18px + env(safe-area-inset-top)) 16px calc(28px + env(safe-area-inset-bottom))}
  #unityCompanyPanel.open{display:block}
  #unityCompanyPanel .uc-wrap{width:min(860px,100%);margin:0 auto}
  #unityCompanyPanel .uc-head{display:flex;align-items:center;gap:12px;border-bottom:1px solid var(--line);padding:4px 0 18px;margin-bottom:20px}
  #unityCompanyPanel h2{font-size:21px;margin:0;flex:1}
  #unityCompanyPanel h3{font-size:16px;margin:0 0 10px}
  #unityCompanyPanel p{color:var(--muted);font-size:13px;line-height:1.55}
  #unityCompanyPanel .uc-card{border:1px solid var(--line);background:var(--panel);border-radius:16px;padding:16px;margin:12px 0}
  #unityCompanyPanel .uc-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
  #unityCompanyPanel label{display:block;font-size:12px;color:var(--muted);margin:10px 0 6px}
  #unityCompanyPanel input,#unityCompanyPanel select,#unityCompanyPanel textarea{width:100%;border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);padding:11px;font:inherit;font-size:14px}
  #unityCompanyPanel textarea{min-height:100px;resize:vertical}
  #unityCompanyPanel button{border:1px solid var(--line);border-radius:10px;background:var(--bg);color:var(--text);padding:10px 13px;font:inherit;font-size:13px}
  #unityCompanyPanel button.uc-primary{background:var(--gold);border-color:var(--gold);color:#171717;font-weight:700}
  #unityCompanyPanel button:disabled{opacity:.5}
  #unityCompanyPanel .uc-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
  #unityCompanyPanel .uc-row>*{min-width:0}
  #unityCompanyPanel .uc-muted{color:var(--muted);font-size:12px}
  #unityCompanyPanel .uc-pill{display:inline-block;border:1px solid var(--line);border-radius:30px;padding:4px 9px;font-size:11px;color:var(--muted)}
  #unityCompanyPanel .uc-list{display:grid;gap:8px}
  #unityCompanyPanel .uc-company{width:100%;text-align:left;display:flex;align-items:center;gap:10px}
  #unityCompanyPanel .uc-company strong{display:block;font-size:14px}
  #unityCompanyPanel .uc-company small{display:block;color:var(--muted);margin-top:4px}
  #unityCompanyPanel .uc-status{margin-left:auto}
  #unityCompanyPanel .uc-empty{padding:18px;text-align:center;border:1px dashed var(--line);border-radius:12px;color:var(--muted);font-size:13px}
  #unityCompanyPanel .uc-notice{padding:11px 13px;border-radius:10px;background:var(--panel2);font-size:12px;line-height:1.5;margin:10px 0}
  #unityCompanyPanel .uc-danger{color:#b45309}
  #unityCompanyPanel .uc-knowledge{border-top:1px solid var(--line);padding:10px 0}
  #unityCompanyPanel .uc-company-chat-log{display:flex;flex-direction:column;gap:8px;max-height:360px;overflow:auto;padding:8px 0}
  #unityCompanyPanel .uc-chat-line{display:flex;flex-direction:column;gap:3px;max-width:90%}
  #unityCompanyPanel .uc-chat-line.user{align-self:flex-end;align-items:flex-end}
  #unityCompanyPanel .uc-chat-line.assistant{align-self:flex-start}
  #unityCompanyPanel .uc-chat-label{font-size:10px;color:var(--muted)}
  #unityCompanyPanel .uc-chat-bubble{padding:10px 12px;border-radius:12px;background:var(--panel2);font-size:13px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere}
  #unityCompanyPanel .uc-chat-line.user .uc-chat-bubble{background:var(--bg);border:1px solid var(--line)}

  @media(max-width:600px){#unityCompanyPanel .uc-grid{grid-template-columns:1fr}#unityCompanyPanel{padding-left:13px;padding-right:13px}}
  `;
  const style = document.createElement('style');
  style.textContent = css;
  document.head.appendChild(style);

  function el(tag, attrs = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (key === 'class') node.className = value;
      else if (key === 'text') node.textContent = value;
      else if (key === 'html') node.innerHTML = value;
      else if (key.startsWith('on') && typeof value === 'function') node.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value !== null && value !== undefined) node.setAttribute(key, value);
    });
    (Array.isArray(children) ? children : [children]).filter(Boolean).forEach(child => node.append(child));
    return node;
  }
  function safe(value) { return String(value ?? ''); }
  function statusLabel(value) { return safe(value || 'pending').replaceAll('_',' '); }
  function toast(message) {
    const target = document.getElementById('toast');
    if (target) { target.textContent = message; target.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => target.classList.remove('show'), 3200); }
    else alert(message);
  }
  async function session() {
    if (!client) throw new Error('UNITY AI connection is not ready. Reload and try again.');
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    if (!data.session?.access_token) throw new Error('Please sign in to UNITY AI first.');
    return data.session;
  }
  function openPanel() {
    const panel = document.getElementById('unityCompanyPanel');
    panel.classList.add('open');
    document.body.style.overflow = 'hidden';
    loadCompanies();
  }
  function closePanel() {
    document.getElementById('unityCompanyPanel').classList.remove('open');
    document.body.style.overflow = '';
  }
  function renderShell() {
    if (document.getElementById('unityCompanyPanel')) return;
    const sidebar = document.querySelector('.side-bottom');
    if (sidebar && !document.getElementById('unityCompanyButton')) {
      const button = el('button', { id:'unityCompanyButton', class:'side-action', type:'button', onclick:openPanel }, [
        el('span',{class:'account-symbol',text:'▦'}),
        el('span',{text:'Company workspace'})
      ]);
      const upgrade = document.getElementById('subscriptionButton');
      if (upgrade) upgrade.insertAdjacentElement('afterend', button);
      else sidebar.prepend(button);
    }
    const panel = el('section',{id:'unityCompanyPanel','aria-label':'Company workspace'});
    const wrap = el('div',{class:'uc-wrap'});
    const head = el('header',{class:'uc-head'},[
      el('button',{type:'button',text:'←', 'aria-label':'Back to UNITY AI',onclick:closePanel}),
      el('h2',{text:'Company workspace'}),
      el('button',{type:'button',text:'Refresh',onclick:loadCompanies})
    ]);
    const body = el('div',{id:'unityCompanyContent'});
    wrap.append(head,body);panel.append(wrap);document.body.append(panel);
  }
  function showMessage(message, isError = false) {
    const node = document.getElementById('ucMessage');
    if (!node) return;
    node.textContent = message;
    node.className = 'uc-notice' + (isError ? ' uc-danger' : '');
    node.hidden = false;
  }
  function renderOverview() {
    const root = document.getElementById('unityCompanyContent');
    root.replaceChildren();
    root.append(el('div',{class:'uc-notice',text:'Manage company profiles that will use UNITY AI. You can register either UNITY AI branded licensing or a white-label workspace. Registration does not activate a paid license; BIG UNITY ENTERTAINMENT reviews and assigns licenses separately.'}));
    root.append(el('div',{class:'uc-row'},[
      el('h3',{text:'Your companies'}),
      el('span',{class:'uc-muted',text:companies.length+' registered'})
    ]));
    const list = el('div',{class:'uc-list'});
    if (!companies.length) list.append(el('div',{class:'uc-empty',text:'No company workspace yet. Register your first company below.'}));
    companies.forEach(company => {
      const memberRole = company.company_members?.find(member=>member.user_id===currentUserId)?.role || 'member';
      list.append(el('button',{type:'button',class:'uc-company',onclick:()=>selectCompany(company.id)},[
        el('span',{class:'account-symbol',text:company.licensing_mode==='white_label'?'W':'U'}),
        el('span',{},[
          el('strong',{text:company.name}),
          el('small',{text:(company.licensing_mode==='white_label'?'White-label':'UNITY AI branded')+' · '+memberRole})
        ]),
        el('span',{class:'uc-pill uc-status',text:statusLabel(company.status)})
      ]));
    });
    root.append(list);
    const card = el('form',{class:'uc-card',id:'ucRegisterForm'});
    card.append(el('h3',{text:'Register a company'}));
    card.append(el('p',{text:'Start with your company name and preferred licensing model. The company will remain pending until its license is approved.'}));
    const grid = el('div',{class:'uc-grid'});
    const nameWrap=el('div');
    nameWrap.append(el('label',{for:'ucCompanyName',text:'Company name'}),el('input',{id:'ucCompanyName',name:'name',required:'required',maxlength:'120',placeholder:'Example Company Ltd'}));
    const modeWrap=el('div');
    const mode=el('select',{id:'ucMode',name:'licensing_mode'},[
      el('option',{value:'branded',text:'UNITY AI branded'}),
      el('option',{value:'white_label',text:'White-label'})
    ]);
    modeWrap.append(el('label',{for:'ucMode',text:'Licensing model'}),mode);
    const slugWrap=el('div');
    slugWrap.append(el('label',{for:'ucCompanySlug',text:'Company web address (optional)'}),el('input',{id:'ucCompanySlug',name:'slug',maxlength:'60',placeholder:'example-company',pattern:'[a-zA-Z0-9-]+'}));
    grid.append(nameWrap,modeWrap,slugWrap);
    card.append(grid);
    card.append(el('div',{class:'uc-notice',text:'UNITY AI branded: your company uses UNITY AI branding. White-label: custom company branding is configured after commercial approval.'}));
    const actions=el('div',{class:'uc-row'},[el('button',{type:'submit',class:'uc-primary',text:'Register company'})]);
    card.append(actions);
    card.addEventListener('submit',registerCompany);
    root.append(card);
    root.append(el('div',{id:'ucMessage',class:'uc-notice',hidden:'hidden','role':'status','aria-live':'polite'}));
  }
  async function loadCompanies() {
    const root=document.getElementById('unityCompanyContent');
    if (!root) return;
    if (!client) { root.textContent='UNITY AI authentication is not available. Reload the app.'; return; }
    root.replaceChildren(el('div',{class:'uc-empty',text:'Loading company workspaces…'}));
    try {
      const activeSession=await session();
      currentUserId=activeSession.user.id;
      const {data,error}=await client.from('companies')
        .select('id,name,slug,licensing_mode,status,created_at,assistant_name,assistant_instructions,primary_color,secondary_color,logo_url,billing_country_code,billing_address,billing_city,preferred_currency,preferred_language,time_zone,company_phone,contact_email,website_url,company_members(user_id,role)')
        .order('created_at',{ascending:false});
      if(error) throw error;
      companies=data||[];
      selectedCompany=null;
      renderOverview();
    } catch(error) {
      root.replaceChildren(el('div',{class:'uc-notice uc-danger',text:error.message||'Could not load company workspaces.'}));
      root.append(el('button',{type:'button',text:'Try again',onclick:loadCompanies}));
    }
  }
  async function registerCompany(event) {
    event.preventDefault();
    if(busy)return;
    const form=event.currentTarget;
    const name=form.elements.name.value.trim();
    const licensing_mode=form.elements.licensing_mode.value;
    const slug=form.elements.slug.value.trim();
    if(name.length<2){toast('Enter a company name.');return;}
    const button=form.querySelector('button[type=submit]');
    busy=true;button.disabled=true;button.textContent='Registering…';
    try {
      const current=await session();
      const response=await fetch(ONBOARDING_URL,{
        method:'POST',
        headers:{'Authorization':'Bearer '+current.access_token,'apikey':SUPABASE_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({name,slug:slug||undefined,licensing_mode})
      });
      const result=await response.json().catch(()=>({}));
      if(!response.ok)throw new Error(result.error||'Company registration failed.');
      toast('Company registered and awaiting license approval.');
      await loadCompanies();
    } catch(error) {
      showMessage(error.message||'Could not register the company.',true);
      button.disabled=false;button.textContent='Register company';
    } finally {busy=false;}
  }
  async function selectCompany(id) {
    selectedCompany=companies.find(item=>item.id===id);
    if(!selectedCompany)return;
    const root=document.getElementById('unityCompanyContent');
    root.replaceChildren();
    const back=el('button',{type:'button',text:'← All companies',onclick:renderOverview});
    root.append(back);
    root.append(el('div',{class:'uc-card'},[
      el('div',{class:'uc-row'},[
        el('h3',{text:selectedCompany.name}),
        el('span',{class:'uc-pill',text:statusLabel(selectedCompany.status)})
      ]),
      el('p',{text:(selectedCompany.licensing_mode==='white_label'?'White-label license':'UNITY AI branded license')+' · Company URL: '+selectedCompany.slug}),
      el('div',{class:'uc-notice',text:selectedCompany.status==='active'?'This company has an active license. Usage and AI access depend on the assigned license limits.':'This company is registered but its license is not active yet. Contact BIG UNITY ENTERTAINMENT for commercial approval and license activation.'})
    ]));
    const brand=el('section',{class:'uc-card'});
    brand.append(el('h3',{text:'Company assistant and branding'}));
    brand.append(el('p',{text:'Set the assistant identity and basic brand colors. White-label logos and custom domains require a separate approved setup.'}));
    const brandForm=el('form',{id:'ucBrandForm'});
    const brandGrid=el('div',{class:'uc-grid'});
    const assistantWrap=el('div');
    assistantWrap.append(el('label',{for:'ucAssistantName',text:'Assistant name'}),el('input',{id:'ucAssistantName',name:'assistant_name',maxlength:'80',value:selectedCompany.assistant_name||'UNITY AI'}));
    const colorWrap=el('div');
    colorWrap.append(el('label',{for:'ucPrimaryColor',text:'Primary brand color'}),el('input',{id:'ucPrimaryColor',name:'primary_color',type:'text',maxlength:'7',value:selectedCompany.primary_color||'#111827',placeholder:'#111827'}));
    const secondaryWrap=el('div');
    secondaryWrap.append(el('label',{for:'ucSecondaryColor',text:'Secondary brand color'}),el('input',{id:'ucSecondaryColor',name:'secondary_color',type:'text',maxlength:'7',value:selectedCompany.secondary_color||'#c5a45a',placeholder:'#c5a45a'}));
    const logoWrap=el('div');
    logoWrap.append(el('label',{for:'ucLogoUrl',text:'Logo image URL (optional)'}),el('input',{id:'ucLogoUrl',name:'logo_url',type:'url',maxlength:'1000',value:selectedCompany.logo_url||'',placeholder:'https://…'}));
    brandGrid.append(assistantWrap,colorWrap,secondaryWrap,logoWrap);
    brandForm.append(brandGrid);
    brandForm.append(el('label',{for:'ucAssistantInstructions',text:'Company assistant instructions'}),el('textarea',{id:'ucAssistantInstructions',name:'assistant_instructions',maxlength:'12000',placeholder:'Describe the company, its services, preferred tone and response rules.'},[]));
    brandForm.querySelector('#ucAssistantInstructions').value=selectedCompany.assistant_instructions||'';
    brandForm.append(el('div',{class:'uc-row'},[el('button',{type:'submit',class:'uc-primary',text:'Save branding settings'})]));
    brandForm.addEventListener('submit',saveBranding);
    brand.append(brandForm);
    root.append(brand);
    const globalCard=el('section',{class:'uc-card'});
    globalCard.append(el('h3',{text:'Global company profile'}));
    globalCard.append(el('p',{text:'Set the company billing country, preferred currency, language and time zone. Currency is a billing preference; it does not mean a payment provider is connected.'}));
    const globalForm=el('form',{id:'ucGlobalProfileForm'});
    const globalGrid=el('div',{class:'uc-grid'});
    const profileFields=[
      ['billing_country_code','Billing country code','text',selectedCompany.billing_country_code||'KE','2-letter code, e.g. KE'],
      ['billing_city','Billing city','text',selectedCompany.billing_city||'','City'],
      ['preferred_currency','Preferred currency','text',selectedCompany.preferred_currency||'KES','3-letter code, e.g. KES, USD, GBP'],
      ['preferred_language','Preferred language','text',selectedCompany.preferred_language||'en','e.g. en, sw, en-GB'],
      ['time_zone','Time zone','text',selectedCompany.time_zone||'Africa/Nairobi','e.g. Africa/Nairobi'],
      ['company_phone','Company phone','tel',selectedCompany.company_phone||'','International format, e.g. +254…'],
      ['contact_email','Company contact email','email',selectedCompany.contact_email||'','Business email'],
      ['website_url','Company website','url',selectedCompany.website_url||'','https://…']
    ];
    profileFields.forEach(([name,label,type,value,placeholder])=>{
      const wrap=el('div');
      wrap.append(el('label',{text:label}),el('input',{name,type,value,placeholder,maxlength:'250'}));
      globalGrid.append(wrap);
    });
    const addressWrap=el('div');
    addressWrap.append(el('label',{text:'Billing address'}),el('textarea',{name:'billing_address',maxlength:'500',placeholder:'Street and billing address'},[]));
    addressWrap.querySelector('textarea').value=selectedCompany.billing_address||'';
    globalForm.append(globalGrid,addressWrap,el('div',{class:'uc-row'},[el('button',{type:'submit',class:'uc-primary',text:'Save global profile'})]));
    globalForm.addEventListener('submit',saveGlobalProfile);
    globalCard.append(globalForm);root.append(globalCard);
    const licenseCard=el('section',{class:'uc-card'});
    licenseCard.append(el('h3',{text:'License and usage'}));
    licenseCard.append(el('div',{id:'ucLicenseSummary',class:'uc-empty',text:'Loading license details…'}));
    root.append(licenseCard);
    const chatCard=el('section',{class:'uc-card'});
    chatCard.append(el('h3',{text:(selectedCompany.assistant_name||'UNITY AI')+' · Company assistant'}));
    chatCard.append(el('p',{text:'This assistant uses this company workspace and its saved knowledge. Chat history is stored on this device only in this first release.'}));
    const chatLog=el('div',{id:'ucCompanyChatLog',class:'uc-company-chat-log'});
    chatCard.append(chatLog);
    const chatForm=el('form',{id:'ucCompanyChatForm'});
    chatForm.append(el('label',{for:'ucCompanyChatPrompt',text:'Ask the company assistant'}));
    chatForm.append(el('textarea',{id:'ucCompanyChatPrompt',name:'prompt',required:'required',maxlength:'6000',placeholder:'Type a question about this company…'}));
    chatForm.append(el('div',{class:'uc-row'},[el('button',{type:'submit',class:'uc-primary',text:'Send message'})]));
    chatForm.addEventListener('submit',sendCompanyChat);
    chatCard.append(chatForm);
    root.append(chatCard);
    renderCompanyChat(id);
    const knowledge=el('section',{class:'uc-card'});
    knowledge.append(el('h3',{text:'Company knowledge and FAQs'}));
    knowledge.append(el('p',{text:'Add approved company information that can later be used to tailor the company assistant. Keep private customer data and passwords out of this section.'}));
    const form=el('form',{id:'ucKnowledgeForm'});
    form.append(el('label',{for:'ucKnowledgeTitle',text:'Title'}),el('input',{id:'ucKnowledgeTitle',name:'title',required:'required',maxlength:'200',placeholder:'Opening hours, services, support policy…'}));
    form.append(el('label',{for:'ucKnowledgeContent',text:'Information'}),el('textarea',{id:'ucKnowledgeContent',name:'content',required:'required',maxlength:'200000',placeholder:'Write the information the company assistant should know.'}));
    form.append(el('div',{class:'uc-row'},[el('button',{type:'submit',class:'uc-primary',text:'Save company information'})]));
    form.addEventListener('submit',saveKnowledge);
    knowledge.append(form);
    const entries=el('div',{id:'ucKnowledgeList',class:'uc-knowledge-list'},[el('div',{class:'uc-empty',text:'Loading company knowledge…'})]);
    knowledge.append(entries);root.append(knowledge);
    const members=el('section',{class:'uc-card'});
    members.append(el('h3',{text:'Company members'}));
    const memberList=el('div',{id:'ucMemberList',class:'uc-list'},[el('div',{class:'uc-empty',text:'Loading members…'})]);
    members.append(memberList);
    members.append(el('p',{class:'uc-muted',text:'Member invitations and role changes are managed by an authorized administrator and will be enabled in a later secured rollout.'}));
    root.append(members);
    await Promise.all([loadKnowledge(id),loadMembers(id),loadLicenseSummary(id)]);
  }
  function companyChatKey(id){return 'unity_ai_company_chat_v1_'+id;}
  function getCompanyChat(id){
    if(companyChats[id])return companyChats[id];
    try{const saved=JSON.parse(localStorage.getItem(companyChatKey(id))||'[]');companyChats[id]=Array.isArray(saved)?saved:[];}
    catch{companyChats[id]=[];}
    return companyChats[id];
  }
  function renderCompanyChat(id){
    const log=document.getElementById('ucCompanyChatLog');if(!log)return;
    log.replaceChildren();
    const messages=getCompanyChat(id);
    if(!messages.length)log.append(el('div',{class:'uc-empty',text:'Start a conversation with your company assistant.'}));
    messages.forEach(message=>{
      const line=el('div',{class:'uc-chat-line '+(message.role==='user'?'user':'assistant')});
      line.append(el('span',{class:'uc-chat-label',text:message.role==='user'?'You':(selectedCompany?.assistant_name||'Company assistant')}));
      line.append(el('div',{class:'uc-chat-bubble',text:message.content}));
      log.append(line);
    });
    log.scrollTop=log.scrollHeight;
  }
  async function sendCompanyChat(event){
    event.preventDefault();
    const form=event.currentTarget;
    const prompt=form.elements.prompt.value.trim();
    if(!prompt||busy||!selectedCompany)return;
    const button=form.querySelector('button[type=submit]');
    const log=document.getElementById('ucCompanyChatLog');
    const history=getCompanyChat(selectedCompany.id);
    history.push({role:'user',content:prompt});
    companyChats[selectedCompany.id]=history.slice(-20);
    try{localStorage.setItem(companyChatKey(selectedCompany.id),JSON.stringify(companyChats[selectedCompany.id]));}catch{}
    form.reset();renderCompanyChat(selectedCompany.id);
    busy=true;button.disabled=true;button.textContent='Thinking…';
    const pending=el('div',{class:'uc-chat-line assistant'},[
      el('span',{class:'uc-chat-label',text:selectedCompany.assistant_name||'Company assistant'}),
      el('div',{class:'uc-chat-bubble',text:'Thinking…'})
    ]);
    log.append(pending);log.scrollTop=log.scrollHeight;
    try{
      const current=await session();
      const response=await fetch(SUPABASE_URL+'/functions/v1/company-ai',{
        method:'POST',
        headers:{'Authorization':'Bearer '+current.access_token,'apikey':SUPABASE_KEY,'Content-Type':'application/json'},
        body:JSON.stringify({company_id:selectedCompany.id,messages:companyChats[selectedCompany.id]})
      });
      const result=await response.json().catch(()=>({}));
      pending.remove();
      if(!response.ok)throw new Error(result.error||'The company assistant could not respond.');
      companyChats[selectedCompany.id].push({role:'model',content:String(result.reply||'')});
      companyChats[selectedCompany.id]=companyChats[selectedCompany.id].slice(-20);
      try{localStorage.setItem(companyChatKey(selectedCompany.id),JSON.stringify(companyChats[selectedCompany.id]));}catch{}
      renderCompanyChat(selectedCompany.id);
      if(result.usage)toast('Company messages used: '+result.usage.used+' of '+result.usage.limit);
    }catch(error){
      pending.remove();
      toast(error.message||'The company assistant is temporarily unavailable.');
      renderCompanyChat(selectedCompany.id);
    }finally{busy=false;button.disabled=false;button.textContent='Send message';}
  }
  async function saveGlobalProfile(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const value=name=>form.elements[name].value.trim();
    const country=value('billing_country_code').toUpperCase();
    const currency=value('preferred_currency').toUpperCase();
    const language=value('preferred_language');
    if(country && !/^[A-Z]{2}$/.test(country)){toast('Billing country must be a two-letter country code, for example KE.');return;}
    if(!/^[A-Z]{3}$/.test(currency)){toast('Currency must be a three-letter code, for example KES or USD.');return;}
    if(!/^[a-z]{2}(-[A-Z]{2})?$/.test(language)){toast('Use a language code such as en, sw or en-GB.');return;}
    const patch={
      billing_country_code:country||null,billing_city:value('billing_city')||null,
      billing_address:value('billing_address')||null,preferred_currency:currency,
      preferred_language:language,time_zone:value('time_zone')||'UTC',
      company_phone:value('company_phone')||null,contact_email:value('contact_email')||null,
      website_url:value('website_url')||null
    };
    const button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Saving…';
    try{
      const {data,error}=await client.from('companies').update(patch).eq('id',selectedCompany.id).select('*').single();
      if(error)throw error;
      selectedCompany={...selectedCompany,...data};companies=companies.map(item=>item.id===data.id?{...item,...data}:item);
      toast('Global company profile saved.');
    }catch(error){toast(error.message||'Could not save the global company profile.');}
    finally{button.disabled=false;button.textContent='Save global profile';}
  }
  async function saveBranding(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const assistant_name=form.elements.assistant_name.value.trim();
    const primary_color=form.elements.primary_color.value.trim();
    const secondary_color=form.elements.secondary_color.value.trim();
    const logo_url=form.elements.logo_url.value.trim();
    const assistant_instructions=form.elements.assistant_instructions.value.trim();
    if(!assistant_name){toast('Enter an assistant name.');return;}
    if(!/^#[0-9a-fA-F]{6}$/.test(primary_color)||!/^#[0-9a-fA-F]{6}$/.test(secondary_color)){toast('Use six-digit hex colors, for example #c5a45a.');return;}
    const button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Saving…';
    try {
      const {data,error}=await client.from('companies').update({assistant_name,primary_color,secondary_color,logo_url:logo_url||null,assistant_instructions}).eq('id',selectedCompany.id).select('id,name,slug,licensing_mode,status,assistant_name,assistant_instructions,primary_color,secondary_color,logo_url').single();
      if(error)throw error;
      selectedCompany={...selectedCompany,...data};
      companies=companies.map(item=>item.id===data.id?{...item,...data}:item);
      toast('Company branding settings saved.');
    } catch(error) { toast(error.message||'Could not save branding settings.'); }
    finally {button.disabled=false;button.textContent='Save branding settings';}
  }
  async function loadLicenseSummary(id) {
    const target=document.getElementById('ucLicenseSummary');if(!target)return;
    const [licenseResult,subscriptionResult,usageResult]=await Promise.all([
      client.from('company_licenses').select('license_type,status,starts_at,ends_at,monthly_price_kes,setup_fee_kes,included_messages,included_image_requests,max_members').eq('company_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
      client.from('company_subscriptions').select('status,amount_kes,period_start,period_end,billing_provider,paid_at').eq('company_id',id).order('created_at',{ascending:false}).limit(1).maybeSingle(),
      client.from('company_usage').select('metric,used_count,period_start,period_end').eq('company_id',id).order('period_start',{ascending:false}).limit(10)
    ]);
    target.replaceChildren();
    if(licenseResult.error||subscriptionResult.error||usageResult.error){
      target.append(el('div',{class:'uc-notice',text:'License details will appear when a license has been assigned and your account has permission to view it.'}));
      return;
    }
    const license=licenseResult.data,sub=subscriptionResult.data;
    if(!license){
      target.append(el('div',{class:'uc-empty',text:'No license has been assigned yet. This company remains pending.'}));
      return;
    }
    const date=value=>value?new Date(value).toLocaleDateString():'Not set';
    target.append(el('div',{class:'uc-row'},[
      el('span',{class:'uc-pill',text:statusLabel(license.status)}),
      el('strong',{text:license.license_type==='white_label'?'White-label':'UNITY AI branded'})
    ]));
    target.append(el('p',{text:'Monthly fee: KSh '+Number(license.monthly_price_kes||0).toLocaleString()+' · Setup fee: KSh '+Number(license.setup_fee_kes||0).toLocaleString()}));
    target.append(el('p',{text:'License period: '+date(license.starts_at)+' to '+date(license.ends_at)}));
    target.append(el('p',{text:'Included per period: '+Number(license.included_messages||0).toLocaleString()+' messages · '+Number(license.included_image_requests||0).toLocaleString()+' image requests · '+Number(license.max_members||1)+' members'}));
    if(sub)target.append(el('p',{text:'Latest billing: '+statusLabel(sub.status)+' · KSh '+Number(sub.amount_kes||0).toLocaleString()+' · '+(sub.billing_provider||'manual')}));
    if(usageResult.data?.length){
      const usage=el('div',{class:'uc-list'});
      usageResult.data.forEach(row=>usage.append(el('div',{class:'uc-row'},[
        el('span',{text:row.metric.replaceAll('_',' ')}),
        el('strong',{text:Number(row.used_count).toLocaleString()})
      ])));
      target.append(el('h3',{text:'Recorded usage'}),usage);
    } else target.append(el('p',{class:'uc-muted',text:'Usage metering will begin after company AI access is enabled.'}));
  }
  async function saveKnowledge(event) {
    event.preventDefault();
    const form=event.currentTarget;
    const title=form.elements.title.value.trim(),content=form.elements.content.value.trim();
    if(!title||!content)return;
    const button=form.querySelector('button[type=submit]');button.disabled=true;button.textContent='Saving…';
    try {
      const current=await session();
      const {error}=await client.from('company_knowledge').insert({company_id:selectedCompany.id,title,content,content_type:'faq',created_by:current.user.id});
      if(error)throw error;
      form.reset();toast('Company information saved.');
      await loadKnowledge(selectedCompany.id);
    } catch(error) { toast(error.message||'Could not save company information.'); }
    finally {button.disabled=false;button.textContent='Save company information';}
  }
  async function loadKnowledge(id) {
    const target=document.getElementById('ucKnowledgeList');if(!target)return;
    const {data,error}=await client.from('company_knowledge').select('id,title,content,created_at').eq('company_id',id).order('created_at',{ascending:false}).limit(50);
    target.replaceChildren();
    if(error){target.append(el('div',{class:'uc-notice uc-danger',text:'Could not load company knowledge: '+error.message}));return;}
    if(!data?.length){target.append(el('div',{class:'uc-empty',text:'No company information has been added yet.'}));return;}
    data.forEach(item=>{
      const entry=el('article',{class:'uc-knowledge'});
      entry.append(el('strong',{text:item.title}),el('p',{text:item.content.length>450?item.content.slice(0,450)+'…':item.content}));
      target.append(entry);
    });
  }
  async function loadMembers(id) {
    const target=document.getElementById('ucMemberList');if(!target)return;
    const {data,error}=await client.from('company_members').select('role,created_at').eq('company_id',id).order('created_at',{ascending:true});
    target.replaceChildren();
    if(error){target.append(el('div',{class:'uc-notice uc-danger',text:'Could not load members: '+error.message}));return;}
    if(!data?.length){target.append(el('div',{class:'uc-empty',text:'No member records found.'}));return;}
    data.forEach(member=>target.append(el('div',{class:'uc-row'},[
      el('span',{text:member.role}),
      el('span',{class:'uc-muted',text:member.role==='owner'?'Company owner':'Company member'})
    ])));
  }
  function boot() {
    if (!window.supabase?.createClient) { setTimeout(boot,250); return; }
    client=window.supabase.createClient(SUPABASE_URL,SUPABASE_KEY);
    renderShell();
    client.auth.onAuthStateChange((_event,session) => {
      if (!session?.user && document.getElementById('unityCompanyPanel')?.classList.contains('open')) {
        toast('Please sign in again to manage company workspaces.');
        closePanel();
      }
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
})();
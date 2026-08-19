/* 快流 FastFlow v8 · full-feature interactive prototype layer */
(()=>{
  'use strict';
  const FF={
    client:'ff-'+Math.random().toString(36).slice(2),
    calendarView:'month',calendarDate:new Date(),calendarSelected:TODAY,
    tagFilters:[],assigneeFilter:null,searchIndex:-1,undo:null,receiving:false,
    collapsedColumns:new Set(),reportDraft:'',detailPopover:null,composerOpen:false,lastDetailId:null
  };
  const DEFAULT_COLUMNS=[
    {k:'week',n:'本周待办',c:'#d16a49',wip:0},
    {k:'doing',n:'进行中',c:'#9a7d5b',wip:3},
    {k:'done',n:'已完成',c:'#687268',wip:0}
  ];
  const REVIEW_COLUMN={k:'review',n:'待验收',c:'#6d7480',wip:3};
  const TAG_COLORS=['#d16a49','#c48b3f','#83955f','#5f7465','#5f7f99','#6f6f95','#8a6f91','#9a7d5b','#6b7280','#a96060'];
  const PRIORITY_COLORS={high:'#b85640',mid:'#9c7854',low:'#5f7465',none:'#6b7280'};
  const PRIORITY_KEYS=['high','mid','low','none'];
  const validHex=value=>/^#[0-9a-f]{6}$/i.test(String(value||''));
  const FF_LANGUAGES=[
    {locale:'zh-CN',code:'中',name:'简体中文',secondary:'Chinese',flag:'cn'},
    {locale:'en-US',code:'EN',name:'English',secondary:'English',flag:'us'},
    {locale:'ja-JP',code:'日',name:'日本語',secondary:'Japanese',flag:'jp'},
    {locale:'ko-KR',code:'한',name:'한국어',secondary:'Korean',flag:'kr'},
    {locale:'fr-FR',code:'FR',name:'Français',secondary:'French',flag:'fr'},
    {locale:'de-DE',code:'DE',name:'Deutsch',secondary:'German',flag:'de'},
    {locale:'es-ES',code:'ES',name:'Español',secondary:'Spanish',flag:'es'},
    {locale:'pt-BR',code:'PT',name:'Português',secondary:'Portuguese',flag:'br'},
    {locale:'ru-RU',code:'RU',name:'Русский',secondary:'Russian',flag:'ru'},
    {locale:'ar-SA',code:'عر',name:'العربية',secondary:'Arabic',flag:'sa',dir:'rtl'},
    {locale:'hi-IN',code:'हि',name:'हिन्दी',secondary:'Hindi',flag:'in'},
    {locale:'id-ID',code:'ID',name:'Bahasa Indonesia',secondary:'Indonesian',flag:'id'}
  ];
  const FF_CORE_I18N_KEYS=[
    '闪念','待办','看板','账本','设置','更多视图','概览','日历','操作流水','搜索',
    '项目','筛选','浅色','深色','今天','明天','全部','已完成','进行中','待排期',
    '统计','记一笔','记一条','通用','团队与成员','同步与备份','通知','关于','界面语言','主题',
    '功能模块','取消','删除','编辑','新增','发送','标签','子任务','附件','颜色',
    '卡片设置','选择界面语言','切换语言','切换到深色模式','切换到浅色模式'
  ];
  const makeLocalePack=raw=>{
    const values=raw.split('|');
    return Object.fromEntries(FF_CORE_I18N_KEYS.map((key,i)=>[key,values[i]||key]));
  };
  const FF_LOCALE_PACKS={
    'ja-JP':makeLocalePack('メモ|タスク|ボード|台帳|設定|その他のビュー|概要|カレンダー|操作履歴|検索|プロジェクト|絞り込み|ライト|ダーク|今日|明日|すべて|完了|進行中|未予定|分析|記録を追加|記録する|一般|チームとメンバー|同期とバックアップ|通知|情報|表示言語|テーマ|機能モジュール|キャンセル|削除|編集|追加|送信|タグ|サブタスク|添付|カラー|カード設定|表示言語を選択|言語を切り替え|ダークモードに切り替え|ライトモードに切り替え'),
    'ko-KR':makeLocalePack('메모|할 일|보드|원장|설정|더 보기|개요|캘린더|활동 기록|검색|프로젝트|필터|라이트|다크|오늘|내일|전체|완료|진행 중|미정|통계|내역 추가|기록하기|일반|팀 및 구성원|동기화 및 백업|알림|정보|인터페이스 언어|테마|기능 모듈|취소|삭제|편집|추가|보내기|태그|하위 작업|첨부|색상|카드 설정|인터페이스 언어 선택|언어 전환|다크 모드로 전환|라이트 모드로 전환'),
    'fr-FR':makeLocalePack('Notes|Tâches|Tableau|Registre|Paramètres|Plus de vues|Vue d’ensemble|Calendrier|Journal d’activité|Rechercher|Projets|Filtrer|Clair|Sombre|Aujourd’hui|Demain|Tout|Terminé|En cours|Non planifié|Statistiques|Ajouter une écriture|Capturer|Général|Équipe et membres|Synchronisation et sauvegarde|Notifications|À propos|Langue de l’interface|Thème|Modules fonctionnels|Annuler|Supprimer|Modifier|Ajouter|Envoyer|Étiquettes|Sous-tâches|Pièces jointes|Couleur|Paramètres de la carte|Choisir la langue de l’interface|Changer de langue|Passer en mode sombre|Passer en mode clair'),
    'de-DE':makeLocalePack('Notizen|Aufgaben|Board|Kassenbuch|Einstellungen|Weitere Ansichten|Übersicht|Kalender|Aktivitätsprotokoll|Suchen|Projekte|Filtern|Hell|Dunkel|Heute|Morgen|Alle|Erledigt|In Arbeit|Ungeplant|Statistik|Eintrag hinzufügen|Erfassen|Allgemein|Team und Mitglieder|Synchronisierung und Sicherung|Benachrichtigungen|Info|Oberflächensprache|Design|Funktionsmodule|Abbrechen|Löschen|Bearbeiten|Hinzufügen|Senden|Tags|Unteraufgaben|Anhänge|Farbe|Karteneinstellungen|Oberflächensprache wählen|Sprache wechseln|Zum Dunkelmodus wechseln|Zum Hellmodus wechseln'),
    'es-ES':makeLocalePack('Notas|Tareas|Tablero|Libro mayor|Ajustes|Más vistas|Resumen|Calendario|Registro de actividad|Buscar|Proyectos|Filtrar|Claro|Oscuro|Hoy|Mañana|Todo|Completado|En curso|Sin programar|Estadísticas|Añadir movimiento|Capturar|General|Equipo y miembros|Sincronización y copia|Notificaciones|Acerca de|Idioma de la interfaz|Tema|Módulos funcionales|Cancelar|Eliminar|Editar|Añadir|Enviar|Etiquetas|Subtareas|Adjuntos|Color|Ajustes de tarjeta|Elegir idioma de la interfaz|Cambiar idioma|Cambiar a modo oscuro|Cambiar a modo claro'),
    'pt-BR':makeLocalePack('Notas|Tarefas|Quadro|Livro-caixa|Configurações|Mais visualizações|Visão geral|Calendário|Registro de atividades|Pesquisar|Projetos|Filtrar|Claro|Escuro|Hoje|Amanhã|Tudo|Concluído|Em andamento|Não agendado|Estatísticas|Adicionar lançamento|Capturar|Geral|Equipe e membros|Sincronização e backup|Notificações|Sobre|Idioma da interface|Tema|Módulos de recursos|Cancelar|Excluir|Editar|Adicionar|Enviar|Etiquetas|Subtarefas|Anexos|Cor|Configurações do cartão|Escolher idioma da interface|Trocar idioma|Mudar para modo escuro|Mudar para modo claro'),
    'ru-RU':makeLocalePack('Заметки|Задачи|Доска|Учёт|Настройки|Другие виды|Обзор|Календарь|Журнал действий|Поиск|Проекты|Фильтр|Светлая|Тёмная|Сегодня|Завтра|Все|Завершено|В работе|Не запланировано|Статистика|Добавить запись|Записать|Общие|Команда и участники|Синхронизация и резервная копия|Уведомления|О программе|Язык интерфейса|Тема|Функциональные модули|Отмена|Удалить|Изменить|Добавить|Отправить|Метки|Подзадачи|Вложения|Цвет|Настройки карточки|Выбрать язык интерфейса|Сменить язык|Переключить на тёмный режим|Переключить на светлый режим'),
    'ar-SA':makeLocalePack('ملاحظات|مهام|لوحة|دفتر الحسابات|الإعدادات|مزيد من العروض|نظرة عامة|التقويم|سجل النشاط|بحث|المشاريع|تصفية|فاتح|داكن|اليوم|غدًا|الكل|مكتمل|قيد التنفيذ|غير مجدول|الإحصاءات|إضافة قيد|تسجيل|عام|الفريق والأعضاء|المزامنة والنسخ الاحتياطي|الإشعارات|حول|لغة الواجهة|السمة|وحدات الوظائف|إلغاء|حذف|تعديل|إضافة|إرسال|الوسوم|المهام الفرعية|المرفقات|اللون|إعدادات البطاقة|اختر لغة الواجهة|تغيير اللغة|التبديل إلى الوضع الداكن|التبديل إلى الوضع الفاتح'),
    'hi-IN':makeLocalePack('नोट्स|कार्य|बोर्ड|खाता|सेटिंग्स|और दृश्य|अवलोकन|कैलेंडर|गतिविधि लॉग|खोजें|प्रोजेक्ट|फ़िल्टर|हल्का|गहरा|आज|कल|सभी|पूर्ण|प्रगति में|अनिर्धारित|आँकड़े|प्रविष्टि जोड़ें|दर्ज करें|सामान्य|टीम और सदस्य|सिंक और बैकअप|सूचनाएँ|परिचय|इंटरफ़ेस भाषा|थीम|फ़ीचर मॉड्यूल|रद्द करें|हटाएँ|संपादित करें|जोड़ें|भेजें|टैग|उपकार्य|अटैचमेंट|रंग|कार्ड सेटिंग्स|इंटरफ़ेस भाषा चुनें|भाषा बदलें|डार्क मोड पर जाएँ|लाइट मोड पर जाएँ'),
    'id-ID':makeLocalePack('Catatan|Tugas|Papan|Buku besar|Pengaturan|Tampilan lainnya|Ringkasan|Kalender|Log aktivitas|Cari|Proyek|Filter|Terang|Gelap|Hari ini|Besok|Semua|Selesai|Sedang berjalan|Belum dijadwalkan|Statistik|Tambah transaksi|Catat|Umum|Tim dan anggota|Sinkronisasi dan cadangan|Notifikasi|Tentang|Bahasa antarmuka|Tema|Modul fitur|Batal|Hapus|Edit|Tambah|Kirim|Label|Subtugas|Lampiran|Warna|Pengaturan kartu|Pilih bahasa antarmuka|Ganti bahasa|Beralih ke mode gelap|Beralih ke mode terang')
  };
  window.FastFlowLanguages=FF_LANGUAGES;
  window.FastFlowLocalePacks=Object.fromEntries(Object.entries(FF_LOCALE_PACKS).map(([locale,messages])=>[locale,{messages}]));
  const clone=v=>JSON.parse(JSON.stringify(v));
  const dayOffset=(date,n)=>{const d=new Date(date||TODAY);d.setDate(d.getDate()+n);return iso(d)};
  const monthDate=(offset,day=12)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()+offset);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return iso(d)};
  const taskProject=t=>proj(t.proj);
  const tt=(zh,en)=>{
    const locale=S.settings.locale||'zh-CN';
    if(locale==='zh-CN')return zh;
    if(locale==='en-US')return en;
    return FF_LOCALE_PACKS[locale]?.[zh]||en;
  };

  function normalize(){
    S.meta=S.meta||{};S.meta.schemaVersion=12;S.meta.product='FastFlow';
    S.workspace={id:'main',name:'快流团队空间',...(S.workspace||{})};
    const uiPolicy=S.workspace.uiPolicy&&typeof S.workspace.uiPolicy==='object'?S.workspace.uiPolicy:{};
    const hints=uiPolicy.hints&&typeof uiPolicy.hints==='object'?uiPolicy.hints:{};
    const notesIntro=hints.notesIntro&&typeof hints.notesIntro==='object'?hints.notesIntro:{};
    const priorityPalette=uiPolicy.priorityPalette&&typeof uiPolicy.priorityPalette==='object'?uiPolicy.priorityPalette:{};
    S.workspace.uiPolicy={...uiPolicy,
      hints:{...hints,notesIntro:{...notesIntro,mode:['dismissible','force','off'].includes(notesIntro.mode)?notesIntro.mode:'dismissible',revision:Math.max(1,Number(notesIntro.revision)||1)}},
      priorityPalette:Object.fromEntries(PRIORITY_KEYS.map(key=>[key,validHex(priorityPalette[key])?priorityPalette[key]:PRIORITY_COLORS[key]]))
    };
    S.settings.dismissedHints=S.settings.dismissedHints&&typeof S.settings.dismissedHints==='object'?S.settings.dismissedHints:{};
    S.tags=Array.isArray(S.tags)&&S.tags.length?S.tags:[
      {id:'work',name:'工作',color:'#6b7280'},{id:'important',name:'重要',color:'#d16a49'},
      {id:'feedback',name:'等待反馈',color:'#9a7d5b'},{id:'design',name:'设计',color:'#687268'},
      {id:'dev',name:'开发',color:'#667085'}
    ];
    S.tags=S.tags.map((tag,i)=>{
      const value=typeof tag==='string'?{id:'tag'+i,name:tag,color:TAG_COLORS[i%TAG_COLORS.length]}:tag;
      return {...value,id:value.id||'tag'+i,name:value.name||`标签 ${i+1}`,
        color:validHex(value.color)?value.color:TAG_COLORS[i%TAG_COLORS.length],
        colorMode:value.colorMode==='followPriority'?'followPriority':'fixed'};
    });
    S.customFields=Array.isArray(S.customFields)&&S.customFields.length?S.customFields:[
      {id:'effort',name:'工作量',type:'select',options:['1 点','2 点','3 点','5 点','8 点']},
      {id:'release',name:'目标版本',type:'text',options:[]}
    ];
    S.notifications=Array.isArray(S.notifications)&&S.notifications.length?S.notifications:[
      {id:7001,type:'mention',title:'阿伟在任务中提到了你',body:'登录页样式问题已定位，请确认深色主题表现。',taskId:2,read:false,date:TODAY,ts:'11:06'},
      {id:7002,type:'due',title:'今天有 2 项任务到期',body:'建议先处理高优先级和逾期任务。',read:false,date:TODAY,ts:'09:00'},
      {id:7003,type:'sync',title:'团队同步完成',body:'来自 4 位成员的修改已经合并。',read:true,date:D(-1),ts:'18:40'}
    ];
    S.weeklyReports=Array.isArray(S.weeklyReports)?S.weeklyReports:[];
    S.budgets=Array.isArray(S.budgets)?S.budgets:[];
    if(!FF_LANGUAGES.some(language=>language.locale===S.settings.locale))S.settings.locale='zh-CN';
    S.settings.systemNotify=S.settings.systemNotify!==false;
    S.settings.notifyLead=Number(S.settings.notifyLead)||0;
    S.settings.features=S.settings.features||{};
    S.ui=S.ui||{};S.ui.bookScope=S.ui.bookScope||'me';S.ui.bookAccount=S.ui.bookAccount||'all';
    S.ui.bookRangeType=S.ui.bookRangeType||'month';S.ui.bookRangeMonth=S.ui.bookRangeMonth||TODAY.slice(0,7);
    S.projects.forEach(p=>{
      if(!Array.isArray(p.columns)||!p.columns.length){
        p.columns=clone(DEFAULT_COLUMNS);
        if(p.id==='kefu')p.columns.splice(2,0,clone(REVIEW_COLUMN));
      }
      p.columns=p.columns.filter(c=>c&&c.k&&c.n).map(c=>({...c,wip:Number(c.wip)||0,hidden:!!c.hidden}));
    });
    S.tasks.forEach((t,i)=>{
      t.favorite=!!t.favorite;t.pinned=!!t.pinned;t.archived=!!t.archived;
      t.start=t.start||t.due||D(Math.min(i%6,3));
      t.custom=t.custom&&typeof t.custom==='object'?t.custom:{};
      t.links=Array.isArray(t.links)?t.links:[];
      t.attachments=Array.isArray(t.attachments)?t.attachments:[];
      t.repeat=t.repeat||'none';t.repeatInterval=Number(t.repeatInterval)||1;
      t.repeatMode=t.repeatMode||'after-complete';
      if('cardColor' in t)delete t.cardColor;
    });
    S.bills.forEach(b=>{
      b.scopeType=b.scopeType||(b.proj?'project':'personal');
      b.workspaceId=b.workspaceId||(b.proj?'main':null);
      b.includeWorkspace=b.includeWorkspace!==false&&!!b.proj;
      b.account=b.account||((b.proj||b.workspaceId)?'团队账户':'日常账户');
      b.who=b.who||S.me;
    });
    if(!S.meta.v8DemoEnhanced){
      const t1=S.tasks.find(t=>t.id===1),t2=S.tasks.find(t=>t.id===2),t3=S.tasks.find(t=>t.id===3);
      if(t1){t1.pinned=true;t1.favorite=true;t1.custom={effort:'5 点',release:'v1.0'};t1.links=[{title:'接口联调文档',url:'https://example.com/api-contract'}];t1.attachments=[{name:'message-api-v3.pdf',size:'428 KB',type:'application/pdf'}]}
      if(t2){t2.favorite=true;t2.custom={effort:'3 点',release:'v0.9'}}
      if(t3&&((proj(t3.proj)||{}).columns||[]).some(c=>c.k==='review'))t3.column='review';
      if(!S.bills.some(b=>b.id===8801))S.bills.push({id:8801,title:'团队协作工具年度订阅',amount:1288,dir:'out',cat:'工具',proj:null,who:'me',date:D(-2),ts:'15:16',scopeType:'workspace',workspaceId:'main',includeWorkspace:false,account:'团队账户'});
      S.meta.v8DemoEnhanced=true;
    }
    delete S.meta.cardColorDemoV1;
    if(!S.meta.ledgerRangeDemoV1){
      const history=[
        {id:8810,title:'客户第二阶段回款',amount:12000,dir:'in',cat:'收入',date:monthDate(-1,8),account:'团队账户'},
        {id:8811,title:'协作平台月度订阅',amount:699,dir:'out',cat:'工具',date:monthDate(-1,12),account:'团队账户'},
        {id:8812,title:'项目设计服务尾款',amount:5000,dir:'in',cat:'收入',date:monthDate(-2,18),account:'团队账户'},
        {id:8813,title:'测试设备采购',amount:2368,dir:'out',cat:'办公',date:monthDate(-2,6),account:'团队账户'},
        {id:8814,title:'云资源季度费用',amount:1580,dir:'out',cat:'服务器',date:monthDate(-3,21),account:'团队账户'},
        {id:8815,title:'域名与证书续费',amount:388,dir:'out',cat:'服务器',date:monthDate(-5,14),account:'团队账户'}
      ];
      history.forEach(b=>{if(!S.bills.some(x=>x.id===b.id))S.bills.push({...b,proj:'kefu',who:'me',ts:'10:00',scopeType:'project',workspaceId:'main',includeWorkspace:true})});
      S.seq=Math.max(Number(S.seq)||0,8815);S.meta.ledgerRangeDemoV1=true;
    }
    if(!S.meta.budgetDemoV1){
      const current=TODAY.slice(0,7),previous=monthDate(-1,1).slice(0,7);
      const demos=[
        {id:'budget-me-'+current,scope:'me',month:current,total:8000,categories:[{cat:'餐饮',amount:2600},{cat:'交通',amount:1000},{cat:'订阅',amount:800},{cat:'购物',amount:1600},{cat:'其他',amount:2000}]},
        {id:'budget-workspace-'+current,scope:'workspace',month:current,total:28000,categories:[{cat:'工具',amount:9000},{cat:'办公',amount:7000},{cat:'服务器',amount:8000},{cat:'其他',amount:4000}]},
        {id:'budget-kefu-'+current,scope:'kefu',month:current,total:18000,categories:[{cat:'工具',amount:6000},{cat:'办公',amount:4000},{cat:'服务器',amount:6000},{cat:'其他',amount:2000}]},
        {id:'budget-me-'+previous,scope:'me',month:previous,total:7600,categories:[{cat:'餐饮',amount:2400},{cat:'交通',amount:1000},{cat:'订阅',amount:800},{cat:'购物',amount:1500},{cat:'其他',amount:1900}]},
        {id:'budget-workspace-'+previous,scope:'workspace',month:previous,total:26000,categories:[{cat:'工具',amount:8000},{cat:'办公',amount:7000},{cat:'服务器',amount:7000},{cat:'其他',amount:4000}]},
        {id:'budget-kefu-'+previous,scope:'kefu',month:previous,total:16000,categories:[{cat:'工具',amount:5000},{cat:'办公',amount:4000},{cat:'服务器',amount:5000},{cat:'其他',amount:2000}]}
      ];
      demos.forEach(b=>{if(!S.budgets.some(x=>x.scope===b.scope&&x.month===b.month))S.budgets.push(b)});
      S.meta.budgetDemoV1=true;
    }
    S.budgets=S.budgets.filter(b=>b&&b.scope&&/^\d{4}-\d{2}$/.test(b.month||'')).map(b=>({
      ...b,id:b.id||`budget-${b.scope}-${b.month}`,total:Math.max(0,Number(b.total)||0),
      categories:Array.isArray(b.categories)?b.categories.filter(c=>c&&c.cat).map(c=>({cat:String(c.cat),amount:Math.max(0,Number(c.amount)||0)})):[]
    }));
    window.FastFlowUI?.syncPriorityPalette?.();
  }
  normalize();

  const baseSaveFF=save;
  let channel=null;
  try{channel=new BroadcastChannel('fastflow-team-sync-v1')}catch(e){}
  save=function(){
    baseSaveFF();
    if(channel&&!FF.receiving)channel.postMessage({source:FF.client,state:S,at:Date.now()});
  };
  if(channel)channel.onmessage=e=>{
    if(!e.data||e.data.source===FF.client||!e.data.state)return;
    FF.receiving=true;
    try{
      S=repairState(e.data.state,{restoreLegacyEmpty:false}).state;normalize();baseSaveFF();
      S.sync.last=nowTime();renderAll();if(mode==='settings')renderSettings();
      toast(tt('收到团队成员的实时更新','Live team update received'));
    }finally{FF.receiving=false}
  };
  save();

  document.title='快流 FastFlow';
  const tip=$('#invokeTip');
  if(tip)tip.innerHTML=tip.innerHTML.replace(/SnapDo/g,'快流 FastFlow');

  function setUndo(label,restore){
    FF.undo={restore};
    const t=$('#toast');t.textContent=`${label} · ${tt('点击撤销','Click to undo')}`;
    t.classList.add('show','undoable');t.onclick=()=>{
      const u=FF.undo;if(!u)return;FF.undo=null;u.restore();save();renderAll();
      if(mode==='settings')renderSettings();toast(tt('已撤销','Undone'));
    };
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>{t.classList.remove('show','undoable');t.onclick=null;FF.undo=null},7000);
  }

  const currentLanguage=()=>FF_LANGUAGES.find(item=>item.locale===(S.settings.locale||'zh-CN'))||FF_LANGUAGES[0];
  const languageFlag=language=>`<span class="locale-flag flag-${language.flag}" aria-hidden="true"></span>`;
  function closeLanguageMenu(returnFocus=false){
    const menu=$('#ffLanguageMenu');if(!menu)return;
    const activeId=menu.dataset.anchor,active=activeId?document.getElementById(activeId):null;
    menu.classList.remove('open');menu.setAttribute('aria-hidden','true');menu.dataset.anchor='';
    $$('[data-language-anchor]').forEach(button=>button.setAttribute('aria-expanded','false'));
    if(returnFocus)(active||$('#ffLangButton'))?.focus();
  }
  function openLanguageMenu(anchor){
    const menu=$('#ffLanguageMenu'),popup=$('#popup');if(!menu||!popup||!anchor)return;
    if(menu.classList.contains('open')&&menu.dataset.anchor===anchor.id){closeLanguageMenu(true);return}
    closeLanguageMenu();syncTopUtilities();
    const rect=anchor.getBoundingClientRect(),popupRect=popup.getBoundingClientRect();
    const width=Math.min(390,Math.max(280,popupRect.width-16));
    const left=Math.max(8,Math.min(rect.right-popupRect.left-width,popupRect.width-width-8));
    menu.style.width=`${width}px`;menu.style.left=`${left}px`;menu.style.top=`${rect.bottom-popupRect.top+8}px`;
    menu.dataset.anchor=anchor.id;menu.classList.add('open');menu.setAttribute('aria-hidden','false');anchor.setAttribute('aria-expanded','true');
    const menuRect=menu.getBoundingClientRect();
    if(menuRect.bottom>popupRect.bottom-8)menu.style.top=`${Math.max(8,rect.top-popupRect.top-menuRect.height-8)}px`;
  }
  function syncTopUtilities(){
    const themeButton=$('#ffThemeButton'),languageButton=$('#ffLangButton'),menu=$('#ffLanguageMenu');
    if(!themeButton||!languageButton||!menu)return;
    const theme=S.settings.theme||'light',language=currentLanguage();
    const next=theme==='light'?'earth':theme==='earth'?'dark':'light';
    const nextLabel=({light:tt('暖白','Warm white'),earth:tt('土黄','Earth'),dark:tt('深色','Dark')})[next];
    const themeLabel=`${tt('切换到','Switch to')} ${nextLabel}`;
    themeButton.dataset.themeCurrent=theme;themeButton.title=themeLabel;themeButton.setAttribute('aria-label',themeLabel);
    themeButton.innerHTML=`<span class="theme-glyph">${ic('i-moon','ic theme-moon')}${ic('i-sun','ic theme-sun')}</span>`;
    languageButton.innerHTML=`${languageFlag(language)}<span class="lang-code">${esc(language.code)}</span>${ic('i-chevron-down','ic lang-chevron')}`;
    languageButton.title=tt('选择界面语言','Choose interface language');languageButton.setAttribute('aria-label',`${tt('选择界面语言','Choose interface language')} · ${language.name}`);
    menu.innerHTML=`<div class="language-menu-head"><span>${ic('i-globe','ic sm')}</span><div><b>${tt('选择界面语言','Choose interface language')}</b><small>${FF_LANGUAGES.length} languages · ${esc(language.name)}</small></div></div>
      <div class="language-menu-grid">${FF_LANGUAGES.map(item=>`<button type="button" role="option" aria-selected="${item.locale===language.locale}" class="${item.locale===language.locale?'active':''}" data-language="${item.locale}">
        ${languageFlag(item)}<span><b>${esc(item.name)}</b><small>${esc(item.locale)}</small></span>${item.locale===language.locale?ic('i-check','ic language-check'):''}
      </button>`).join('')}</div>`;
  }
  function installTopUtilities(){
    if($('#ffThemeButton')){syncTopUtilities();return}
    const host=$('.input-row'),search=$('#searchTrigger');
    const tools=document.createElement('div');tools.className='top-utility';
    tools.innerHTML=`<button class="top-icon theme-mode-button" id="ffThemeButton" type="button"></button>
      <button class="top-icon lang" id="ffLangButton" type="button" data-language-anchor aria-haspopup="listbox" aria-expanded="false"></button>`;
    host.insertBefore(tools,search);
    const languageMenu=document.createElement('div');languageMenu.className='language-menu';languageMenu.id='ffLanguageMenu';languageMenu.setAttribute('role','listbox');languageMenu.setAttribute('aria-hidden','true');$('#popup').appendChild(languageMenu);
    syncTopUtilities();
    $('#ffThemeButton').onclick=()=>{
      if(window.snapdoCycleTheme)window.snapdoCycleTheme();
      else{
        S.settings.theme=S.settings.theme==='dark'?'light':'dark';
        recordActivity('切换主题',S.settings.theme,'settings');save();applyTheme();
      }
      syncTopUtilities();
    };
    $('#ffLangButton').onclick=e=>{
      e.stopPropagation();openLanguageMenu(e.currentTarget);
    };
    $('#ffLangButton').onkeydown=e=>{
      if(e.key==='ArrowDown'){e.preventDefault();openLanguageMenu(e.currentTarget);setTimeout(()=>$('#ffLanguageMenu [aria-selected="true"]')?.focus(),0)}
    };
    $('#ffLanguageMenu').onclick=e=>{
      const choice=e.target.closest('[data-language]');if(!choice)return;
      closeLanguageMenu();SnapI18n.setLocale(choice.dataset.language);
    };
    $('#ffLanguageMenu').onkeydown=e=>{
      const choices=[...$('#ffLanguageMenu').querySelectorAll('[data-language]')],current=e.target.closest('[data-language]');if(!current)return;
      const index=choices.indexOf(current);
      if(['ArrowDown','ArrowRight','ArrowUp','ArrowLeft','Home','End'].includes(e.key)){
        e.preventDefault();let next=index;
        if(e.key==='ArrowDown'||e.key==='ArrowRight')next=(index+1)%choices.length;
        if(e.key==='ArrowUp'||e.key==='ArrowLeft')next=(index-1+choices.length)%choices.length;
        if(e.key==='Home')next=0;if(e.key==='End')next=choices.length-1;choices[next].focus();
      }
      if(e.key==='Escape'){e.preventDefault();closeLanguageMenu(true)}
    };
    document.addEventListener('pointerdown',e=>{const menu=$('#ffLanguageMenu');if(menu?.classList.contains('open')&&!menu.contains(e.target)&&!e.target.closest('[data-language-anchor]'))closeLanguageMenu()});
    document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('#ffLanguageMenu')?.classList.contains('open')){e.preventDefault();e.stopImmediatePropagation();closeLanguageMenu(true)}},true);
  }
  const baseApplyThemeUtilityFF=applyTheme;
  applyTheme=function(){baseApplyThemeUtilityFF();syncTopUtilities()};

  function installPages(){
    const views=$('.views');
    [['Timeline','timeline'],['Reports','reports'],['Notifications','notifications']].forEach(([id,key])=>{
      if($('#page'+id))return;
      const page=document.createElement('div');page.id='page'+id;page.className='view-page ff-page';page.dataset.ffPage=key;views.appendChild(page);
    });
    const menu=$('#viewMenu');
    if(!$('#timelineBtn')){
      menu.insertAdjacentHTML('beforeend',`<div class="ff-menu-sep"></div>
        <button id="timelineBtn"></button><button id="reportsBtn"></button><button id="notificationsBtn"></button>`);
    }
    $('#timelineBtn').innerHTML=`${ic('i-chart','ic sm')}${tt('时间线','Timeline')}`;
    $('#reportsBtn').innerHTML=`${ic('i-list','ic sm')}${tt('周报','Weekly report')}`;
    $('#notificationsBtn').innerHTML=`${ic('i-bell','ic sm')}${tt('通知中心','Notifications')}<span class="count" id="noticeCount">0</span>`;
    $('#timelineBtn').onclick=()=>{menu.classList.remove('open');setMode('timeline')};
    $('#reportsBtn').onclick=()=>{menu.classList.remove('open');setMode('reports')};
    $('#notificationsBtn').onclick=()=>{menu.classList.remove('open');setMode('notifications')};
    updateNoticeBadge();
  }

  const baseSetModeFF=setMode;
  setMode=function(m){
    const previous=mode;
    popup.classList.remove('mode-timeline','mode-reports','mode-notifications');
    const result=baseSetModeFF(m);
    if(previous==='kanban'&&m!=='kanban')restorePreKanbanSize();
    $$('.ff-page').forEach(p=>p.classList.remove('on'));
    if(['timeline','reports','notifications'].includes(m)){
      mode=m;
      $$('.seg button').forEach(b=>b.classList.remove('on'));
      const page=$('#page'+m[0].toUpperCase()+m.slice(1));page.classList.add('on');
      if(m==='timeline')renderTimeline();
      if(m==='reports')renderReports();
      if(m==='notifications')renderNotifications();
      requestAnimationFrame(updateSegInd);
    }else if(m==='calendar'){renderCalendarFF()}
    else if(m==='overview')enhanceOverview();
    if(m==='kanban')requestAnimationFrame(fitKanbanLayout);
    return result;
  };

  function columnsFor(pid=S.ui.boardProj){
    const p=proj(pid);return p&&Array.isArray(p.columns)?p.columns.filter(c=>!c.hidden):DEFAULT_COLUMNS;
  }
  function doneColumnFor(pid){
    const cols=columnsFor(pid);return (cols.find(c=>c.k==='done')||cols[cols.length-1]||{k:'backlog'}).k;
  }
  function syncBoardColumns(){
    COLS=columnsFor().map(c=>({k:c.k,n:c.n,c:c.c,wip:c.wip}));
    COL_NAME={backlog:'待排期',...Object.fromEntries(COLS.map(c=>[c.k,c.n]))};
  }
  function fitKanbanLayout(){
    if(mode!=='kanban')return;
    const count=Math.max(1,columnsFor().length),edge=window.innerWidth<=820?12:24;
    if(document.documentElement.dataset.fastflowHost==='desktop'){
      popup.classList.add('ff-board-fit');
      $('#board')?.style.setProperty('--ff-col-count',String(count));
      return;
    }
    if(!popup.dataset.ffPreKanbanWidth){
      popup.dataset.ffPreKanbanWidth=popup.style.width||'__auto__';
      popup.dataset.ffPreKanbanHeight=popup.style.height||'__auto__';
    }
    const desired=52+32+count*210+Math.max(0,count-1)*12;
    const available=Math.max(280,window.innerWidth-edge),comfortable=window.innerWidth>820?1120:available;
    const targetWidth=Math.min(Math.max(comfortable,desired),available);
    const targetHeight=Math.min(Math.max(620,popup.getBoundingClientRect().height),window.innerHeight-edge);
    popup.classList.add('ff-board-fit');
    $('#board')?.style.setProperty('--ff-col-count',String(count));
    popup.style.width=Math.max(280,targetWidth)+'px';
    popup.style.height=Math.max(360,targetHeight)+'px';
  }
  function restorePreKanbanSize(){
    if(document.documentElement.dataset.fastflowHost==='desktop'){
      popup.classList.remove('ff-board-fit');
      return;
    }
    const w=popup.dataset.ffPreKanbanWidth,h=popup.dataset.ffPreKanbanHeight;
    if(w)popup.style.width=w==='__auto__'?'':w;
    if(h)popup.style.height=h==='__auto__'?'':h;
    popup.classList.remove('ff-board-fit');
    delete popup.dataset.ffPreKanbanWidth;delete popup.dataset.ffPreKanbanHeight;
  }
  const baseApplyFilterFF=applyFilter;
  applyFilter=function(list){
    let out=baseApplyFilterFF(list);
    if(FF.tagFilters.length)out=out.filter(t=>FF.tagFilters.every(tag=>(t.tags||[]).includes(tag)));
    if(FF.assigneeFilter)out=out.filter(t=>t.assignee===FF.assigneeFilter||(t.collab||[]).includes(FF.assigneeFilter));
    return out.sort((a,b)=>{
      if(!FF.boardSort||FF.boardSort==='manual')return 0;
      const fixed=(b.pinned-a.pinned)||(b.favorite-a.favorite);if(fixed)return fixed;
      if(FF.boardSort==='priority')return ({high:0,mid:1,low:2}[a.prio]??3)-({high:0,mid:1,low:2}[b.prio]??3);
      if(FF.boardSort==='due')return (a.due||'9999').localeCompare(b.due||'9999');
      if(FF.boardSort==='assignee')return ((member(a.assignee)||{}).name||'').localeCompare(((member(b.assignee)||{}).name||''));
      return 0;
    });
  };
  const baseCardHtmlFF=cardHtml;
  cardHtml=function(t){
    let html=baseCardHtmlFF(t);
    const classes=`${t.pinned?' is-pinned':''}${t.favorite?' is-favorite':''}`;
    const linkCount=(t.links||[]).length,attachmentCount=(t.attachments||[]).length,resourceCount=linkCount+attachmentCount;
    html=html.replace('<div class="kcard ','<div class="kcard'+classes+' ');
    if(resourceCount){
      const resourceLabel=tt(`${attachmentCount} 个附件 · ${linkCount} 个链接`,`${attachmentCount} attachments · ${linkCount} links`);
      html=html.replace('<span class="who">',`<span class="kcard-resource" title="${esc(resourceLabel)}" aria-label="${esc(resourceLabel)}">${ic('i-link')}${resourceCount}</span><span class="who">`);
    }
    return html;
  };
  const baseRenderBoardFF=renderBoard;
  renderBoard=function(animate){
    syncBoardColumns();baseRenderBoardFF(animate);enhanceBoard();
    if(mode==='kanban')requestAnimationFrame(fitKanbanLayout);
  };
  function enhanceBoard(){
    $('#board')?.style.setProperty('--ff-col-count',String(Math.max(1,columnsFor().length)));
    $('#columnManageBtn')?.remove();$('#boardSortBtn')?.remove();
    if(!$('#boardViewBtn')){
      const b=document.createElement('button');b.id='boardViewBtn';b.className='ctx-pill ctx-kanban-only';
      $('#filterPill').after(b);b.onclick=()=>showDropdown(b,[
        {label:`${ic('i-sliders','ic sm')}${tt('管理看板列','Manage columns')}`,pick:openColumnManager},
        ...[['manual',tt('默认顺序','Default order')],['priority',tt('按优先级','By priority')],['due',tt('按截止日期','By due date')],['assignee',tt('按负责人','By assignee')]].map(([v,n])=>({label:`${FF.boardSort===v?'✓ ':''}${n}`,pick:()=>FF.boardSort=v}))
      ],renderBoard);
    }
    const viewBtn=$('#boardViewBtn');viewBtn.innerHTML=`${ic('i-sliders','ic sm')}<span>${tt('视图','View')}</span><span class="arrow">▾</span>`;
    viewBtn.classList.toggle('filter-on',!!FF.boardSort&&FF.boardSort!=='manual');
    if(!$('#backlogRailAdd')){
      const b=document.createElement('button');b.id='backlogRailAdd';b.className='backlog-rail-add';
      b.innerHTML=ic('i-plus','ic sm');b.title=tt('直接添加待排期','Add directly to unscheduled');
      b.setAttribute('aria-label',b.title);b.onclick=e=>{e.preventDefault();e.stopPropagation();openBacklogComposer()};
      $('#backlogRail')?.prepend(b);
    }
    if(!$('#backlogHeadAdd')){
      const b=document.createElement('button');b.id='backlogHeadAdd';b.className='x backlog-head-add';
      b.innerHTML=ic('i-plus','ic sm');b.title=tt('添加待排期','Add unscheduled');
      b.setAttribute('aria-label',b.title);b.onclick=e=>{e.preventDefault();e.stopPropagation();openBacklogComposer()};
      $('#drawerClose')?.before(b);
    }
    $$('#board .kb-col').forEach(col=>{
      const key=col.dataset.col,def=columnsFor().find(c=>c.k===key);
      if(!def)return;
      col.classList.toggle('collapsed',FF.collapsedColumns.has(key));
      const head=col.querySelector('.kb-col-head');
      if(head&&!head.querySelector('.col-menu')){
        const b=document.createElement('button');b.className='col-menu';b.innerHTML=ic('i-more','ic sm');
        b.onclick=e=>{e.stopPropagation();showDropdown(b,[
          {label:FF.collapsedColumns.has(key)?tt('展开此列','Expand column'):tt('收起此列','Collapse column'),pick:()=>{FF.collapsedColumns.has(key)?FF.collapsedColumns.delete(key):FF.collapsedColumns.add(key)}},
          {label:tt('编辑看板列','Edit columns'),pick:openColumnManager}
        ],renderBoard)};head.appendChild(b);
      }
    });
    $$('#board .kcard,#drawerList .kcard').forEach(card=>{
      const t=S.tasks.find(x=>x.id===+card.dataset.id),head=card.querySelector('.kcard-head');if(!t||!head||head.querySelector('.kcard-tools'))return;
      const tools=document.createElement('span');tools.className='kcard-tools';
      tools.innerHTML=`<button class="kmini ${t.favorite?'on':''}" data-fav title="${tt('收藏','Favorite')}">${ic('i-spark')}</button>
        <button class="kmini ${t.pinned?'on':''}" data-pin title="${tt('置顶','Pin')}">${ic('i-pin')}</button>
        <button class="kmini" data-quick title="${tt('快速编辑','Quick edit')}">${ic('i-more')}</button>`;
      tools.onclick=e=>e.stopPropagation();head.appendChild(tools);
      tools.querySelector('[data-fav]').onclick=()=>toggleTaskFlag(t,'favorite');
      tools.querySelector('[data-pin]').onclick=()=>toggleTaskFlag(t,'pinned');
      tools.querySelector('[data-quick]').onclick=()=>openTaskQuick(t.id);
    });
    $$('.kb-done-note').forEach(note=>note.onclick=()=>openCompletedList());
  }
  function openBacklogComposer(){
    if(!drawerOpen)openDrawer();
    requestAnimationFrame(()=>{
      const host=$('#drawerList');if(!host)return;
      let input=host.querySelector('.backlog-add-input');
      if(input){input.focus();return}
      input=document.createElement('input');input.className='kb-add-input backlog-add-input';
      input.placeholder=tt('输入待排期标题，Enter 创建 · Esc 取消','Unscheduled title, Enter to create · Esc to cancel');
      host.prepend(input);input.focus();
      const commit=()=>{
        const title=input.value.trim();if(!title)return;
        const task={id:++S.seq,title,proj:S.ui.boardProj,assignee:S.me,collab:[],prio:null,due:null,start:null,column:'backlog',done:false,doneAt:null,subs:[],comments:[],tags:[],favorite:false,pinned:false,archived:false,custom:{},links:[],attachments:[],repeat:'none',repeatInterval:1,repeatMode:'after-complete'};
        S.tasks.push(task);recordActivity('直接新增待排期',title,'kanban',{project:S.ui.boardProj,column:'backlog'});
        save();renderAll();openDrawer();toast(tt('已加入待排期','Added to unscheduled'));
      };
      input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();commit()}else if(e.key==='Escape'){e.preventDefault();input.remove()}};
      input.onblur=()=>setTimeout(()=>{if(input.isConnected)input.remove()},160);
    });
  }
  const baseRenderTodoFF=renderTodo;
  renderTodo=function(animate){baseRenderTodoFF(animate);enhanceTodo()};
  function enhanceTodo(){
    $$('#todoList .task').forEach(row=>{
      const t=S.tasks.find(x=>x.id===+row.dataset.id);if(!t||row.querySelector('.task-tools'))return;
      const tools=document.createElement('span');tools.className='task-tools';
      tools.innerHTML=`<button class="kmini ${t.favorite?'on':''}" data-fav>${ic('i-spark')}</button>
        <button class="kmini ${t.pinned?'on':''}" data-pin>${ic('i-pin')}</button><button class="kmini" data-quick>${ic('i-more')}</button>`;
      tools.onclick=e=>e.stopPropagation();row.querySelector('.acts')?.before(tools);
      tools.querySelector('[data-fav]').onclick=()=>toggleTaskFlag(t,'favorite');
      tools.querySelector('[data-pin]').onclick=()=>toggleTaskFlag(t,'pinned');
      tools.querySelector('[data-quick]').onclick=()=>openTaskQuick(t.id);
    });
  }
  function toggleTaskFlag(t,key){
    t[key]=!t[key];recordActivity(t[key]?(key==='pinned'?'置顶任务':'收藏任务'):(key==='pinned'?'取消置顶':'取消收藏'),t.title,'task');
    save();renderTodo();renderBoard();if(detailId===t.id)renderDetail();
  }

  function modal(title,body,actions=''){
    $('#billModalCard').innerHTML=`<div class="modal-head"><h3>${title}</h3><button class="modal-close" data-close>${ic('i-x','ic sm')}</button></div>
      <div class="ff-modal-body">${body}</div>
      ${actions?`<div class="modal-foot">${actions}</div>`:''}`;
    $('#billModal').classList.add('open');
    $$('[data-close]').forEach(b=>b.onclick=()=>$('#billModal').classList.remove('open'));
  }
  function openColumnManager(){
    const p=proj(S.ui.boardProj);if(!p)return;
    const draw=()=>{
      modal(`${esc(p.name)} · ${tt('看板列','Board columns')}`,`<div class="column-manager">
        ${p.columns.map((c,i)=>`<div class="column-row" data-i="${i}">
          <span class="handle">⋮⋮</span><input data-name value="${esc(c.n)}" aria-label="${tt('列名','Column name')}">
          <input class="col-color" data-color type="color" value="${c.c||'#687268'}">
          <input class="wip" data-wip type="number" min="0" max="99" value="${c.wip||0}" title="WIP">
          <span style="display:flex;gap:3px"><button class="kmini" data-up title="${tt('上移','Move up')}">↑</button><button class="kmini" data-down title="${tt('下移','Move down')}">↓</button><button class="kmini" data-del title="${tt('删除','Delete')}">${ic('i-x')}</button></span>
        </div>`).join('')}
        <button class="ff-btn" id="addColumn">${ic('i-plus','ic sm')}${tt('新增看板列','Add column')}</button>
        <div class="st-sub">${tt('待排期保持为独立抽屉；其余列可自由新增、重命名、排序或删除。','Unscheduled stays in its drawer. All other columns are configurable.')}</div>
      </div>`,`<button data-close>${tt('完成','Done')}</button>`);
      $$('.column-row').forEach(row=>{
        const i=+row.dataset.i,c=p.columns[i];
        row.querySelector('[data-name]').onchange=e=>{c.n=e.target.value.trim()||c.n;save();renderBoard()};
        row.querySelector('[data-color]').onchange=e=>{c.c=e.target.value;save();renderBoard()};
        row.querySelector('[data-wip]').onchange=e=>{c.wip=Math.max(0,+e.target.value||0);save();renderBoard()};
        row.querySelector('[data-up]').onclick=()=>{if(i>0)[p.columns[i-1],p.columns[i]]=[p.columns[i],p.columns[i-1]];save();draw()};
        row.querySelector('[data-down]').onclick=()=>{if(i<p.columns.length-1)[p.columns[i+1],p.columns[i]]=[p.columns[i],p.columns[i+1]];save();draw()};
        row.querySelector('[data-del]').onclick=()=>{
          if(p.columns.length===1){toast(tt('至少保留一列','Keep at least one column'));return}
          const fallback=p.columns.find((_,x)=>x!==i),removed=p.columns.splice(i,1)[0];
          S.tasks.filter(t=>t.proj===p.id&&t.column===removed.k).forEach(t=>{t.column=fallback.k;t.done=fallback.k==='done'});
          recordActivity('删除看板列',removed.n,'kanban');save();renderAll();draw();
        };
      });
      $('#addColumn').onclick=()=>{
        if(p.columns.length>=7){toast(tt('原型最多展示 7 列','Up to 7 columns'));return}
        p.columns.push({k:'c'+Date.now().toString(36),n:tt('新阶段','New stage'),c:'#77766f',wip:0});
        recordActivity('新增看板列',p.name,'kanban');save();renderBoard();draw();
      };
    };draw();
  }
  function openCompletedList(){
    const list=S.tasks.filter(t=>t.proj===S.ui.boardProj&&t.done);
    modal(`${tt('全部已完成','All completed')} · ${list.length}`,list.map(t=>`<button class="day-item" data-task="${t.id}" style="width:100%;border:0;background:none;text-align:left"><b>${esc(t.title)}</b><small>${esc(t.doneAt||'')}</small></button>`).join('')||`<div class="ff-empty">${tt('暂无已完成任务','No completed tasks')}</div>`);
    $$('[data-task]').forEach(b=>b.onclick=()=>{$('#billModal').classList.remove('open');openDetail(+b.dataset.task)});
  }

  function taskOptions(t){
    return {projects:[{id:'',name:tt('未归类任务','Unassigned task')},...S.projects.filter(p=>!p.archived)],
      columns:t.proj?[{k:'',n:tt('仅待办','Task only')},{k:'backlog',n:tt('待排期','Unscheduled')},...((proj(t.proj)||{}).columns||[])]:[]};
  }
  function openTaskQuick(id){
    const t=S.tasks.find(x=>x.id===id);if(!t)return;const o=taskOptions(t);
    modal(tt('快速编辑任务','Quick edit task'),`<div class="bill-edit">
      <label class="full">${tt('标题','Title')}<input id="fqTitle" value="${esc(t.title)}"></label>
      <label>${tt('优先级','Priority')}<select id="fqPrio"><option value="">${tt('无','None')}</option><option value="high">${tt('高','High')}</option><option value="mid">${tt('中','Medium')}</option><option value="low">${tt('低','Low')}</option></select></label>
      <label>${tt('截止日期','Due')}<input id="fqDue" type="date" value="${t.due||''}"></label>
      <label>${tt('负责人','Assignee')}<select id="fqAsg">${S.members.map(m=>`<option value="${m.id}">${esc(m.name)}</option>`).join('')}</select></label>
      <label>${tt('项目','Project')}<select id="fqProj">${o.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
      <label class="full">${tt('看板阶段','Board stage')}<select id="fqCol">${o.columns.map(c=>`<option value="${c.k}">${esc(c.n)}</option>`).join('')}</select></label>
    </div>`,`<button id="fqCopy">${tt('复制','Duplicate')}</button><button id="fqArchive">${t.archived?tt('恢复','Restore'):tt('归档','Archive')}</button><button data-close>${tt('取消','Cancel')}</button><button class="primary" id="fqSave">${tt('保存','Save')}</button>`);
    $('#fqPrio').value=t.prio||'';$('#fqAsg').value=t.assignee||S.me;$('#fqProj').value=t.proj||'';$('#fqCol').value=t.column||'';
    $('#fqProj').onchange=e=>{
      const p=proj(e.target.value),sel=$('#fqCol');sel.innerHTML=`<option value="">${tt('仅待办','Task only')}</option>${p?`<option value="backlog">${tt('待排期','Unscheduled')}</option>`:''}${p?(p.columns||[]).map(c=>`<option value="${c.k}">${esc(c.n)}</option>`).join(''):''}`;
    };
    $('#fqSave').onclick=()=>{
      const before=clone(t);t.title=$('#fqTitle').value.trim()||t.title;window.FastFlowUI?.setTaskPriority?.(t,$('#fqPrio').value||null);t.due=$('#fqDue').value||null;
      t.assignee=$('#fqAsg').value;t.proj=$('#fqProj').value||null;t.column=t.proj?($('#fqCol').value||null):null;
      t.done=t.column==='done';t.doneAt=t.done?(t.doneAt||TODAY):null;recordActivity('快速编辑任务',t.title,'task');save();
      $('#billModal').classList.remove('open');setUndo(tt('任务已更新','Task updated'),()=>Object.assign(t,before));renderAll();
    };
    $('#fqCopy').onclick=()=>{const copy=clone(t);copy.id=++S.seq;copy.title=t.title+' · '+tt('副本','Copy');copy.done=false;copy.doneAt=null;S.tasks.push(copy);save();$('#billModal').classList.remove('open');renderAll();toast(tt('已复制任务','Task duplicated'))};
    $('#fqArchive').onclick=()=>{t.archived=!t.archived;save();$('#billModal').classList.remove('open');renderAll();toast(t.archived?tt('已归档','Archived'):tt('已恢复','Restored'))};
  }

  function selectedTaskIds(){return $$('.select-box.on').map(x=>+x.dataset.id)}
  function installBatchActions(){
    const bar=$('#batchBar');
    if(!$('#batchPriority'))$('#batchMove').insertAdjacentHTML('afterend',`<button id="batchPriority">${tt('优先级','Priority')}</button><button id="batchAssignee">${tt('负责人','Assignee')}</button>`);
    $('#batchPriority').onclick=()=>showDropdown($('#batchPriority'),[['high',tt('高优先级','High')],['mid',tt('中优先级','Medium')],['low',tt('低优先级','Low')],['',tt('无优先级','None')]].map(([v,n])=>({label:n,pick:()=>{
      const ids=selectedTaskIds(),before=clone(S.tasks);ids.forEach(id=>{const t=S.tasks.find(x=>x.id===id);if(t)window.FastFlowUI?.setTaskPriority?.(t,v||null)});save();$('#batchCancel').click();setUndo(tt('已批量更新优先级','Priority updated'),()=>{S.tasks=before});renderAll();
    }})));
    $('#batchAssignee').onclick=()=>showDropdown($('#batchAssignee'),S.members.map(m=>({label:m.name,pick:()=>{
      const ids=selectedTaskIds(),before=clone(S.tasks);ids.forEach(id=>{const t=S.tasks.find(x=>x.id===id);if(t)t.assignee=m.id});save();$('#batchCancel').click();setUndo(tt('已批量更新负责人','Assignee updated'),()=>{S.tasks=before});renderAll();
    }})));
    $('#batchDone').onclick=()=>batchMutation(tt('已批量完成','Tasks completed'),t=>{t.done=true;t.doneAt=TODAY;if(t.column)t.column=doneColumnFor(t.proj);nextOccurrence(t)});
    $('#batchArchive').onclick=()=>batchMutation(tt('已批量归档','Tasks archived'),t=>t.archived=true);
    $('#batchDelete').onclick=()=>{const ids=selectedTaskIds(),before=clone(S.tasks);S.tasks=S.tasks.filter(t=>!ids.includes(t.id));recordActivity('批量删除',`${ids.length} 个任务`,'task');save();$('#batchCancel').click();renderAll();setUndo(tt('已删除选中任务','Tasks deleted'),()=>{S.tasks=before})};
    $('#batchMove').onclick=()=>{syncBoardColumns();showDropdown($('#batchMove'),[{k:'backlog',n:tt('待排期','Unscheduled')},...COLS].map(c=>({label:c.n,pick:()=>batchMutation(tt('已批量移动','Tasks moved'),t=>{t.column=c.k;t.done=c.k==='done';t.doneAt=t.done?TODAY:null})})))};
  }
  function batchMutation(label,mutate){
    const ids=selectedTaskIds(),before=clone(S.tasks);ids.forEach(id=>{const t=S.tasks.find(x=>x.id===id);if(t)mutate(t)});
    recordActivity(label,`${ids.length} 个任务`,'task');save();$('#batchCancel').click();renderAll();setUndo(label,()=>{S.tasks=before});
  }

  function nextOccurrence(t){
    if(!t.repeat||t.repeat==='none'||t.recurrenceSpawned)return null;
    const copy=clone(t);copy.id=++S.seq;copy.done=false;copy.doneAt=null;copy.recurrenceSpawned=false;
    const base=t.repeatMode==='fixed'?(t.due||TODAY):TODAY;
    const n=t.repeatInterval||1;
    if(t.repeat==='daily')copy.due=dayOffset(base,n);
    else if(t.repeat==='weekly')copy.due=dayOffset(base,n*7);
    else if(t.repeat==='monthly'){const d=new Date(base);d.setMonth(d.getMonth()+n);copy.due=iso(d)}
    else copy.due=dayOffset(base,n);
    copy.start=copy.due;t.recurrenceSpawned=true;S.tasks.push(copy);
    recordActivity('生成重复任务',copy.title,'task');return copy;
  }
  const baseToggleDoneFF=toggleDone;
  toggleDone=function(id){
    const before=clone(S.tasks),t=S.tasks.find(x=>x.id===id),was=t&&t.done;baseToggleDoneFF(id);
    if(t&&t.done&&t.proj&&!columnsFor(t.proj).some(c=>c.k===t.column))t.column=doneColumnFor(t.proj);
    if(t&&!was&&t.done&&nextOccurrence(t)){save();renderAll();toast(tt('已完成，并生成下一次任务','Completed and next task created'))}
    setUndo(t&&t.done?tt('任务已完成','Task completed'):tt('任务已恢复','Task reopened'),()=>{S.tasks=before});
  };
  const baseMoveCardFF=moveCard;
  moveCard=function(id,col){
    const before=clone(S.tasks),t=S.tasks.find(x=>x.id===id),was=t&&t.done;baseMoveCardFF(id,col);
    if(t&&!was&&t.done&&nextOccurrence(t)){save();renderAll()}
    setUndo(tt('卡片已移动','Card moved'),()=>{S.tasks=before});
  };

  const baseRenderDetailFF=renderDetail;
  renderDetail=function(){
    baseRenderDetailFF();
    const t=S.tasks.find(x=>x.id===detailId),panel=$('#detailPanel');if(!t||!panel)return;
    panel.querySelector('.repeat-row')?.remove();
    const danger=panel.querySelector('.d-danger');if(!danger)return;
    const o=taskOptions(t);
    const section=document.createElement('div');section.className='d-sec ff-detail-extra';
    const linkCount=(t.links||[]).length+(t.attachments||[]).length;
    section.innerHTML=`<div class="detail-actions">
      <button data-favorite class="${t.favorite?'on':''}">${ic('i-spark','ic sm')}${t.favorite?tt('已收藏','Favorited'):tt('收藏','Favorite')}</button>
      <button data-pinned class="${t.pinned?'on':''}">${ic('i-pin','ic sm')}${t.pinned?tt('已置顶','Pinned'):tt('置顶','Pin')}</button>
      <button data-copy>${ic('i-split','ic sm')}${tt('复制','Duplicate')}</button>
    </div>
    <details class="ff-disclosure">
      <summary><span>${ic('i-sliders','ic sm')}${tt('工作属性','Work properties')}</span><small>${esc((taskProject(t)||{}).name||tt('未归属','Unassigned'))} · ${esc((columnsFor(t.proj).find(c=>c.k===t.column)||{}).n||COL_NAME[t.column]||tt('未排期','Unscheduled'))}</small></summary>
      <div class="ff-disclosure-body"><div class="repeat-config">
        <select class="ff-select" id="ffProject">${o.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select>
        <select class="ff-select" id="ffColumn">${o.columns.map(c=>`<option value="${c.k}">${esc(c.n)}</option>`).join('')}</select>
        <select class="ff-select" id="ffRepeat"><option value="none">${tt('不重复','No repeat')}</option><option value="daily">${tt('每天','Daily')}</option><option value="weekly">${tt('每周','Weekly')}</option><option value="monthly">${tt('每月','Monthly')}</option><option value="custom">${tt('自定义天数','Custom days')}</option></select>
        <input class="ff-input" id="ffRepeatInterval" type="number" min="1" max="365" value="${t.repeatInterval||1}" title="${tt('间隔','Interval')}">
        <select class="ff-select" id="ffRepeatMode"><option value="after-complete">${tt('完成后计算','After completion')}</option><option value="fixed">${tt('按固定日期','Fixed date')}</option></select>
        <button class="ff-btn" id="ffManageFields">${tt('管理自定义字段','Manage fields')}</button>
      </div><div class="field-list" id="ffFieldList">${S.customFields.map(f=>fieldHtml(t,f)).join('')}</div></div>
    </details>
    <details class="ff-disclosure">
      <summary><span>${ic('i-link','ic sm')}${tt('附件与链接','Attachments & links')}</span><small>${linkCount?`${linkCount} ${tt('项','items')}`:tt('暂无','None')}</small></summary>
      <div class="ff-disclosure-body"><div class="link-list">${(t.links||[]).map((l,i)=>`<div class="link-item"><a href="${esc(l.url)}" target="_blank">${esc(l.title||l.url)}</a><button class="kmini" data-link-del="${i}">${ic('i-x')}</button></div>`).join('')}
        ${(t.attachments||[]).map((a,i)=>`<div class="link-item"><span>${ic('i-archive','ic sm')}</span><a>${esc(a.name)}</a><small>${esc(a.size||'')}</small><button class="kmini" data-file-del="${i}">${ic('i-x')}</button></div>`).join('')}</div>
        <div class="ff-inline-actions"><button class="ff-btn" id="ffAddLink">${ic('i-link','ic sm')}${tt('添加链接','Add link')}</button><button class="ff-btn" id="ffAddFile">${ic('i-archive','ic sm')}${tt('添加附件','Add attachment')}</button><input id="ffFileInput" type="file" multiple hidden></div>
      </div>
    </details>`;
    danger.before(section);
    $('#ffProject').value=t.proj||'';$('#ffColumn').value=t.column||'';$('#ffRepeat').value=t.repeat||'none';$('#ffRepeatMode').value=t.repeatMode||'after-complete';
    section.querySelector('[data-favorite]').onclick=()=>toggleTaskFlag(t,'favorite');
    section.querySelector('[data-pinned]').onclick=()=>toggleTaskFlag(t,'pinned');
    section.querySelector('[data-copy]').onclick=()=>{const n=clone(t);n.id=++S.seq;n.title+=' · '+tt('副本','Copy');n.done=false;n.doneAt=null;S.tasks.push(n);save();renderAll();toast(tt('已复制','Duplicated'))};
    $('#ffProject').onchange=e=>{t.proj=e.target.value||null;t.column=null;save();renderDetail();renderAll()};
    $('#ffColumn').onchange=e=>{t.column=e.target.value||null;t.done=t.column==='done';save();renderAll()};
    $('#ffRepeat').onchange=e=>{t.repeat=e.target.value;save()};
    $('#ffRepeatInterval').onchange=e=>{t.repeatInterval=Math.max(1,+e.target.value||1);save()};
    $('#ffRepeatMode').onchange=e=>{t.repeatMode=e.target.value;save()};
    $('#ffManageFields').onclick=openFieldManager;
    section.querySelectorAll('[data-field]').forEach(el=>el.onchange=()=>{t.custom[el.dataset.field]=el.value;save()});
    section.querySelectorAll('[data-link-del]').forEach(b=>b.onclick=()=>{t.links.splice(+b.dataset.linkDel,1);save();renderDetail()});
    section.querySelectorAll('[data-file-del]').forEach(b=>b.onclick=()=>{t.attachments.splice(+b.dataset.fileDel,1);save();renderDetail()});
    $('#ffAddLink').onclick=()=>openAddLink(t);
    $('#ffAddFile').onclick=()=>$('#ffFileInput').click();
    $('#ffFileInput').onchange=e=>{[...e.target.files].forEach(f=>t.attachments.push({name:f.name,size:formatSize(f.size),type:f.type}));save();renderDetail();toast(tt('附件已加入原型数据','Attachment added'))};
    if($('#addTag'))$('#addTag').onclick=()=>showDropdown($('#addTag'),[
      ...S.tags.map(tag=>({label:`${(t.tags||[]).includes(tag.name)?'✓ ':''}<span class="tag-dot" style="--tag-color:${tagDisplayColor(tag,t)}"></span>${esc(tag.name)}`,pick:()=>{t.tags=t.tags||[];t.tags.includes(tag.name)?t.tags=t.tags.filter(x=>x!==tag.name):t.tags.push(tag.name);save();renderDetail();renderAll()}})),
      {label:tt('管理标签…','Manage tags…'),pick:openTagManager}
    ]);
    applyTagColors(panel);
  };
  const baseRenderDetailConversationFF=renderDetail;
  renderDetail=function(){
    const freshOpen=!$('#detailPanel')?.classList.contains('open');
    if(freshOpen||FF.lastDetailId!==detailId){
      FF.lastDetailId=detailId;FF.detailPopover=null;FF.composerOpen=false;
    }
    baseRenderDetailConversationFF();
    const t=S.tasks.find(x=>x.id===detailId),panel=$('#detailPanel');if(!t||!panel)return;
    panel.classList.add('ff-conversation-detail');
    panel.classList.toggle('composer-open',FF.composerOpen);
    panel.querySelector('.ff-detail-extra')?.remove();
    const danger=panel.querySelector('.d-danger');if(!danger)return;
    const o=taskOptions(t);
    const linkCount=(t.links||[]).length+(t.attachments||[]).length;
    const subSection=panel.querySelector('#dSubs')?.closest('.d-sec');
    const tagSection=panel.querySelector('#v5Tags')?.closest('.d-sec');
    const comments=panel.querySelector('.d-comments');
    const input=panel.querySelector('.d-input');
    const settings=document.createElement('section');settings.className='detail-tool-source';settings.dataset.toolSource='settings';
    settings.innerHTML=`<div class="tool-section-heading"><div><b>${tt('卡片设置','Card settings')}</b><small>${tt('决定卡片放在哪里，以及何时再次出现','Controls where the card lives and when it returns')}</small></div></div>
      <div class="card-setting-grid">
        <label><span>${tt('所属项目','Project')}</span><small>${tt('卡片归属的工作项目','The project this card belongs to')}</small><select class="ff-select" id="ffProjectConversation">${o.projects.map(p=>`<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label>
        <label><span>${tt('看板阶段','Board stage')}</span><small>${tt('决定卡片显示在哪一列','The column where this card appears')}</small><select class="ff-select" id="ffColumnConversation">${o.columns.map(c=>`<option value="${c.k}">${esc(c.n)}</option>`).join('')}</select></label>
      </div>
      <details class="card-settings-advanced">
        <summary><span>${tt('重复与自定义字段','Repeat & custom fields')}</span><small>${tt('按需展开','Expand when needed')}</small></summary>
        <div class="card-settings-advanced-body">
          <div class="repeat-config labelled">
            <label><span>${tt('重复方式','Repeat')}</span><select class="ff-select" id="ffRepeatConversation"><option value="none">${tt('不重复','No repeat')}</option><option value="daily">${tt('每天','Daily')}</option><option value="weekly">${tt('每周','Weekly')}</option><option value="monthly">${tt('每月','Monthly')}</option><option value="custom">${tt('自定义天数','Custom days')}</option></select></label>
            <label><span>${tt('间隔','Interval')}</span><input class="ff-input" id="ffRepeatIntervalConversation" type="number" min="1" max="365" value="${t.repeatInterval||1}"></label>
            <label><span>${tt('计算基准','Schedule basis')}</span><select class="ff-select" id="ffRepeatModeConversation"><option value="after-complete">${tt('完成后计算','After completion')}</option><option value="fixed">${tt('按固定日期','Fixed date')}</option></select></label>
          </div>
          <div class="field-list" id="ffFieldListConversation">${S.customFields.map(f=>fieldHtml(t,f)).join('')}</div>
          <button class="ff-btn subtle" id="ffManageFieldsConversation">${ic('i-sliders','ic sm')}${tt('管理自定义字段','Manage custom fields')}</button>
        </div>
      </details>`;
    const attachments=document.createElement('section');attachments.className='detail-tool-source';attachments.dataset.toolSource='attachments';
    attachments.innerHTML=`<div class="tool-section-heading"><div><b>${tt('附件与链接','Attachments & links')}</b><small>${linkCount?`${linkCount} ${tt('项内容','items')}`:tt('把文档、设计稿和外部资料放在这里','Keep documents and references here')}</small></div></div>
      <div class="link-list">${(t.links||[]).map((l,i)=>`<div class="link-item"><a href="${esc(l.url)}" target="_blank">${esc(l.title||l.url)}</a><button class="kmini" data-link-del="${i}" aria-label="${tt('删除链接','Remove link')}">${ic('i-x')}</button></div>`).join('')}
      ${(t.attachments||[]).map((a,i)=>`<div class="link-item"><span>${ic('i-archive','ic sm')}</span><a>${esc(a.name)}</a><small>${esc(a.size||'')}</small><button class="kmini" data-file-del="${i}" aria-label="${tt('删除附件','Remove attachment')}">${ic('i-x')}</button></div>`).join('')}</div>
      ${linkCount?'':`<div class="tool-empty">${ic('i-link','ic')}<span>${tt('尚未添加附件或链接','No attachments or links yet')}</span></div>`}
      <div class="ff-inline-actions"><button class="ff-btn" id="ffAddLinkConversation">${ic('i-link','ic sm')}${tt('添加链接','Add link')}</button><button class="ff-btn" id="ffAddFileConversation">${ic('i-archive','ic sm')}${tt('添加附件','Add attachment')}</button><input id="ffFileInputConversation" type="file" multiple hidden></div>`;
    const shell=document.createElement('div');shell.className='detail-tool-shell';
    shell.innerHTML=`<div class="detail-tool-dock" role="toolbar" aria-label="${tt('卡片工具','Card tools')}">
      <button data-detail-tool="tags">${ic('i-tag','ic sm')}<span>${tt('标签','Tags')}</span><em>${(t.tags||[]).length||''}</em></button>
      <button data-detail-tool="subtasks">${ic('i-list','ic sm')}<span>${tt('子任务','Subtasks')}</span><em>${(t.subs||[]).length||''}</em></button>
      <button data-detail-tool="settings">${ic('i-sliders','ic sm')}<span>${tt('卡片设置','Settings')}</span></button>
      <button data-detail-tool="attachments">${ic('i-link','ic sm')}<span>${tt('附件','Files')}</span><em>${linkCount||''}</em></button>
    </div>
    <div class="detail-tool-popover" role="dialog" aria-modal="false" aria-hidden="true">
      <div class="detail-tool-popover-head"><b></b><button class="kmini" data-tool-close aria-label="${tt('关闭','Close')}">${ic('i-x')}</button></div>
      <div class="detail-tool-popover-body"></div>
    </div>`;
    const props=panel.querySelector('.d-props');(props||panel.querySelector('.d-src')||panel.querySelector('.d-head')).after(shell);
    const toolBody=shell.querySelector('.detail-tool-popover-body');
    if(tagSection){tagSection.classList.add('detail-tool-source');tagSection.dataset.toolSource='tags';toolBody.appendChild(tagSection)}
    if(subSection){subSection.classList.add('detail-tool-source');subSection.dataset.toolSource='subtasks';toolBody.appendChild(subSection)}
    settings.appendChild(danger);toolBody.append(settings,attachments);
    const projectSelect=settings.querySelector('#ffProjectConversation'),columnSelect=settings.querySelector('#ffColumnConversation');
    const repeatSelect=settings.querySelector('#ffRepeatConversation'),repeatMode=settings.querySelector('#ffRepeatModeConversation');
    projectSelect.value=t.proj||'';columnSelect.value=t.column||'';repeatSelect.value=t.repeat||'none';repeatMode.value=t.repeatMode||'after-complete';
    projectSelect.onchange=e=>{t.proj=e.target.value||null;t.column=null;FF.detailPopover='settings';save();renderDetail();renderAll()};
    columnSelect.onchange=e=>{t.column=e.target.value||null;t.done=t.column==='done';save();renderAll()};
    repeatSelect.onchange=e=>{t.repeat=e.target.value;save()};
    settings.querySelector('#ffRepeatIntervalConversation').onchange=e=>{t.repeatInterval=Math.max(1,+e.target.value||1);save()};
    repeatMode.onchange=e=>{t.repeatMode=e.target.value;save()};
    settings.querySelector('#ffManageFieldsConversation').onclick=openFieldManager;
    settings.querySelectorAll('[data-field]').forEach(el=>el.onchange=()=>{t.custom[el.dataset.field]=el.value;save()});
    attachments.querySelectorAll('[data-link-del]').forEach(b=>b.onclick=()=>{t.links.splice(+b.dataset.linkDel,1);FF.detailPopover='attachments';save();renderDetail()});
    attachments.querySelectorAll('[data-file-del]').forEach(b=>b.onclick=()=>{t.attachments.splice(+b.dataset.fileDel,1);FF.detailPopover='attachments';save();renderDetail()});
    attachments.querySelector('#ffAddLinkConversation').onclick=()=>{FF.detailPopover='attachments';openAddLink(t)};
    attachments.querySelector('#ffAddFileConversation').onclick=()=>attachments.querySelector('#ffFileInputConversation').click();
    attachments.querySelector('#ffFileInputConversation').onchange=e=>{[...e.target.files].forEach(f=>t.attachments.push({name:f.name,size:formatSize(f.size),type:f.type}));FF.detailPopover='attachments';save();renderDetail();toast(tt('附件已加入原型数据','Attachment added'))};
    if($('#addTag'))$('#addTag').onclick=()=>showDropdown($('#addTag'),[
      ...S.tags.map(tag=>({label:`${(t.tags||[]).includes(tag.name)?'✓':''}<span class="tag-dot" style="--tag-color:${tagDisplayColor(tag,t)}"></span>${esc(tag.name)}`,pick:()=>{t.tags=t.tags||[];t.tags.includes(tag.name)?t.tags=t.tags.filter(x=>x!==tag.name):t.tags.push(tag.name);FF.detailPopover='tags';save();renderDetail();renderAll()}})),
      {label:tt('管理标签…','Manage tags…'),pick:openTagManager}
    ]);
    const popover=shell.querySelector('.detail-tool-popover');
    const toolNames={tags:tt('标签','Tags'),subtasks:tt('子任务','Subtasks'),settings:tt('卡片设置','Card settings'),attachments:tt('附件与链接','Attachments & links')};
    const setTool=(name,force=false)=>{
      const next=!force&&FF.detailPopover===name?null:name;FF.detailPopover=next;
      shell.querySelectorAll('[data-detail-tool]').forEach(b=>{const on=b.dataset.detailTool===next;b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on))});
      toolBody.querySelectorAll('[data-tool-source]').forEach(source=>source.classList.toggle('active',source.dataset.toolSource===next));
      popover.classList.toggle('open',!!next);popover.setAttribute('aria-hidden',String(!next));
      popover.querySelector('.detail-tool-popover-head b').textContent=next?toolNames[next]:'';
    };
    shell.querySelectorAll('[data-detail-tool]').forEach(b=>b.onclick=()=>setTool(b.dataset.detailTool));
    shell.querySelector('[data-tool-close]').onclick=()=>setTool(null,true);
    if(FF.detailPopover&&toolNames[FF.detailPopover])setTool(FF.detailPopover,true);
    if(comments){
      comments.classList.add('conversation-stream');
      const conversationTitle=comments.querySelector('.ds-title');
      if(conversationTitle)conversationTitle.innerHTML=`${ic('i-msg','ic sm')}<span>${tt('沟通上下文','Conversation')}</span><small>${t.comments.length?`${t.comments.length} ${tt('条消息','messages')}`:tt('等待第一条消息','Start the conversation')}</small>`;
      const projectName=(taskProject(t)||{}).name||tt('未归属项目','No project');
      const columnName=(columnsFor(t.proj).find(c=>c.k===t.column)||{}).n||COL_NAME[t.column]||tt('待排期','Unscheduled');
      const owner=(member(t.assignee)||{}).name||tt('未指定','Unassigned');
      conversationTitle?.insertAdjacentHTML('afterend',`<div class="conversation-context"><span>${ic('i-kanban','ic sm')}${esc(projectName)} · ${esc(columnName)}</span><span>${ic('i-user','ic sm')}${esc(owner)}</span></div>`);
      const mentionNames=S.members.map(m=>m.name).filter(Boolean).sort((a,b)=>b.length-a.length);
      if(mentionNames.length){
        const mentionPattern=new RegExp(`@(${mentionNames.map(name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})(?=\\s|$|[，。！？,.!?])`,'g');
        comments.querySelectorAll('.c-text').forEach(textEl=>{
          const text=textEl.textContent,fragment=document.createDocumentFragment();let cursor=0;
          for(const match of text.matchAll(mentionPattern)){
            fragment.append(document.createTextNode(text.slice(cursor,match.index)));
            const token=document.createElement('span');token.className='mention-token';token.textContent=match[0];fragment.append(token);
            cursor=match.index+match[0].length;
          }
          fragment.append(document.createTextNode(text.slice(cursor)));textEl.replaceChildren(fragment);
        });
      }
    }
    if(input){
      const commentInput=panel.querySelector('#dComment');
      const mentionBox=document.createElement('div');mentionBox.className='mention-suggestions';mentionBox.id='mentionSuggestions';mentionBox.setAttribute('role','listbox');mentionBox.setAttribute('aria-label',tt('选择要提及的成员','Choose a member to mention'));input.before(mentionBox);
      const mentionState={items:[],index:0,start:0,end:0};
      const hideMentions=()=>{mentionState.items=[];mentionBox.classList.remove('open');mentionBox.innerHTML='';commentInput?.setAttribute('aria-expanded','false')};
      const pickMention=m=>{
        if(!commentInput||!m)return;
        const before=commentInput.value.slice(0,mentionState.start),after=commentInput.value.slice(mentionState.end);
        const inserted=`@${m.name} `;commentInput.value=before+inserted+after;
        const caret=before.length+inserted.length;commentInput.setSelectionRange(caret,caret);hideMentions();commentInput.focus();
      };
      const drawMentions=()=>{
        if(!commentInput)return;
        const caret=commentInput.selectionStart??commentInput.value.length;
        const head=commentInput.value.slice(0,caret),match=head.match(/(?:^|\s)@([^\s@]*)$/);
        if(!match){hideMentions();return}
        const query=match[1].toLocaleLowerCase();
        mentionState.start=caret-match[1].length-1;mentionState.end=caret;
        mentionState.items=S.members.filter(m=>m.id!==S.me&&(!query||m.name.toLocaleLowerCase().includes(query)||(m.role||'').toLocaleLowerCase().includes(query))).slice(0,6);
        mentionState.index=Math.min(mentionState.index,Math.max(0,mentionState.items.length-1));
        if(!mentionState.items.length){hideMentions();return}
        mentionBox.innerHTML=mentionState.items.map((m,i)=>`<button type="button" role="option" aria-selected="${i===mentionState.index}" class="${i===mentionState.index?'active':''}" data-mention-index="${i}"><span class="avatar sm av-${m.av}">${esc(m.ini||m.name[0])}</span><span><b>${esc(m.name)}</b><small>${esc(m.role||tt('团队成员','Team member'))}</small></span><em>@${esc(m.name)}</em></button>`).join('');
        mentionBox.classList.add('open');commentInput.setAttribute('aria-expanded','true');commentInput.setAttribute('aria-controls',mentionBox.id);
        mentionBox.querySelectorAll('[data-mention-index]').forEach(b=>{b.onmousedown=e=>e.preventDefault();b.onclick=()=>pickMention(mentionState.items[+b.dataset.mentionIndex])});
      };
      const composer=document.createElement('button');composer.id='conversationComposerToggle';composer.className='conversation-compose-toggle';composer.setAttribute('aria-label',tt('写一条消息','Write a message'));composer.setAttribute('aria-expanded',String(FF.composerOpen));composer.innerHTML=ic(FF.composerOpen?'i-x':'i-msg','ic');
      input.after(composer);
      composer.onclick=()=>{FF.composerOpen=!FF.composerOpen;panel.classList.toggle('composer-open',FF.composerOpen);composer.setAttribute('aria-expanded',String(FF.composerOpen));composer.innerHTML=ic(FF.composerOpen?'i-x':'i-msg','ic');if(FF.composerOpen)setTimeout(()=>commentInput?.focus(),120);else hideMentions()};
      panel.querySelector('#dSend')?.addEventListener('click',()=>{if(commentInput?.value.trim()){hideMentions();FF.composerOpen=false}},true);
      commentInput?.addEventListener('input',()=>{mentionState.index=0;drawMentions()});
      commentInput?.addEventListener('click',drawMentions);
      commentInput?.addEventListener('keydown',e=>{
        if(mentionBox.classList.contains('open')){
          if(e.key==='ArrowDown'||e.key==='ArrowUp'){
            e.preventDefault();e.stopImmediatePropagation();
            mentionState.index=(mentionState.index+(e.key==='ArrowDown'?1:-1)+mentionState.items.length)%mentionState.items.length;drawMentions();return;
          }
          if(e.key==='Enter'||e.key==='Tab'){
            e.preventDefault();e.stopImmediatePropagation();pickMention(mentionState.items[mentionState.index]);return;
          }
          if(e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();hideMentions();return}
        }
        if(e.key==='Enter'&&e.target.value.trim()){hideMentions();FF.composerOpen=false}
      },true);
    }
    applyTagColors(panel);
  };

  const baseCloseDetailConversationFF=closeDetail;
  closeDetail=function(){
    FF.detailPopover=null;FF.composerOpen=false;FF.lastDetailId=null;
    baseCloseDetailConversationFF();
  };

  function fieldHtml(t,f){
    const v=t.custom[f.id]||'';
    const input=f.type==='select'?`<select class="ff-select" data-field="${f.id}"><option value=""></option>${(f.options||[]).map(x=>`<option ${x===v?'selected':''}>${esc(x)}</option>`).join('')}</select>`
      :`<input class="ff-input" data-field="${f.id}" type="${f.type==='date'?'date':'text'}" value="${esc(v)}">`;
    return `<div class="field-row"><label>${esc(f.name)}</label>${input}</div>`;
  }
  const formatSize=n=>n>1048576?(n/1048576).toFixed(1)+' MB':Math.max(1,Math.round(n/1024))+' KB';
  function openAddLink(t){
    modal(tt('添加外部链接','Add external link'),`<div class="bill-edit"><label class="full">${tt('链接名称','Link title')}<input id="flTitle" placeholder="Figma / 文档 / Issue"></label><label class="full">URL<input id="flUrl" placeholder="https://"></label></div>`,`<button data-close>${tt('取消','Cancel')}</button><button class="primary" id="flSave">${tt('添加','Add')}</button>`);
    $('#flSave').onclick=()=>{let url=$('#flUrl').value.trim();if(!url)return;if(!/^https?:\/\//i.test(url))url='https://'+url;t.links.push({title:$('#flTitle').value.trim()||url,url});save();$('#billModal').classList.remove('open');renderDetail()};
  }

  function openFieldManager(){
    const draw=()=>{
      modal(tt('自定义字段','Custom fields'),`<div class="column-manager">${S.customFields.map((f,i)=>`<div class="column-row" data-field-row="${i}"><span class="handle">⋮⋮</span><input data-fname value="${esc(f.name)}"><select data-ftype><option value="text">${tt('文本','Text')}</option><option value="date">${tt('日期','Date')}</option><option value="select">${tt('选项','Select')}</option></select><input class="wip" data-fopts value="${esc((f.options||[]).join(','))}" placeholder="${tt('选项','Options')}"><button class="kmini" data-fdel>${ic('i-x')}</button></div>`).join('')}<button class="ff-btn" id="newField">${ic('i-plus','ic sm')}${tt('新增字段','Add field')}</button></div>`,`<button data-close>${tt('完成','Done')}</button>`);
      $$('[data-field-row]').forEach(row=>{const f=S.customFields[+row.dataset.fieldRow];row.querySelector('[data-ftype]').value=f.type;
        row.querySelector('[data-fname]').onchange=e=>{f.name=e.target.value.trim()||f.name;save()};
        row.querySelector('[data-ftype]').onchange=e=>{f.type=e.target.value;save()};
        row.querySelector('[data-fopts]').onchange=e=>{f.options=e.target.value.split(',').map(x=>x.trim()).filter(Boolean);save()};
        row.querySelector('[data-fdel]').onclick=()=>{S.customFields=S.customFields.filter(x=>x.id!==f.id);S.tasks.forEach(t=>delete t.custom[f.id]);save();draw()};
      });
      $('#newField').onclick=()=>{S.customFields.push({id:'f'+Date.now().toString(36),name:tt('新字段','New field'),type:'text',options:[]});save();draw()};
    };draw();
  }
  function tagInfo(name){return S.tags.find(t=>t.name===name)}
  function tagDisplayColor(tag,task=null){
    if(!tag)return PRIORITY_COLORS.none;
    if(tag.colorMode==='followPriority'&&task)return window.FastFlowUI?.priorityColor?.(task.prio)||tag.color;
    return validHex(tag.color)?tag.color:PRIORITY_COLORS.none;
  }
  function tagModeText(tag){return tag.colorMode==='followPriority'?tt('跟随优先级','Follows priority'):tt('自定义颜色','Custom color')}
  function applyTagColors(root=document,task=null){
    const detail=$('#detailPanel');
    const contextualTask=task||(root===detail&&detailId>0?S.tasks.find(item=>item.id===detailId):null);
    root.querySelectorAll?.('.tag-chip').forEach(chip=>{
      const button=chip.querySelector('[data-tag],[data-note-tag]');
      const name=button?.dataset.tag||button?.dataset.noteTag||[...chip.childNodes].find(n=>n.nodeType===Node.TEXT_NODE)?.nodeValue?.trim();
      const tag=tagInfo(name);if(!tag)return;
      const color=tagDisplayColor(tag,contextualTask);
      chip.classList.add('has-color');chip.style.setProperty('--tag-color',color);
      const dot=chip.querySelector('.tag-dot');
      if(dot)dot.style.setProperty('--tag-color',color);
      else chip.insertAdjacentHTML('afterbegin',`<span class="tag-dot" style="--tag-color:${color}"></span>`);
    });
    root.querySelectorAll?.('.note-tags span').forEach(chip=>{
      const tag=tagInfo(chip.textContent.trim());if(!tag)return;
      const color=tagDisplayColor(tag);
      chip.style.setProperty('--tag-color',color);
      const dot=chip.querySelector('.tag-dot');
      if(dot)dot.style.setProperty('--tag-color',color);
      else chip.insertAdjacentHTML('afterbegin',`<span class="tag-dot" style="--tag-color:${color}"></span>`);
    });
    const noteAdd=root.querySelector?.('#noteTagAdd');
    if(noteAdd)noteAdd.onclick=e=>showDropdown(e.currentTarget,[
      ...S.tags.map(tag=>({label:`<span class="tag-dot" style="--tag-color:${tagDisplayColor(tag)}"></span>${esc(tag.name)}`,pick:()=>{
        const n=S.notes.find(x=>x.id===Math.abs(detailId));if(!n)return;n.tags=n.tags||[];if(!n.tags.includes(tag.name))n.tags.push(tag.name);save();window.snapdoOpenNote?.(n.id);window.snapdoRenderNotes?.();
      }})),{label:tt('管理标签…','Manage tags…'),pick:openTagManager}
    ]);
  }
  function priorityPalette(){return {...PRIORITY_COLORS,...(S.workspace?.uiPolicy?.priorityPalette||{})}}
  function openPriorityPalette(returnTo='tags'){
    const draft=priorityPalette();
    const refresh=key=>{
      const color=validHex(draft[key])?draft[key]:PRIORITY_COLORS[key];
      $(`[data-priority-picker="${key}"]`).value=color;
      $(`[data-priority-hex="${key}"]`).value=color;
      $(`[data-priority-preview="${key}"]`).style.setProperty('--priority-swatch',color);
    };
    modal(tt('优先级色板','Priority palette'),`<div class="priority-palette-editor">
      <p>${tt('优先级统一决定看板卡片的轻底色、左侧色条、边框与标记。调整这里会同步更新待办、看板、详情，以及跟随优先级的标签。','Priority consistently controls the Kanban card tint, left rail, border, and marker. Changes update task lists, boards, details, and priority-following tags.')}</p>
      ${[['high',tt('高优先级','High priority')],['mid',tt('中优先级','Medium priority')],['low',tt('低优先级','Low priority')],['none',tt('无优先级','No priority')]].map(([key,label])=>`<div class="priority-color-row" data-priority-preview="${key}" style="--priority-swatch:${draft[key]}"><span><i></i>${label}</span><input type="color" data-priority-picker="${key}" value="${draft[key]}"><input class="ff-input" data-priority-hex="${key}" value="${draft[key]}" maxlength="7" aria-label="${label} ${tt('颜色','Color')}"></div>`).join('')}
    </div>`,`<button data-close>${tt('取消','Cancel')}</button><button class="primary" id="priorityPaletteSave">${tt('保存','Save')}</button>`);
    PRIORITY_KEYS.forEach(key=>{
      const picker=$(`[data-priority-picker="${key}"]`),hex=$(`[data-priority-hex="${key}"]`);
      picker.oninput=e=>{draft[key]=e.target.value;refresh(key)};
      hex.onchange=e=>{const next=e.target.value.trim();if(!validHex(next)){toast(tt('请输入 6 位 HEX 颜色','Enter a 6-digit HEX color'));refresh(key);return}draft[key]=next.toLowerCase();refresh(key)};
    });
    $('#priorityPaletteSave').onclick=()=>{
      S.workspace=S.workspace||{id:'main',name:'快流团队空间'};S.workspace.uiPolicy=S.workspace.uiPolicy||{};
      S.workspace.uiPolicy.priorityPalette={...draft};window.FastFlowUI?.syncPriorityPalette?.();
      recordActivity('更新优先级色板',tt('高 / 中 / 低 / 无优先级','High / medium / low / none'),'settings');save();renderAll();
      if(returnTo==='settings'){$('#billModal').classList.remove('open');renderSettings()}
      else openTagManager();
      toast(tt('优先级颜色已保存','Priority colors saved'));
    };
  }
  function openTagManager(){
    const usage=name=>S.tasks.filter(t=>(t.tags||[]).includes(name)).length+S.notes.filter(n=>(n.tags||[]).includes(name)).length;
    modal(tt('标签管理','Tag manager'),`<div class="tag-manager-list">
      ${S.tags.map(tag=>`<button class="tag-manager-row" data-tag-edit="${tag.id}">
        <span class="tag-manager-swatch" style="--tag-color:${tag.color}"></span>
        <span class="tag-manager-copy"><b>${esc(tag.name)}</b><small>${tagModeText(tag)} · ${tt('用于','Used in')} ${usage(tag.name)} ${tt('项','items')}</small></span>
        <span class="tag-manager-arrow" aria-hidden="true">›</span></button>`).join('')||`<div class="ff-empty">${tt('还没有标签','No tags yet')}</div>`}
      <div class="tag-manager-note">${tt('固定颜色只用于标签本身；切换为“跟随优先级”后，任务改变优先级会自动换色。看板卡片的轻底色、左侧色条和标记始终由优先级统一决定。','Fixed color stays with the tag. Priority-following tags update when task priority changes. Kanban card tint, left rail, and marker are always controlled by priority.')}</div>
    </div>`,`<button id="priorityPalette">${tt('优先级色板','Priority palette')}</button><button id="newTag">${ic('i-plus','ic sm')}${tt('新建标签','New tag')}</button><button data-close>${tt('完成','Done')}</button>`);
    $$('[data-tag-edit]').forEach(row=>row.onclick=()=>openTagEditor(row.dataset.tagEdit));
    $('#priorityPalette').onclick=openPriorityPalette;$('#newTag').onclick=()=>openTagEditor();
  }
  function openTagEditor(id){
    const tag=S.tags.find(x=>x.id===id),draft={name:tag?.name||'',color:tag?.color||TAG_COLORS[S.tags.length%TAG_COLORS.length],colorMode:tag?.colorMode||'fixed'};
    const usage=tag?S.tasks.filter(t=>(t.tags||[]).includes(tag.name)).length+S.notes.filter(n=>(n.tags||[]).includes(tag.name)).length:0;
    modal(tag?tt('编辑标签','Edit tag'):tt('新建标签','New tag'),`<div class="tag-editor">
      <button class="tag-editor-back" id="tagEditorBack"><span class="back-arrow" aria-hidden="true">←</span>${tt('返回标签列表','Back to tag list')}</button>
      <label class="tag-editor-field"><span>${tt('标签名称','Tag name')}</span><input class="ff-input" id="tagEditorName" value="${esc(draft.name)}" placeholder="${tt('例如：待反馈','For example: Feedback')}"></label>
      <div class="tag-color-mode" role="radiogroup" aria-label="${tt('颜色来源','Color source')}"><button type="button" data-tag-mode="fixed" class="${draft.colorMode==='fixed'?'on':''}" aria-pressed="${draft.colorMode==='fixed'}">${tt('自定义颜色','Custom color')}</button><button type="button" data-tag-mode="followPriority" class="${draft.colorMode==='followPriority'?'on':''}" aria-pressed="${draft.colorMode==='followPriority'}">${tt('跟随优先级','Follows priority')}</button></div>
      <div class="tag-custom-color-source"><fieldset class="tag-color-field"><legend>${tt('标签颜色','Tag color')}</legend><div class="tag-palette">${TAG_COLORS.map((color,i)=>`<button type="button" class="tag-color-dot ${draft.color===color?'on':''}" style="--tag-color:${color}" data-tag-color="${color}" aria-label="${tt('选择颜色','Choose color')} ${i+1}" aria-pressed="${draft.color===color}"></button>`).join('')}</div><div class="tag-custom-color-input"><input type="color" id="tagColorPicker" value="${draft.color}" aria-label="${tt('自定义标签颜色','Custom tag color')}"><input class="ff-input" id="tagColorHex" value="${draft.color}" maxlength="7" aria-label="HEX"></div></fieldset></div>
      <div class="tag-priority-preview"><span>${tt('优先级预览','Priority preview')}</span><div>${[['high',tt('高','High')],['mid',tt('中','Medium')],['low',tt('低','Low')],['none',tt('无','None')]].map(([key,label])=>`<i style="--priority-swatch:${priorityPalette()[key]}"><b></b>${label}</i>`).join('')}</div><button type="button" id="tagEditPalette">${tt('编辑色板','Edit palette')}</button></div>
      ${tag?`<div class="tag-usage">${tt('当前用于','Currently used in')} <b>${usage}</b> ${tt('项内容；改名或改色会同步更新所有引用。','items. Renaming or recoloring updates every reference.')}</div>`:''}
    </div>`,`<button id="tagEditorBackFoot">${tt('取消','Cancel')}</button>${tag?`<button class="danger" id="tagEditorDelete">${tt('删除标签','Delete tag')}</button>`:''}<button class="primary" id="tagEditorSave">${tt('保存','Save')}</button>`);
    const back=()=>openTagManager();$('#tagEditorBack').onclick=back;$('#tagEditorBackFoot').onclick=back;
    const syncColorControls=()=>{
      $$('[data-tag-color]').forEach(x=>{const on=x.dataset.tagColor===draft.color;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on))});
      $('#tagColorPicker').value=draft.color;$('#tagColorHex').value=draft.color;
    };
    const syncMode=()=>{
      $$('[data-tag-mode]').forEach(x=>{const on=x.dataset.tagMode===draft.colorMode;x.classList.toggle('on',on);x.setAttribute('aria-pressed',String(on))});
      $('.tag-custom-color-source').classList.toggle('is-muted',draft.colorMode!=='fixed');$('.tag-priority-preview').classList.toggle('is-active',draft.colorMode==='followPriority');
    };
    $$('[data-tag-mode]').forEach(button=>button.onclick=()=>{draft.colorMode=button.dataset.tagMode;syncMode()});
    $$('[data-tag-color]').forEach(dot=>dot.onclick=()=>{draft.color=dot.dataset.tagColor;syncColorControls()});
    $('#tagColorPicker').oninput=e=>{draft.color=e.target.value.toLowerCase();syncColorControls()};
    $('#tagColorHex').onchange=e=>{const next=e.target.value.trim();if(!validHex(next)){toast(tt('请输入 6 位 HEX 颜色','Enter a 6-digit HEX color'));syncColorControls();return}draft.color=next.toLowerCase();syncColorControls()};
    $('#tagEditPalette').onclick=openPriorityPalette;syncMode();
    $('#tagEditorSave').onclick=()=>{
      const name=$('#tagEditorName').value.trim();
      if(!name){toast(tt('请输入标签名称','Enter a tag name'));$('#tagEditorName').focus();return}
      if(S.tags.some(x=>x.id!==id&&x.name.toLowerCase()===name.toLowerCase())){toast(tt('标签名称不能重复','Tag names must be unique'));return}
      if(tag){
        const old=tag.name;tag.name=name;tag.color=draft.color;tag.colorMode=draft.colorMode;
        S.tasks.forEach(t=>t.tags=(t.tags||[]).map(x=>x===old?name:x));
        S.notes.forEach(n=>n.tags=(n.tags||[]).map(x=>x===old?name:x));
        recordActivity('编辑标签',name,'settings');
      }else{
        S.tags.push({id:'tag'+Date.now().toString(36),name,color:draft.color,colorMode:draft.colorMode});recordActivity('新建标签',name,'settings');
      }
      save();renderAll();openTagManager();toast(tt('标签已保存','Tag saved'));
    };
    if(tag)$('#tagEditorDelete').onclick=()=>{
      S.tags=S.tags.filter(x=>x.id!==tag.id);S.tasks.forEach(t=>t.tags=(t.tags||[]).filter(x=>x!==tag.name));S.notes.forEach(n=>n.tags=(n.tags||[]).filter(x=>x!==tag.name));
      recordActivity('删除标签',tag.name,'settings');save();renderAll();openTagManager();toast(tt('标签已删除','Tag deleted'));
    };
    setTimeout(()=>$('#tagEditorName')?.focus(),30);
  }

  function openAdvancedFilter(){
    modal(tt('看板筛选','Board filters'),`<div class="filter-sheet">
      <div class="filter-group"><h4>${tt('快捷条件','Quick filters')}</h4><div class="check-grid">
        ${[['mine',tt('只看我的','Only mine')],['bug','Bug'],['week',tt('本周到期','Due this week')],['high',tt('高优先级','High priority')]].map(([k,n])=>`<button class="check-chip ${filters[k]?'on':''}" data-basic="${k}">${n}</button>`).join('')}</div></div>
      <div class="filter-group"><h4>${tt('负责人','Assignee')}</h4><div class="check-grid">${S.members.map(m=>`<button class="check-chip ${FF.assigneeFilter===m.id?'on':''}" data-asg="${m.id}">${esc(m.name)}</button>`).join('')}</div></div>
      <div class="filter-group" style="grid-column:1/-1"><h4>${tt('标签（可组合）','Tags (combined)')}</h4><div class="check-grid">${S.tags.map(t=>`<button class="check-chip ${FF.tagFilters.includes(t.name)?'on':''}" data-tagfilter="${esc(t.name)}"><span class="tag-dot" style="--tag-color:${t.color}"></span>${esc(t.name)}</button>`).join('')}</div></div>
    </div>`,`<button id="filterClear">${tt('清除全部','Clear all')}</button><button class="primary" id="filterApply">${tt('应用','Apply')}</button>`);
    $$('[data-basic]').forEach(b=>b.onclick=()=>{filters[b.dataset.basic]=!filters[b.dataset.basic];b.classList.toggle('on')});
    $$('[data-asg]').forEach(b=>b.onclick=()=>{FF.assigneeFilter=FF.assigneeFilter===b.dataset.asg?null:b.dataset.asg;$$('[data-asg]').forEach(x=>x.classList.toggle('on',FF.assigneeFilter===x.dataset.asg))});
    $$('[data-tagfilter]').forEach(b=>b.onclick=()=>{const n=b.dataset.tagfilter;FF.tagFilters.includes(n)?FF.tagFilters=FF.tagFilters.filter(x=>x!==n):FF.tagFilters.push(n);b.classList.toggle('on')});
    $('#filterClear').onclick=()=>{filters={mine:false,bug:false,week:false,high:false};FF.tagFilters=[];FF.assigneeFilter=null;$('#billModal').classList.remove('open');renderBoard()};
    $('#filterApply').onclick=()=>{$('#billModal').classList.remove('open');renderBoard()};
  }
  $('#filterPill').addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();openAdvancedFilter()},true);

  function renderCalendarFF(){
    const page=$('#pageCalendar');if(!page)return;
    const base=new Date(FF.calendarDate),year=base.getFullYear(),month=base.getMonth();
    let dates=[];
    if(FF.calendarView==='month'){
      const first=new Date(year,month,1).getDay()||7,start=new Date(year,month,2-first);
      dates=Array.from({length:42},(_,i)=>iso(new Date(start.getFullYear(),start.getMonth(),start.getDate()+i)));
    }else{
      const day=base.getDay()||7,start=new Date(year,month,base.getDate()-day+1);
      dates=Array.from({length:7},(_,i)=>iso(new Date(start.getFullYear(),start.getMonth(),start.getDate()+i)));
    }
    const cell=ds=>{
      const tasks=S.tasks.filter(t=>t.due===ds&&!t.archived),bills=S.bills.filter(b=>b.date===ds);
      return `<div class="cal-cell ${ds===TODAY?'today':''}" data-date="${ds}"><div class="cal-num">${ds.slice(5).replace('-','/')}</div><div class="cal-items">
        ${tasks.slice(0,FF.calendarView==='week'?8:3).map(t=>`<div class="cal-item" draggable="true" data-cal-task="${t.id}">${esc(t.title)}</div>`).join('')}
        ${bills.slice(0,2).map(b=>`<div class="cal-item bill" data-cal-bill="${b.id}">${b.dir==='in'?'+':'−'} ${fmtAmt(b.amount)}</div>`).join('')}
      </div></div>`;
    };
    page.innerHTML=`<div class="calendar-toolbar"><div><h2>${year} 年 ${month+1} 月</h2></div><div class="cal-actions">
      <span class="segmented"><button data-cal-view="month" class="${FF.calendarView==='month'?'on':''}">${tt('月','Month')}</button><button data-cal-view="week" class="${FF.calendarView==='week'?'on':''}">${tt('周','Week')}</button></span>
      <button class="cal-btn" id="calPrev">‹</button><button class="cal-btn" id="calToday">${tt('今天','Today')}</button><button class="cal-btn" id="calNext">›</button></div></div>
      <div class="calendar-shell"><div class="calendar-grid ${FF.calendarView==='week'?'week':''}">${dates.map(cell).join('')}</div><aside class="day-inspector" id="dayInspector"></aside></div>`;
    const step=FF.calendarView==='month'?1:0;
    $('#calPrev').onclick=()=>{step?FF.calendarDate.setMonth(month-1):FF.calendarDate.setDate(base.getDate()-7);renderCalendarFF()};
    $('#calNext').onclick=()=>{step?FF.calendarDate.setMonth(month+1):FF.calendarDate.setDate(base.getDate()+7);renderCalendarFF()};
    $('#calToday').onclick=()=>{FF.calendarDate=new Date();FF.calendarSelected=TODAY;renderCalendarFF()};
    $$('[data-cal-view]').forEach(b=>b.onclick=()=>{FF.calendarView=b.dataset.calView;renderCalendarFF()});
    $$('.cal-cell').forEach(c=>{
      c.onclick=e=>{if(e.target.closest('[data-cal-task]'))return;FF.calendarSelected=c.dataset.date;renderDayInspector()};
      c.ondragover=e=>{e.preventDefault();c.classList.add('today')};c.ondragleave=()=>c.classList.toggle('today',c.dataset.date===TODAY);
      c.ondrop=e=>{e.preventDefault();const id=+e.dataTransfer.getData('text/task'),t=S.tasks.find(x=>x.id===id);if(t){const old=t.due;t.due=c.dataset.date;t.start=t.start||t.due;save();recordActivity('日历调整日期',`${t.title} · ${old||'无'} → ${t.due}`,'task');renderCalendarFF();setUndo(tt('日期已调整','Date updated'),()=>{t.due=old})}};
    });
    $$('[data-cal-task]').forEach(x=>{x.ondragstart=e=>{e.dataTransfer.setData('text/task',x.dataset.calTask);x.classList.add('dragging')};x.ondragend=()=>x.classList.remove('dragging');x.onclick=e=>{e.stopPropagation();openDetail(+x.dataset.calTask)}});
    $$('[data-cal-bill]').forEach(x=>x.onclick=e=>{e.stopPropagation();openBillEditFF(+x.dataset.calBill)});
    renderDayInspector();
  }
  function renderDayInspector(){
    const host=$('#dayInspector');if(!host)return;const ds=FF.calendarSelected;
    const tasks=S.tasks.filter(t=>t.due===ds),bills=S.bills.filter(b=>b.date===ds);
    host.innerHTML=`<h3>${ds}</h3><p>${tt('当天任务与流水','Tasks and ledger entries')}</p>
      ${tasks.map(t=>`<button class="day-item" data-day-task="${t.id}" style="border-width:0 0 1px;background:none;width:100%;text-align:left"><b>${esc(t.title)}</b><small>${t.done?tt('已完成','Done'):tt('待办','Open')}</small></button>`).join('')}
      ${bills.map(b=>`<button class="day-item" data-day-bill="${b.id}" style="border-width:0 0 1px;background:none;width:100%;text-align:left"><b>${esc(b.title)}</b><small>${b.dir==='in'?'+':'−'}¥${fmtAmt(b.amount)}</small></button>`).join('')}
      ${!tasks.length&&!bills.length?`<div class="ff-empty">${tt('当天暂无事项','Nothing scheduled')}</div>`:''}`;
    $$('[data-day-task]').forEach(b=>b.onclick=()=>openDetail(+b.dataset.dayTask));
    $$('[data-day-bill]').forEach(b=>b.onclick=()=>openBillEditFF(+b.dataset.dayBill));
  }

  function renderTimeline(){
    const page=$('#pageTimeline'),start=D(-2),days=Array.from({length:14},(_,i)=>dayOffset(start,i));
    const tasks=S.tasks.filter(t=>!t.archived&&(t.proj===S.ui.boardProj||!S.ui.boardProj)&&t.due).sort((a,b)=>(a.start||a.due).localeCompare(b.start||b.due));
    page.innerHTML=`<div class="ff-toolbar"><div class="copy"><h2>${tt('项目时间线','Project timeline')}</h2><p>${esc((proj(S.ui.boardProj)||{}).name||tt('全部项目','All projects'))} · ${tt('拖动条形可调整日期','Drag bars to adjust dates')}</p></div>
      <button class="ff-btn" id="timelineToday">${ic('i-cal','ic sm')}${tt('回到今天','Today')}</button></div>
      <div class="ff-scroll"><div class="gantt"><div class="gantt-head"><div>${tt('任务','Task')}</div><div>${tt('负责人','Assignee')}</div><div class="gantt-days">${days.map(d=>`<span>${d.slice(5)}</span>`).join('')}</div></div>
      ${tasks.map(t=>{const s=Math.max(0,days.indexOf(t.start||t.due)),e=Math.max(s,days.indexOf(t.due)),left=s/14*100,width=Math.max(1,(e-s+1))/14*100,m=member(t.assignee);return `<div class="gantt-row"><div class="gantt-name"><span class="dot" style="background:${(taskProject(t)||{}).color||'var(--ff-text-muted,#777)'}"></span><b>${esc(t.title)}</b></div><div>${esc(m?m.name:'—')}</div><div class="gantt-track"><div class="gantt-bar ${t.done?'done':isOverdue(t.due)?'over':''}" draggable="true" data-gantt="${t.id}" style="left:${left}%;width:${width}%" title="${t.start||t.due} → ${t.due}"></div></div></div>`}).join('')||`<div class="ff-empty">${tt('当前项目没有带日期的任务','No dated tasks')}</div>`}</div></div>`;
    $$('[data-gantt]').forEach(bar=>{bar.ondragstart=e=>e.dataTransfer.setData('text/task',bar.dataset.gantt)});
    $$('.gantt-track').forEach(track=>{track.ondragover=e=>e.preventDefault();track.ondrop=e=>{e.preventDefault();const id=+e.dataTransfer.getData('text/task'),t=S.tasks.find(x=>x.id===id);if(!t)return;const r=track.getBoundingClientRect(),idx=Math.max(0,Math.min(13,Math.floor((e.clientX-r.left)/r.width*14))),duration=Math.max(0,Math.round((new Date(t.due)-new Date(t.start||t.due))/864e5));const before={start:t.start,due:t.due};t.start=days[idx];t.due=dayOffset(t.start,duration);save();renderTimeline();setUndo(tt('时间线已调整','Timeline updated'),()=>Object.assign(t,before))}});
    $('#timelineToday').onclick=()=>renderTimeline();
  }

  function reportData(){
    const done=S.tasks.filter(t=>t.done&&t.doneAt&&inThisWeek(t.doneAt)),open=S.tasks.filter(t=>!t.done&&!t.archived),over=open.filter(t=>isOverdue(t.due));
    const acts=S.activity.filter(a=>inThisWeek(a.date)).slice(0,12);
    const bills=S.bills.filter(b=>inThisWeek(b.date)),income=bills.filter(b=>b.dir==='in').reduce((a,b)=>a+b.amount,0),out=bills.filter(b=>b.dir==='out').reduce((a,b)=>a+b.amount,0);
    return {done,open,over,acts,income,out};
  }
  function reportMarkdown(d){
    return `# 快流 FastFlow 周报 · ${TODAY}\n\n## 本周完成\n${d.done.map(t=>`- ${t.title}`).join('\n')||'- 暂无'}\n\n## 下周重点\n${d.open.slice(0,6).map(t=>`- ${t.title}${t.due?'（'+t.due+'）':''}`).join('\n')||'- 暂无'}\n\n## 风险与阻塞\n${d.over.map(t=>`- ${t.title} 已逾期`).join('\n')||'- 暂无明显风险'}\n\n## 财务摘要\n- 收入 ¥${fmtAmt(d.income)}\n- 支出 ¥${fmtAmt(d.out)}\n- 净额 ${d.income-d.out>=0?'+':'−'}¥${fmtAmt(Math.abs(d.income-d.out))}`;
  }
  function renderReports(){
    const page=$('#pageReports'),d=reportData();if(!FF.reportDraft)FF.reportDraft=reportMarkdown(d);
    page.innerHTML=`<div class="ff-toolbar"><div class="copy"><h2>${tt('智能周报','Weekly report')}</h2><p>${tt('从任务、操作流水和账本自动汇总，可继续编辑','Generated from tasks, activity, and ledger')}</p></div>
      <button class="ff-btn" id="reportRegenerate">${ic('i-sync','ic sm')}${tt('重新生成','Regenerate')}</button><button class="ff-btn primary" id="reportSave">${ic('i-download','ic sm')}${tt('保存周报','Save')}</button></div>
      <div class="ff-scroll"><div class="report-grid"><section class="report-card"><h3>${tt('本周摘要','Weekly summary')}</h3><div class="sub">${TODAY}</div>
        <div class="report-metrics"><div class="report-metric"><span>${tt('完成','Done')}</span><b>${d.done.length}</b></div><div class="report-metric"><span>${tt('进行中','Open')}</span><b>${d.open.length}</b></div><div class="report-metric"><span>${tt('逾期','Overdue')}</span><b>${d.over.length}</b></div></div>
        <div class="report-section"><h4>${tt('本周完成','Completed')}</h4>${d.done.slice(0,7).map(t=>`<div class="report-item"><i></i><span>${esc(t.title)}</span></div>`).join('')||`<div class="ff-empty">${tt('暂无完成项','No completed items')}</div>`}</div>
        <div class="report-section"><h4>${tt('下周重点','Next priorities')}</h4>${d.open.slice(0,6).map(t=>`<div class="report-item"><i></i><span>${esc(t.title)}</span></div>`).join('')}</div></section>
        <section class="report-card"><h3>${tt('可编辑正文','Editable report')}</h3><div class="sub">${tt('Markdown，可复制或下载','Markdown · copy or download')}</div><textarea class="ff-textarea report-editor" id="reportEditor">${esc(FF.reportDraft)}</textarea><div style="display:flex;gap:7px;margin-top:8px"><button class="ff-btn" id="reportCopy">${tt('复制','Copy')}</button><button class="ff-btn" id="reportDownload">${tt('下载 .md','Download .md')}</button></div></section></div></div>`;
    $('#reportEditor').oninput=e=>FF.reportDraft=e.target.value;
    $('#reportRegenerate').onclick=()=>{FF.reportDraft=reportMarkdown(reportData());renderReports();toast(tt('周报已重新生成','Report regenerated'))};
    $('#reportSave').onclick=()=>{S.weeklyReports.unshift({id:Date.now(),date:TODAY,content:FF.reportDraft});recordActivity('生成周报',TODAY,'project');save();toast(tt('周报已保存','Report saved'))};
    $('#reportCopy').onclick=async()=>{try{await navigator.clipboard.writeText(FF.reportDraft);toast(tt('已复制','Copied'))}catch(e){toast(tt('当前浏览器不允许剪贴板，请手动复制','Clipboard unavailable'))}};
    $('#reportDownload').onclick=()=>downloadText(`fastflow-weekly-${TODAY}.md`,FF.reportDraft,'text/markdown');
  }
  function downloadText(name,text,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),100)}

  function updateNoticeBadge(){
    const n=S.notifications.filter(x=>!x.read).length,el=$('#noticeCount');if(el){el.textContent=n;el.style.display=n?'':'none'}
  }
  function renderNotifications(){
    const page=$('#pageNotifications'),items=[...S.notifications].sort((a,b)=>b.id-a.id);
    page.innerHTML=`<div class="ff-toolbar"><div class="copy"><h2>${tt('通知中心','Notification center')}</h2><p>${tt('到期、提及、同步和周报提醒统一收纳','Due dates, mentions, sync, and digest')}</p></div>
      <button class="ff-btn" id="requestNotify">${ic('i-bell','ic sm')}${tt('启用系统通知','Enable system alerts')}</button><button class="ff-btn" id="markAllRead">${tt('全部已读','Mark all read')}</button></div>
      <div class="ff-scroll"><div class="notification-list">${items.map(n=>`<button class="notice ${n.read?'':'unread'}" data-notice="${n.id}" style="width:100%;text-align:left">
        <span class="notice-icon">${ic(n.type==='due'?'i-cal':n.type==='sync'?'i-sync':'i-bell')}</span><span><h4>${esc(n.title)}</h4><p>${esc(n.body)}</p></span><time>${esc(n.date)} ${esc(n.ts)}</time></button>`).join('')||`<div class="ff-empty">${tt('没有新通知','No notifications')}</div>`}</div></div>`;
    $$('[data-notice]').forEach(b=>b.onclick=()=>{const n=S.notifications.find(x=>x.id===+b.dataset.notice);n.read=true;save();updateNoticeBadge();if(n.taskId)openDetail(n.taskId);else renderNotifications()});
    $('#markAllRead').onclick=()=>{S.notifications.forEach(n=>n.read=true);save();updateNoticeBadge();renderNotifications()};
    $('#requestNotify').onclick=requestSystemNotifications;
  }
  async function requestSystemNotifications(){
    if(!('Notification'in window)){toast(tt('当前浏览器不支持系统通知','System notifications unsupported'));return}
    const permission=await Notification.requestPermission();
    if(permission==='granted'){new Notification('快流 FastFlow',{body:tt('系统提醒已启用','System alerts enabled')});S.settings.systemNotify=true;save();toast(tt('系统通知已启用','System notifications enabled'))}
    else toast(tt('系统通知权限未开启','Notification permission denied'));
  }
  function scheduleNotifications(){
    const key='due-'+TODAY,exists=S.notifications.some(n=>n.key===key);
    const due=S.tasks.filter(t=>!t.done&&t.due===TODAY);
    if(due.length&&!exists){
      const n={id:Date.now(),key,type:'due',title:`今天有 ${due.length} 项任务到期`,body:due.slice(0,3).map(t=>t.title).join('、'),read:false,date:TODAY,ts:nowTime()};
      S.notifications.unshift(n);save();updateNoticeBadge();
      if(S.settings.systemNotify&&'Notification'in window&&Notification.permission==='granted')new Notification('快流 FastFlow',{body:n.title+'：'+n.body});
    }
  }

  function billScopeList(){
    return [{id:'me',name:tt('个人账','Personal ledger')},{id:'workspace',name:tt('团队工作区','Team workspace')},
      ...S.projects.filter(p=>p.team&&!p.archived).map(p=>({id:p.id,name:tt('项目 · ','Project · ')+p.name}))];
  }
  function monthBounds(month){
    const [y,m]=month.split('-').map(Number),start=`${y}-${pad(m)}-01`,end=iso(new Date(y,m,0));
    const locale=S.settings.locale||'zh-CN';
    return {start,end,label:locale==='zh-CN'?`${y} 年 ${m} 月`:new Intl.DateTimeFormat(locale,{year:'numeric',month:'long'}).format(new Date(y,m-1,1))};
  }
  function bookRange(){
    const type=S.ui.bookRangeType||'month';
    if(type==='month')return monthBounds(S.ui.bookRangeMonth||TODAY.slice(0,7));
    if(type==='last-month'){const d=new Date();d.setMonth(d.getMonth()-1);return monthBounds(`${d.getFullYear()}-${pad(d.getMonth()+1)}`)}
    if(type==='quarter')return {start:D(-89),end:TODAY,label:tt('最近 3 个月','Last 3 months')};
    if(type==='year')return {start:TODAY.slice(0,4)+'-01-01',end:TODAY.slice(0,4)+'-12-31',label:tt('本年','This year')};
    const start=S.ui.bookRangeStart||TODAY.slice(0,7)+'-01',end=S.ui.bookRangeEnd||TODAY;
    return {start,end,label:`${start} — ${end}`};
  }
  function commitBookRange(type,extra={}){
    S.ui.bookRangeType=type;Object.assign(S.ui,extra);
    const range=bookRange();S.ui.bookRangeStart=range.start;S.ui.bookRangeEnd=range.end;S.ui.bookRangeLabel=range.label;
    save();renderBooks();
  }
  function openBookRange(){
    const recent=Array.from({length:6},(_,i)=>{const d=new Date();d.setMonth(d.getMonth()-i);return `${d.getFullYear()}-${pad(d.getMonth()+1)}`});
    showDropdown($('#bookRangePill'),[
      {label:`${S.ui.bookRangeType==='month'?'✓ ':''}${tt('选择月份','Choose month')} · ${S.ui.bookRangeMonth}`,pick:openMonthPicker},
      {label:`${S.ui.bookRangeType==='last-month'?'✓ ':''}${tt('上月','Last month')}`,pick:()=>commitBookRange('last-month')},
      {label:`${S.ui.bookRangeType==='quarter'?'✓ ':''}${tt('最近 3 个月','Last 3 months')}`,pick:()=>commitBookRange('quarter')},
      {label:`${S.ui.bookRangeType==='year'?'✓ ':''}${tt('本年','This year')}`,pick:()=>commitBookRange('year')},
      ...recent.slice(1,4).map(month=>({label:month,pick:()=>commitBookRange('month',{bookRangeMonth:month})})),
      {label:tt('自定义时间范围…','Custom range…'),pick:openCustomBookRange}
    ]);
  }
  function installBookRangeControl(){
    if(!$('#bookRangePill')){
      const b=document.createElement('button');b.id='bookRangePill';b.className='ctx-pill ctx-books-only';
      $('#scopePill').after(b);b.onclick=openBookRange;
    }
    const r=bookRange();$('#bookRangePill').innerHTML=`${ic('i-cal','ic sm')} ${esc(r.label)} <span class="arrow">▾</span>`;
    $('#bookRangePill').setAttribute('aria-label',`${tt('统计范围','Statistics range')} · ${r.label}`);
  }
  function openMonthPicker(){
    modal(tt('按月份统计','Monthly statistics'),`<div class="bill-edit"><label class="full">${tt('选择月份','Choose month')}<input id="bookMonthInput" type="month" value="${S.ui.bookRangeMonth||TODAY.slice(0,7)}"></label></div>`,`<button data-close>${tt('取消','Cancel')}</button><button class="primary" id="bookMonthApply">${tt('应用','Apply')}</button>`);
    $('#bookMonthApply').onclick=()=>{const month=$('#bookMonthInput').value;if(!month)return;$('#billModal').classList.remove('open');commitBookRange('month',{bookRangeMonth:month})};
  }
  function openCustomBookRange(){
    const r=bookRange();
    modal(tt('自定义时间范围','Custom date range'),`<div class="bill-edit"><label>${tt('开始日期','Start date')}<input id="bookRangeStart" type="date" value="${r.start}"></label><label>${tt('结束日期','End date')}<input id="bookRangeEnd" type="date" value="${r.end}"></label></div>`,`<button data-close>${tt('取消','Cancel')}</button><button class="primary" id="bookRangeApply">${tt('应用','Apply')}</button>`);
    $('#bookRangeApply').onclick=()=>{const start=$('#bookRangeStart').value,end=$('#bookRangeEnd').value;if(!start||!end||start>end){toast(tt('请选择有效的起止日期','Choose a valid date range'));return}$('#billModal').classList.remove('open');commitBookRange('custom',{bookRangeStart:start,bookRangeEnd:end})};
  }
  function billsForScope(scope){
    if(scope==='me')return S.bills.filter(b=>b.scopeType==='personal'||(!b.proj&&!b.workspaceId));
    if(scope==='workspace')return S.bills.filter(b=>b.scopeType==='workspace'||b.workspaceId==='main'||(b.proj&&b.includeWorkspace));
    return S.bills.filter(b=>b.proj===scope);
  }
  function budgetMonths(start,end){
    const out=[],d=new Date(start+'T00:00:00'),last=end.slice(0,7);
    d.setDate(1);
    while(out.length<120){
      const month=`${d.getFullYear()}-${pad(d.getMonth()+1)}`;out.push(month);
      if(month===last)break;d.setMonth(d.getMonth()+1);
    }
    return out;
  }
  function budgetSummary(scope,range,rangeList){
    const months=budgetMonths(range.start,range.end),records=S.budgets.filter(b=>b.scope===scope&&months.includes(b.month));
    const total=records.reduce((a,b)=>a+b.total,0),spent=rangeList.filter(b=>b.dir==='out').reduce((a,b)=>a+b.amount,0);
    const allocated={};records.forEach(b=>(b.categories||[]).forEach(c=>allocated[c.cat]=(allocated[c.cat]||0)+c.amount));
    const used={};rangeList.filter(b=>b.dir==='out').forEach(b=>used[b.cat]=(used[b.cat]||0)+b.amount);
    const cats=[...new Set([...Object.keys(allocated),...Object.keys(used)])].map(cat=>({cat,budget:allocated[cat]||0,spent:used[cat]||0})).sort((a,b)=>b.spent-a.spent||b.budget-a.budget);
    return {months,records,total,spent,remaining:total-spent,ratio:total?spent/total:0,cats};
  }
  function openBudgetOverview(scope,range,rangeList){
    const data=budgetSummary(scope,range,rangeList),pct=Math.round(data.ratio*100),tone=pct>=100?'over':pct>=80?'warn':'ok';
    modal(tt('预算概览','Budget overview'),`<div class="budget-overview">
      <div class="budget-hero ${tone}"><div><span>${esc(range.label)} · ${tt('预算使用','Budget used')}</span><strong>${data.total?`${pct}%`:tt('未设置','Not set')}</strong></div>
        <div class="budget-track"><i style="width:${Math.min(100,pct)}%"></i></div>
        <div class="budget-hero-meta"><span>${tt('已支出','Spent')} ¥${fmtAmt(data.spent)}</span><span>${tt('剩余','Remaining')} ${data.remaining<0?'−':''}¥${fmtAmt(Math.abs(data.remaining))}</span></div>
      </div>
      <div class="budget-kpis"><div><span>${tt('预算总额','Total budget')}</span><b>¥${fmtAmt(data.total)}</b></div><div><span>${tt('覆盖月份','Months')}</span><b>${data.records.length}/${data.months.length}</b></div></div>
      <div class="budget-category-list"><h4>${tt('分类进度','Category progress')}</h4>${data.cats.map(c=>{const ratio=c.budget?Math.round(c.spent/c.budget*100):0;return `<div class="budget-category"><div><b>${esc(c.cat)}</b><span>¥${fmtAmt(c.spent)} / ¥${fmtAmt(c.budget)}</span></div><div class="budget-track"><i style="width:${Math.min(100,ratio)}%"></i></div></div>`}).join('')||`<div class="tag-manager-note">${tt('设置分类预算后，这里会显示各分类进度。','Category progress appears after allocations are set.')}</div>`}</div>
    </div>`,`<button data-close>${tt('关闭','Close')}</button><button class="primary" id="budgetEdit">${tt('编辑预算','Edit budget')}</button>`);
    $('#budgetEdit').onclick=()=>openBudgetEditor(scope,S.ui.bookRangeType==='month'?S.ui.bookRangeMonth:TODAY.slice(0,7));
  }
  function openBudgetEditor(scope,month){
    const existing=S.budgets.find(b=>b.scope===scope&&b.month===month),draft=clone(existing||{scope,month,total:0,categories:[]});
    const rows=()=>`<div id="budgetCategoryRows">${(draft.categories||[]).map((c,i)=>`<div class="budget-edit-row" data-budget-row="${i}"><input class="ff-input" data-budget-cat value="${esc(c.cat)}" placeholder="${tt('分类','Category')}"><input class="ff-input" data-budget-amount type="number" min="0" step="100" value="${c.amount}"><button class="kmini" data-budget-remove aria-label="${tt('删除分类','Remove category')}">${ic('i-x')}</button></div>`).join('')}</div>`;
    modal(tt('编辑月度预算','Edit monthly budget'),`<div class="budget-editor">
      <button class="tag-editor-back" id="budgetBack"><span class="back-arrow" aria-hidden="true">←</span>${tt('返回预算概览','Back to overview')}</button>
      <div class="budget-edit-grid"><label><span>${tt('月份','Month')}</span><input class="ff-input" id="budgetMonth" type="month" value="${month}"></label><label><span>${tt('预算总额','Total budget')}</span><input class="ff-input" id="budgetTotal" type="number" min="0" step="100" value="${draft.total}"></label></div>
      <details class="budget-details"><summary><span>${tt('分类预算','Category allocations')}</span><small>${draft.categories.length} ${tt('项','items')}</small></summary><div class="budget-details-body">${rows()}<button class="ff-btn" id="budgetAddCategory">${ic('i-plus','ic sm')}${tt('添加分类','Add category')}</button><p>${tt('分类预算是可选项，用于预警具体支出方向。','Category allocations are optional and help explain overspending.')}</p></div></details>
    </div>`,`<button id="budgetCancel">${tt('取消','Cancel')}</button><button class="primary" id="budgetSave">${tt('保存预算','Save budget')}</button>`);
    const reopenOverview=()=>{const r=bookRange();let list=billsForScope(scope);if(S.ui.bookMine&&scope!=='me')list=list.filter(b=>b.who===S.me);if(S.ui.bookAccount&&S.ui.bookAccount!=='all')list=list.filter(b=>b.account===S.ui.bookAccount);list=list.filter(b=>b.date>=r.start&&b.date<=r.end);openBudgetOverview(scope,r,list)};
    $('#budgetBack').onclick=reopenOverview;$('#budgetCancel').onclick=()=>$('#billModal').classList.remove('open');
    $('#budgetMonth').onchange=e=>{if(e.target.value)openBudgetEditor(scope,e.target.value)};
    const bindRows=()=>{$$('[data-budget-row]').forEach(row=>row.querySelector('[data-budget-remove]').onclick=()=>row.remove())};
    bindRows();
    $('#budgetAddCategory').onclick=()=>{draft.categories.push({cat:'',amount:0});const details=$('.budget-details');details.open=true;const host=$('#budgetCategoryRows');host.insertAdjacentHTML('beforeend',`<div class="budget-edit-row" data-budget-row="${draft.categories.length-1}"><input class="ff-input" data-budget-cat placeholder="${tt('分类','Category')}"><input class="ff-input" data-budget-amount type="number" min="0" step="100" value="0"><button class="kmini" data-budget-remove aria-label="${tt('删除分类','Remove category')}">${ic('i-x')}</button></div>`);bindRows();host.lastElementChild.querySelector('[data-budget-cat]').focus()};
    $('#budgetSave').onclick=()=>{
      const newMonth=$('#budgetMonth').value,total=Math.max(0,+$('#budgetTotal').value||0);
      const categories=$$('[data-budget-row]').map(row=>({cat:row.querySelector('[data-budget-cat]').value.trim(),amount:Math.max(0,+row.querySelector('[data-budget-amount]').value||0)})).filter(c=>c.cat);
      if(!newMonth){toast(tt('请选择月份','Choose a month'));return}
      if(categories.reduce((a,c)=>a+c.amount,0)>total){toast(tt('分类预算合计不能超过总预算','Category allocations cannot exceed the total budget'));return}
      let target=S.budgets.find(b=>b.scope===scope&&b.month===newMonth);
      if(target)Object.assign(target,{total,categories});else S.budgets.push({id:`budget-${scope}-${newMonth}`,scope,month:newMonth,total,categories});
      recordActivity('设置预算',`${newMonth} · ¥${fmtAmt(total)}`,'bill',{scope});save();$('#billModal').classList.remove('open');renderBooks();toast(tt('预算已保存','Budget saved'));
    };
  }
  function openLedgerInsights(scope,range,rangeList){
    modal(tt('多维统计','Insights'),`<div class="ledger-insights-sheet"><div class="ledger-insights-context">${esc(range.label)} · ${esc((billScopeList().find(item=>item.id===scope)||{}).name||tt('账本','Ledger'))}</div><div id="ledgerInsights"></div></div>`,`<button data-close>${tt('关闭','Close')}</button>`);
    renderBookStats(rangeList,rangeList,scope,$('#ledgerInsights'));
  }
  renderBooks=function(animate){
    let scope=S.ui.bookScope;if(!billScopeList().some(x=>x.id===scope))scope=S.ui.bookScope='me';
    let list=billsForScope(scope);if(S.ui.bookMine&&scope!=='me')list=list.filter(b=>b.who===S.me);
    if(S.ui.bookAccount&&S.ui.bookAccount!=='all')list=list.filter(b=>b.account===S.ui.bookAccount);
    const range=bookRange();S.ui.bookRangeStart=range.start;S.ui.bookRangeEnd=range.end;S.ui.bookRangeLabel=range.label;
    const rangeList=list.filter(b=>b.date>=range.start&&b.date<=range.end),sum=d=>rangeList.filter(b=>b.dir===d).reduce((a,b)=>a+b.amount,0),out=sum('out'),inc=sum('in'),net=inc-out;
    const budget=budgetSummary(scope,range,rangeList),budgetPct=budget.total?Math.round(budget.ratio*100):0,budgetTone=budgetPct>=100?'over':budgetPct>=80?'warn':'ok';
    $('#billSummary').innerHTML=`<div class="bill-metrics">
      <div class="bs-item"><div class="k">${range.label} · ${tt('支出','Spend')}</div><div class="v" style="color:var(--red)">−¥${fmtAmt(out)}</div></div>
      <div class="bs-item"><div class="k">${range.label} · ${tt('收入','Income')}</div><div class="v" style="color:var(--green)">+¥${fmtAmt(inc)}</div></div>
      <div class="bs-item bs-balance"><div class="k">${range.label} · ${tt('结余','Balance')}</div><div class="v">${net<0?'−':'+'}¥${fmtAmt(Math.abs(net))}</div>${budget.total?`<button class="budget-inline ${budgetTone}" id="budgetInlineBtn" title="${tt('查看预算','View budget')}"><span>${tt('预算','Budget')} ${budgetPct}%</span><i><em style="width:${Math.min(100,budgetPct)}%"></em></i></button>`:''}</div>
    </div><div class="bill-summary-actions">
      <button class="summary-action primary" id="addBillBtn">${ic('i-plus','ic sm')}<span>${tt('记一笔','Add entry')}</span></button>
      <button class="summary-more" id="billMoreBtn" aria-label="${tt('更多账本操作','More ledger actions')}" title="${tt('更多','More')}">${ic('i-more','ic sm')}</button>
    </div>`;
    $('#budgetInlineBtn')?.addEventListener('click',()=>openBudgetOverview(scope,range,rangeList));
    $('#addBillBtn').onclick=invokeAdd;
    $('#billMoreBtn').onclick=e=>showDropdown(e.currentTarget,[
      {label:`${ic('i-wallet','ic sm')}${tt('预算概览','Budget overview')}`,pick:()=>openBudgetOverview(scope,range,rangeList)},
      {label:`${ic('i-chart','ic sm')}${tt('多维统计','Insights')}`,pick:()=>openLedgerInsights(scope,range,rangeList)}
    ]);
    statOpen=false;$('#billStats').classList.remove('open');$('#billStats').innerHTML='';
    const sorted=[...rangeList].sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);let html='',last='';
    sorted.forEach(b=>{if(last!==b.date){last=b.date;html+=`<div class="t-group">${relDate(b.date)||b.date}</div>`}const w=member(b.who);
      html+=`<div class="bill-row" data-id="${b.id}"><span class="bill-cat" style="background:${CAT_STYLE[b.cat]||CAT_STYLE.其他}">${(b.cat||'其他').slice(0,1)}</span><span class="bill-title">${esc(b.title)}</span>
        <span class="bill-meta">${esc(b.account||'')}</span>${scope!=='me'&&w?`<span class="avatar sm av-${w.av}">${w.ini}</span>`:''}<span class="bill-amt ${b.dir}">${b.dir==='in'?'+':'−'}¥${fmtAmt(b.amount)}</span><button class="bill-del">${ic('i-x')}</button></div>`});
    $('#billList').innerHTML=html||`<div class="todo-empty">${tt('当前范围暂无流水','No entries in this scope')}</div>`;
    $$('#billList .bill-row').forEach(row=>{row.onclick=e=>{if(!e.target.closest('.bill-del'))openBillEditFF(+row.dataset.id)};row.querySelector('.bill-del').onclick=e=>{e.stopPropagation();const b=S.bills.find(x=>x.id===+row.dataset.id),before=clone(b);S.bills=S.bills.filter(x=>x.id!==b.id);save();renderBooks();setUndo(tt('账单已删除','Entry deleted'),()=>S.bills.push(before))}});
    const label=billScopeList().find(x=>x.id===scope);$('#scopePill').innerHTML=`${ic(scope==='me'?'i-user':'i-users','ic sm')} ${esc(label.name)} <span class="arrow">▾</span>`;
    $('#bookMinePill').classList.toggle('filter-on',!!S.ui.bookMine&&scope!=='me');
    if(mode==='books')$('#footStat').textContent=`${range.label} · ${tt('结余','Balance')} ${net<0?'−':'+'}¥${fmtAmt(Math.abs(net))}`;
  };
  $('#scopePill').addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();const scopes=billScopeList().map(s=>({label:`${S.ui.bookScope===s.id?'✓ ':''}${s.name}`,pick:()=>{S.ui.bookScope=s.id;if(s.id==='me')S.ui.bookMine=false}}));if(S.ui.bookScope!=='me')scopes.push({label:`${S.ui.bookMine?'✓ ':''}${tt('只看我的流水','Only my entries')}`,pick:()=>S.ui.bookMine=!S.ui.bookMine});showDropdown(e.currentTarget,scopes,()=>{save();renderBooks()})},true);
  createBill=function(b){
    let scope=S.ui.bookScope||'me',pid=b.projId||(S.projects.some(p=>p.id===scope)?scope:null);
    const item={id:++S.seq,title:b.title||tt('随手记一笔','Quick entry'),amount:b.amount,dir:b.dir,cat:b.cat,proj:pid,who:S.me,date:TODAY,ts:nowTime(),
      scopeType:pid?'project':scope==='workspace'?'workspace':'personal',workspaceId:pid||scope==='workspace'?'main':null,includeWorkspace:!!pid,account:pid||scope==='workspace'?'团队账户':'日常账户'};
    S.bills.push(item);recordActivity('新增账单',item.title,'bill');save();qpInput.value='';parseRow.classList.remove('show');renderAll();toast(tt('已记账','Entry added'));
  };
  function openBillEditFF(id){
    const b=S.bills.find(x=>x.id===id);if(!b)return;
    const draft={dir:b.dir,scope:b.proj?b.proj:b.scopeType==='workspace'?'workspace':'me',who:b.who||S.me};
    const scopeName=()=>((billScopeList().find(item=>item.id===draft.scope)||{}).name||tt('个人账','Personal ledger'));
    const memberName=()=>((S.members.find(item=>item.id===draft.who)||{}).name||tt('未指定','Unassigned'));
    modal(tt('编辑明细','Edit entry'),`<div class="ledger-edit-sheet">
      <section class="ledger-edit-amount"><div class="ledger-field-label">${tt('金额','Amount')}</div><label class="ledger-amount-input"><span>¥</span><input id="fbAmount" type="number" min="0" step="0.01" value="${b.amount}" inputmode="decimal" aria-label="${tt('金额','Amount')}"></label><div class="ledger-direction" role="radiogroup" aria-label="${tt('类型','Type')}"><button type="button" data-ledger-dir="out" class="${draft.dir==='out'?'on out':''}" aria-pressed="${draft.dir==='out'}">${tt('支出','Expense')}</button><button type="button" data-ledger-dir="in" class="${draft.dir==='in'?'on in':''}" aria-pressed="${draft.dir==='in'}">${tt('收入','Income')}</button></div><small class="ledger-field-error" id="fbAmountError"></small></section>
      <label class="ledger-field full"><span>${tt('说明','Description')}</span><input class="ff-input" id="fbTitle" value="${esc(b.title)}" placeholder="${tt('例如：客户午餐','For example: Client lunch')}"></label>
      <div class="ledger-edit-grid"><label class="ledger-field"><span>${tt('分类','Category')}</span><input class="ff-input" id="fbCat" value="${esc(b.cat)}" placeholder="${tt('例如：餐饮','For example: Dining')}"></label><label class="ledger-field"><span>${tt('日期','Date')}</span><input class="ff-input" id="fbDate" type="date" value="${b.date}"></label></div>
      <details class="ledger-edit-details"><summary><span>${tt('归属与账户','Scope & account')}</span><small id="fbScopeSummary">${esc(scopeName())}</small></summary><div class="ledger-edit-details-body"><div class="ledger-edit-grid"><label class="ledger-field"><span>${tt('归属','Scope')}</span><button type="button" class="ledger-select-trigger" id="fbScopeTrigger"><span id="fbScopeValue">${esc(scopeName())}</span><i>⌄</i></button></label><label class="ledger-field"><span>${tt('成员','Member')}</span><button type="button" class="ledger-select-trigger" id="fbWhoTrigger"><span id="fbWhoValue">${esc(memberName())}</span><i>⌄</i></button></label><label class="ledger-field full"><span>${tt('账户','Account')}</span><input class="ff-input" id="fbAccount" value="${esc(b.account||'')}" placeholder="${tt('例如：日常账户','For example: Daily account')}"></label></div><label class="ledger-workspace-toggle"><input id="fbWorkspace" type="checkbox" ${b.includeWorkspace?'checked':''}><span>${tt('同时计入团队工作区','Also include in team workspace')}</span></label></div></details>
    </div>`,`<button class="danger" id="fbDelete">${tt('删除','Delete')}</button><button data-close>${tt('取消','Cancel')}</button><button class="primary" id="fbSave">${tt('保存','Save')}</button>`);
    const refreshDirection=()=>$$('[data-ledger-dir]').forEach(button=>{const on=button.dataset.ledgerDir===draft.dir;button.classList.toggle('on',on);button.classList.toggle('out',on&&draft.dir==='out');button.classList.toggle('in',on&&draft.dir==='in');button.setAttribute('aria-pressed',String(on))});
    const refreshScope=()=>{const name=scopeName();$('#fbScopeValue').textContent=name;$('#fbScopeSummary').textContent=name;const projectScope=S.projects.some(project=>project.id===draft.scope);$('#fbWorkspace').disabled=!projectScope;if(!projectScope)$('#fbWorkspace').checked=false};
    const refreshWho=()=>$('#fbWhoValue').textContent=memberName();
    $$('[data-ledger-dir]').forEach(button=>button.onclick=()=>{draft.dir=button.dataset.ledgerDir;refreshDirection()});
    $('#fbScopeTrigger').onclick=e=>showDropdown(e.currentTarget,billScopeList().map(item=>({label:`${item.id===draft.scope?'✓ ':''}${esc(item.name)}`,pick:()=>{draft.scope=item.id;refreshScope()}})));
    $('#fbWhoTrigger').onclick=e=>showDropdown(e.currentTarget,S.members.map(item=>({label:`${item.id===draft.who?'✓ ':''}${esc(item.name)}`,pick:()=>{draft.who=item.id;refreshWho()}})));
    refreshDirection();refreshScope();refreshWho();
    $('#fbSave').onclick=()=>{
      const amount=Math.abs(+$('#fbAmount').value||0),title=$('#fbTitle').value.trim();
      if(!amount){$('#fbAmountError').textContent=tt('金额需大于 0','Amount must be greater than 0');$('#fbAmount').focus();return}
      if(!title){toast(tt('请填写说明','Enter a description'));$('#fbTitle').focus();return}
      const before=clone(b),scope=draft.scope;
      b.title=title;b.amount=amount;b.dir=draft.dir;b.cat=$('#fbCat').value.trim()||tt('其他','Other');b.date=$('#fbDate').value||TODAY;b.account=$('#fbAccount').value.trim()||tt('默认账户','Default account');b.who=draft.who;
      b.proj=S.projects.some(project=>project.id===scope)?scope:null;b.scopeType=b.proj?'project':scope==='workspace'?'workspace':'personal';b.workspaceId=b.proj||scope==='workspace'?'main':null;b.includeWorkspace=!!(b.proj&&$('#fbWorkspace').checked);
      recordActivity('编辑账单',b.title,'bill');save();$('#billModal').classList.remove('open');renderBooks();setUndo(tt('账单已更新','Entry updated'),()=>Object.assign(b,before));
    };
    $('#fbDelete').onclick=()=>{const button=$('#fbDelete');if(!button.dataset.arm){button.dataset.arm='1';button.textContent=tt('确认删除？','Delete entry?');setTimeout(()=>{if(button.isConnected){delete button.dataset.arm;button.textContent=tt('删除','Delete')}},2500);return}const before=clone(b);S.bills=S.bills.filter(item=>item.id!==b.id);recordActivity('删除账单',b.title,'bill');save();$('#billModal').classList.remove('open');renderBooks();setUndo(tt('账单已删除','Entry deleted'),()=>S.bills.push(before))};
  }

  function renderSearchFF(q){
    q=(q||'').trim().toLowerCase();const out=[];
    const has=(...v)=>!q||v.flat().filter(Boolean).join(' ').toLowerCase().includes(q);
    S.tasks.filter(t=>!t.archived&&has(t.title,t.tags,(t.subs||[]).map(s=>s.t),(t.comments||[]).map(c=>c.text),Object.values(t.custom||{}))).slice(0,10).forEach(t=>out.push({type:tt('任务','Task'),title:t.title,meta:`${(taskProject(t)||{}).name||tt('未归类任务','Unassigned task')} · ${COL_NAME[t.column]||tt('待办','Task')}`,open:()=>{closeSearchFF();setMode(t.column?'kanban':'todo');openDetail(t.id)}}));
    S.notes.filter(n=>has(n.content,n.tags)).slice(0,6).forEach(n=>out.push({type:tt('闪念','Note'),title:n.content.slice(0,70),meta:(n.tags||[]).join(' · '),open:()=>{closeSearchFF();setMode('notes');window.snapdoOpenNote?.(n.id)}}));
    S.projects.filter(p=>has(p.name)).forEach(p=>out.push({type:tt('项目','Project'),title:p.name,meta:p.team?tt('团队项目','Team project'):tt('个人项目','Personal project'),open:()=>{closeSearchFF();S.ui.boardProj=p.id;p.team?setMode('kanban'):setMode('todo')}}));
    S.members.filter(m=>has(m.name,m.mail,m.role)).forEach(m=>out.push({type:tt('成员','Member'),title:m.name,meta:`${m.role} · ${m.mail}`,open:()=>{closeSearchFF();settingsTab='team';openSettings();renderSettings()}}));
    S.bills.filter(b=>has(b.title,b.cat,b.account)).slice(0,8).forEach(b=>out.push({type:tt('账单','Entry'),title:b.title,meta:`${b.dir==='in'?'+':'−'}¥${fmtAmt(b.amount)} · ${b.date}`,open:()=>{closeSearchFF();setMode('books');openBillEditFF(b.id)}}));
    const host=$('#searchResults');let last='';
    host.innerHTML=out.map((r,i)=>{
      const icon=r.type===tt('任务','Task')?'i-todo':r.type===tt('闪念','Note')?'i-spark':r.type===tt('项目','Project')?'i-kanban':r.type===tt('成员','Member')?'i-users':'i-wallet';
      const group=last!==r.type?`<div class="search-group">${esc(r.type)}</div>`:'';last=r.type;
      return `${group}<div class="search-result ${i===FF.searchIndex?'active':''}" role="button" tabindex="0" data-ff-search="${i}">
        ${ic(icon,'ic sm')}<div class="sr-main"><div class="sr-title">${esc(r.title)}</div><div class="sr-meta">${esc(r.meta||'')}</div></div>${ic('i-upright','ic sm')}</div>`;
    }).join('')||`<div class="search-empty">${tt('没有找到匹配内容','No results')}<br><span>${tt('试试搜索任务、闪念、项目、成员或账单','Search tasks, notes, projects, members, or entries')}</span></div>`;
    FF.searchResults=out;$$('[data-ff-search]').forEach(b=>b.onclick=()=>out[+b.dataset.ffSearch].open());
  }
  function openSearchFF(){
    $('#searchLayer').classList.add('open');$('#searchInput').value='';FF.searchIndex=-1;
    renderSearchFF('');setTimeout(()=>$('#searchInput').focus(),30);
  }
  function closeSearchFF(){$('#searchLayer').classList.remove('open');FF.searchIndex=-1}
  $('#searchInput').addEventListener('input',e=>{e.stopImmediatePropagation();FF.searchIndex=-1;renderSearchFF(e.target.value)},true);
  $('#searchInput').addEventListener('keydown',e=>{
    if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;e.preventDefault();e.stopImmediatePropagation();
    const n=(FF.searchResults||[]).length;if(!n)return;
    if(e.key==='ArrowDown')FF.searchIndex=(FF.searchIndex+1+n)%n;
    if(e.key==='ArrowUp')FF.searchIndex=(FF.searchIndex-1+n)%n;
    if(e.key==='Enter'&&FF.searchIndex>=0){FF.searchResults[FF.searchIndex].open();return}
    renderSearchFF(e.currentTarget.value);
  },true);

  function enhanceOverview(){
    const cards=$$('#pageOverview .metric-card');cards.forEach((c,i)=>{c.dataset.jump=i===3?'books':'todo';c.tabIndex=0;c.onclick=()=>{if(i===3)setMode('books');else{S.ui.todoFilter=i===0||i===1?'all':'today';setMode('todo')}}});
    const eyebrow=$('#pageOverview .eyebrow');if(eyebrow)eyebrow.textContent='FastFlow / Overview';
    ensureAccessibleControls();
  }

  const baseAddProjectFF=addProject;
  addProject=function(name,color,team){
    if(S.projects.some(p=>p.name.trim().toLowerCase()===name.trim().toLowerCase())){toast(tt('项目名称不能重复','Project name must be unique'));return}
    baseAddProjectFF(name,color,team);const p=S.projects[S.projects.length-1];p.columns=clone(DEFAULT_COLUMNS);save();
  };
  const baseDeleteProjectFF=deleteProject;
  deleteProject=function(pid){
    const before={projects:clone(S.projects),tasks:clone(S.tasks),bills:clone(S.bills),ui:clone(S.ui)},name=(proj(pid)||{}).name;
    baseDeleteProjectFF(pid);setUndo(`${tt('项目已删除','Project deleted')} · ${name||''}`,()=>{S.projects=before.projects;S.tasks=before.tasks;S.bills=before.bills;S.ui=before.ui});
  };
  function openProjectEditFF(id){
    const p=proj(id);if(!p)return;
    modal(tt('项目设置','Project settings'),`<div class="bill-edit"><label class="full">${tt('项目名称','Project name')}<input id="fpName" value="${esc(p.name)}"></label><label>${tt('颜色','Color')}<input id="fpColor" type="color" value="${p.color}"></label><label>${tt('类型','Type')}<select id="fpType"><option value="team">${tt('团队项目','Team')}</option><option value="personal">${tt('个人项目','Personal')}</option></select></label><label>${tt('状态','Status')}<select id="fpStatus"><option value="active">${tt('进行中','Active')}</option><option value="archived">${tt('已归档','Archived')}</option></select></label><label>${tt('默认账本归属','Default ledger scope')}<select id="fpLedger"><option value="both">${tt('项目 + 团队空间','Project + workspace')}</option><option value="project">${tt('仅项目','Project only')}</option></select></label></div>`,`<button data-close>${tt('取消','Cancel')}</button><button class="primary" id="fpSave">${tt('保存','Save')}</button>`);
    $('#fpType').value=p.team?'team':'personal';$('#fpStatus').value=p.archived?'archived':'active';$('#fpLedger').value=p.ledgerMode||'both';
    $('#fpSave').onclick=()=>{const name=$('#fpName').value.trim();if(S.projects.some(x=>x.id!==p.id&&x.name.toLowerCase()===name.toLowerCase())){toast(tt('项目名称不能重复','Project name must be unique'));return}p.name=name||p.name;p.color=$('#fpColor').value;p.team=$('#fpType').value==='team';p.archived=$('#fpStatus').value==='archived';p.ledgerMode=$('#fpLedger').value;recordActivity('编辑项目',p.name,'project');save();$('#billModal').classList.remove('open');renderSettings();renderAll()};
  }
  function openMemberEdit(id){
    const m=member(id);if(!m)return;
    modal(tt('成员资料与权限','Member profile & permissions'),`<div class="bill-edit"><label class="full">${tt('姓名','Name')}<input id="fmName" value="${esc(m.name)}"></label><label>${tt('角色','Role')}<input id="fmRole" value="${esc(m.role||'')}"></label><label>${tt('邮箱','Email')}<input id="fmMail" type="email" value="${esc(m.mail||'')}"></label><label>${tt('头像字母','Avatar initial')}<input id="fmIni" maxlength="2" value="${esc(m.ini||'')}"></label><label>${tt('权限','Permission')}<select id="fmPermission"><option value="member">${tt('成员','Member')}</option><option value="admin">${tt('管理员','Admin')}</option><option value="viewer">${tt('只读','Viewer')}</option></select></label></div>`,`<button class="danger" id="fmRemove">${tt('移除成员','Remove')}</button><button data-close>${tt('取消','Cancel')}</button><button class="primary" id="fmSave">${tt('保存','Save')}</button>`);
    $('#fmPermission').value=m.permission||'member';$('#fmSave').onclick=()=>{m.name=$('#fmName').value.trim()||m.name;m.role=$('#fmRole').value.trim();m.mail=$('#fmMail').value.trim();m.ini=$('#fmIni').value.trim()||m.name[0];m.permission=$('#fmPermission').value;save();$('#billModal').classList.remove('open');renderSettings();renderAll()};
    $('#fmRemove').onclick=()=>{if(m.id===S.me){toast(tt('不能移除当前账号','Cannot remove current account'));return}S.tasks.forEach(t=>{if(t.assignee===m.id)t.assignee=S.me;t.collab=(t.collab||[]).filter(x=>x!==m.id)});S.bills.forEach(b=>{if(b.who===m.id)b.who=S.me});S.members=S.members.filter(x=>x.id!==m.id);recordActivity('移除成员',m.name,'project');save();$('#billModal').classList.remove('open');renderSettings();renderAll();toast(tt('成员已移除，关联任务已交接给我','Member removed and tasks reassigned'))};
  }
  function replaceBrandText(root){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let node;
    while((node=walker.nextNode()))node.nodeValue=node.nodeValue.replace(/SnapDo 随手/g,'快流 FastFlow').replace(/SnapDo/g,'FastFlow');
  }
  function enhanceDetailDisclosure(panel=$('#detailPanel')){
    const actions=panel?.querySelector('.note-actions');if(!actions||panel.querySelector('#noteMoreActions'))return;
    panel.classList.remove('ff-conversation-detail','composer-open');
    FF.detailPopover=null;FF.composerOpen=false;FF.lastDetailId=null;
    const secondary=['#noteLinkProject','#noteSplit','#notePin','#noteArchive'].map(s=>panel.querySelector(s)).filter(Boolean);
    if(!secondary.length)return;
    const details=document.createElement('details');details.id='noteMoreActions';details.className='ff-disclosure note-more-actions';
    details.innerHTML=`<summary><span>${ic('i-more','ic sm')}${tt('更多整理操作','More organization actions')}</span><small>${secondary.length} ${tt('项','items')}</small></summary><div class="ff-disclosure-body note-secondary-actions"></div>`;
    actions.after(details);const body=details.querySelector('.note-secondary-actions');secondary.forEach(b=>body.appendChild(b));
  }
  const baseRenderSettingsFF=renderSettings;
  renderSettings=function(){
    baseRenderSettingsFF();
    const host=$('#stMain');if(!host)return;
    replaceBrandText(host);
    if(settingsTab==='general'){
      const localeControl=host.querySelector('[data-locale]')?.closest('.st-inline');
      if(localeControl){
        const language=currentLanguage();localeControl.className='settings-language-control';
        localeControl.innerHTML=`<button type="button" class="settings-language-button" id="settingsLanguageButton" data-language-anchor aria-haspopup="listbox" aria-expanded="false">
          ${languageFlag(language)}<span><b>${esc(language.name)}</b><small>${esc(language.locale)}</small></span>${ic('i-chevron-down','ic sm')}
        </button>`;
        $('#settingsLanguageButton').onclick=e=>{e.stopPropagation();openLanguageMenu(e.currentTarget)};
        $('#settingsLanguageButton').onkeydown=e=>{if(e.key==='ArrowDown'){e.preventDefault();openLanguageMenu(e.currentTarget);setTimeout(()=>$('#ffLanguageMenu [aria-selected="true"]')?.focus(),0)}};
      }
    }
    if(settingsTab==='team'){
      $$('.member-row').forEach((row,i)=>{const m=S.members[i];if(!m)return;const b=document.createElement('button');b.className='proj-edit';b.textContent=tt('资料/权限','Profile');b.onclick=()=>openMemberEdit(m.id);row.appendChild(b)});
      $$('.proj-row').forEach((row,i)=>{const p=S.projects[i];if(!p)return;const b=document.createElement('button');b.className='proj-edit';b.textContent=tt('完整设置','Settings');b.onclick=e=>{e.stopPropagation();openProjectEditFF(p.id)};row.insertBefore(b,row.querySelector('.proj-del'))});
    }
    if(settingsTab==='general'&&!$('#ffDataModelSettings')){
      host.insertAdjacentHTML('beforeend',`<div class="st-group">${tt('工作流模型','Workflow model')}</div><div class="st-row" id="ffDataModelSettings"><div class="sl"><div class="t">${tt('标签与自定义字段','Tags & custom fields')}</div><div class="d">${tt('统一管理任务属性，详情中按需披露','Manage task metadata used in details')}</div></div><button class="btn" id="settingsTags">${tt('标签','Tags')}</button><button class="btn" id="settingsFields">${tt('自定义字段','Fields')}</button></div>`);
      $('#settingsTags').onclick=openTagManager;$('#settingsFields').onclick=openFieldManager;
      const palette=priorityPalette();
      host.insertAdjacentHTML('beforeend',`<div class="st-row priority-appearance-row" id="ffPriorityAppearance"><div class="sl"><div class="t">${tt('优先级颜色','Priority colors')}</div><div class="d">${tt('任务卡片的轻底色、左侧色条、边框与标记都由优先级统一决定；不再提供独立卡片颜色。','Priority consistently controls the task card tint, left rail, border, and marker; separate card colors are retired.')}</div></div><span class="priority-setting-swatches" aria-label="${tt('高、中、低、无优先级色板预览','High, medium, low and none priority palette preview')}">${[['high',tt('高','High')],['mid',tt('中','Medium')],['low',tt('低','Low')],['none',tt('无','None')]].map(([key,label])=>`<i style="--priority-swatch:${palette[key]}" title="${label}"></i>`).join('')}</span><button class="btn" id="settingsPriorityPalette">${tt('优先级色板','Priority palette')}</button></div>`);
      $('#settingsPriorityPalette').onclick=()=>openPriorityPalette('settings');
    }
    if(settingsTab==='general'&&!$('#ffPresentationSettings')){
      const policy=window.FastFlowUI?.notesIntroPolicy?.()||{mode:'dismissible'};
      host.insertAdjacentHTML('beforeend',`<div class="st-group">${tt('页面提示','Page hints')}</div><div class="st-row" id="ffPresentationSettings"><div class="sl"><div class="t">${tt('闪念箱说明','Notes introduction')}</div><div class="d">${tt('工作区策略：可让用户关闭并记住，也可始终展示或完全隐藏。','Workspace policy: let people dismiss it, force it to stay visible, or hide it.')}</div></div><div class="hint-policy-control" role="radiogroup" aria-label="${tt('闪念箱说明展示策略','Notes introduction display policy')}"><button type="button" data-notes-intro-mode="dismissible" class="${policy.mode==='dismissible'?'on':''}" aria-pressed="${policy.mode==='dismissible'}">${tt('可关闭','Dismissible')}</button><button type="button" data-notes-intro-mode="force" class="${policy.mode==='force'?'on':''}" aria-pressed="${policy.mode==='force'}">${tt('始终显示','Always show')}</button><button type="button" data-notes-intro-mode="off" class="${policy.mode==='off'?'on':''}" aria-pressed="${policy.mode==='off'}">${tt('不显示','Hide')}</button></div><button class="btn" id="resetNotesIntro">${tt('重新显示','Show again')}</button></div>`);
      $$('[data-notes-intro-mode]').forEach(button=>button.onclick=()=>{
        const mode=button.dataset.notesIntroMode;recordActivity('更新闪念箱提示策略',mode,'settings');window.FastFlowUI?.setNotesIntroMode?.(mode);renderSettings();
      });
      $('#resetNotesIntro').onclick=()=>{window.FastFlowUI?.resetNotesIntroDismissal?.();toast(tt('闪念箱说明已重新显示','Notes introduction restored'))};
    }
    if(settingsTab==='sync'){
      host.insertAdjacentHTML('afterbegin',`<div class="sync-live"><i></i><span>${tt('团队实时同步已启用 · BroadcastChannel 原型通道','Live team sync enabled · prototype channel')}</span></div>`);
    }
    if(settingsTab==='notify'){
      host.insertAdjacentHTML('beforeend',`<div class="st-row"><div class="sl"><div class="t">${tt('系统级提醒','System notification')}</div><div class="d">${tt('使用浏览器系统通知权限发送到期提醒','Uses browser notification permission')}</div></div><button class="btn primary" id="settingsSystemNotify">${tt('授权并测试','Enable & test')}</button></div><div class="st-row"><div class="sl"><div class="t">${tt('通知中心','Notification center')}</div></div><button class="btn" id="settingsOpenNotices">${tt('打开','Open')}</button></div>`);
      $('#settingsSystemNotify').onclick=requestSystemNotifications;$('#settingsOpenNotices').onclick=()=>setMode('notifications');
    }
  };

  function installHandlers(){
    installTopUtilities();installPages();installBatchActions();installBookRangeControl();
    $('#calendarBtn').addEventListener('click',()=>setTimeout(renderCalendarFF,0),true);
    $('#searchTrigger').addEventListener('click',e=>{e.preventDefault();e.stopImmediatePropagation();openSearchFF()},true);
    $('#bookMinePill').addEventListener('click',e=>{if(S.ui.bookScope==='me'){e.preventDefault();e.stopImmediatePropagation();toast(tt('个人账默认只显示自己','Personal ledger is already yours'))}},true);
    document.addEventListener('keydown',e=>{
      if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='n'){e.preventDefault();setMode('notifications')}
      if((e.ctrlKey||e.metaKey)&&e.shiftKey&&e.key.toLowerCase()==='r'){e.preventDefault();setMode('reports')}
    });
    document.addEventListener('keydown',e=>{
      if(e.key==='Escape'&&['timeline','reports','notifications'].includes(mode)&&!$('#billModal').classList.contains('open')&&!$('#searchLayer').classList.contains('open')){
        e.preventDefault();e.stopImmediatePropagation();setMode(firstEnabledFeature());
      }
      if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){
        e.preventDefault();e.stopImmediatePropagation();openSearchFF();
      }
    },true);
    window.addEventListener('focus',scheduleNotifications);
    window.addEventListener('resize',()=>{if(mode==='kanban')fitKanbanLayout()});
    let tagQueued=false;
    const tagObserver=new MutationObserver(()=>{
      if(tagQueued)return;tagQueued=true;requestAnimationFrame(()=>{tagQueued=false;applyTagColors($('#detailPanel'));applyTagColors($('#pageNotes'));enhanceDetailDisclosure()});
    });
    tagObserver.observe($('#detailPanel'),{subtree:true,childList:true});
    tagObserver.observe($('#pageNotes'),{subtree:true,childList:true});
  }
  function ensureAccessibleControls(){
    $$('button').forEach(b=>{
      if(!b.getAttribute('aria-label')&&!b.textContent.trim())b.setAttribute('aria-label',b.title||tt('操作','Action'));
    });
    $$('.metric-card[data-jump]').forEach(c=>{c.setAttribute('role','button');c.setAttribute('aria-label',`${c.querySelector('.label')?.textContent||tt('统计','Metric')} · ${tt('打开详情','Open details')}`);c.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();c.click()}}});
  }

  installHandlers();syncBoardColumns();scheduleNotifications();
  const baseRenderAllFF=renderAll;
  renderAll=function(){normalize();syncBoardColumns();baseRenderAllFF();installTopUtilities();installPages();installBookRangeControl();updateNoticeBadge();if(mode==='timeline')renderTimeline();if(mode==='reports')renderReports();if(mode==='notifications')renderNotifications();applyTagColors();enhanceDetailDisclosure();ensureAccessibleControls()};
  renderAll();
  setInterval(scheduleNotifications,60000);

  /* ================================================================
     Desktop capture layer
     The status rail can be disabled independently. The voice orb stays
     callable by its own shortcut and deforms itself in response to audio.
  ================================================================ */
  const captureState={
    cells:[],railKey:'',railTimer:0,updateFrame:0,recordingHotkey:false,
    listening:false,transcript:'',finalText:'',interimText:'',recognition:null,
    stream:null,audioContext:null,analyser:null,audioData:null,meterFrame:0,
    energy:0,demoUntil:0,warnedMic:false,reducedMotion:window.matchMedia('(prefers-reduced-motion: reduce)')
  };
  function ensureCaptureSettings(){
    let changed=false;
    if(typeof S.settings.captureRail!=='boolean'){S.settings.captureRail=true;changed=true}
    if(typeof S.settings.voiceAutoListen!=='boolean'){S.settings.voiceAutoListen=true;changed=true}
    if(!S.settings.voiceOrbHotkey||typeof S.settings.voiceOrbHotkey!=='object'){
      S.settings.voiceOrbHotkey={ctrl:true,shift:false,alt:true,key:'Space'};changed=true;
    }else{
      S.settings.voiceOrbHotkey={ctrl:!!S.settings.voiceOrbHotkey.ctrl,shift:!!S.settings.voiceOrbHotkey.shift,
        alt:!!S.settings.voiceOrbHotkey.alt,key:S.settings.voiceOrbHotkey.key||'Space'};
    }
    return changed;
  }
  const captureSettingsChanged=ensureCaptureSettings();
  const captureLayer=document.createElement('div');
  captureLayer.className='ff-capture-layer';
  captureLayer.id='ffCaptureLayer';
  captureLayer.innerHTML=`<button type="button" class="ff-status-rail" id="ffStatusRail" aria-label="${tt('桌面任务状态轨，双击呼出语音球','Desktop task rail, double-click for voice orb')}">
      <span class="ff-status-rail-cells" id="ffStatusRailCells" aria-hidden="true"></span>
    </button>
    <div class="ff-voice-orb-host" id="ffVoiceOrbHost" aria-hidden="true">
      <form class="ff-voice-text-entry" id="ffVoiceTextEntry" autocomplete="off">
        <input id="ffVoiceTextInput" type="text" maxlength="500" placeholder="${tt('输入闪念，按 Enter 收纳','Type a note and press Enter')}" aria-label="${tt('文字补录','Type a note')}">
      </form>
      <button type="button" class="ff-voice-orb-button" id="ffVoiceOrb" aria-label="${tt('开始语音捕捉','Start voice capture')}" aria-pressed="false">
        <span class="ff-voice-orb-surface" id="ffVoiceOrbSurface">
          <img class="ff-voice-orb-image" id="ffVoiceOrbImage" src="assets/fastflow-voice-orb.png" alt="">
        </span>
      </button>
      <span class="ff-capture-sr" id="ffVoiceOrbStatus" aria-live="polite"></span>
    </div>`;
  document.body.appendChild(captureLayer);

  const captureRail=$('#ffStatusRail'),captureCellsHost=$('#ffStatusRailCells');
  const voiceHost=$('#ffVoiceOrbHost'),voiceOrb=$('#ffVoiceOrb');
  const voiceSurface=$('#ffVoiceOrbSurface'),voiceImage=$('#ffVoiceOrbImage');
  const voiceStatus=$('#ffVoiceOrbStatus'),voiceTextForm=$('#ffVoiceTextEntry'),voiceTextInput=$('#ffVoiceTextInput');
  captureCellsHost.innerHTML=Array.from({length:48},(_,i)=>{
    const tone=i<24?'green':i<36?'amber':'red';
    return `<span class="ff-status-cell tone-${tone}" style="--cell-delay:${Math.abs(47-i)*7}ms"></span>`;
  }).join('');
  captureState.cells=[...captureCellsHost.children];

  function currentCaptureWorkload(){
    const pool=(S.tasks||[]).filter(t=>t&&!t.archived&&myTask(t));
    const open=pool.filter(t=>!t.done);
    const urgent=open.filter(t=>t.due&&t.due<=TODAY);
    const pending=open.filter(t=>!t.due||t.due>TODAY);
    const doneToday=pool.filter(t=>t.done&&t.doneAt===TODAY);
    return {open:open.length,urgent:urgent.length,pending:pending.length,doneToday:doneToday.length,
      tone:urgent.length?'red':open.length?'amber':'green'};
  }
  function updateCaptureRail(force=false){
    const enabled=S.settings.captureRail!==false;
    captureRail.hidden=!enabled;
    document.body.classList.toggle('ff-capture-rail-on',enabled);
    if(!enabled)return;
    const work=currentCaptureWorkload();
    const key=`${work.open}:${work.urgent}:${work.pending}:${work.doneToday}:${work.tone}`;
    const greenCount=work.open===0?24:Math.max(2,Math.min(24,Math.round(24*work.doneToday/Math.max(1,work.doneToday+work.open))));
    const amberCount=work.pending?Math.max(2,Math.min(12,Math.ceil(12*work.pending/Math.max(1,work.open)))):0;
    const redCount=work.urgent?Math.max(2,Math.min(12,Math.ceil(12*work.urgent/Math.max(1,work.open)))):0;
    captureState.cells.forEach((cell,i)=>{
      const zoneStart=i<24?0:i<36?24:36;
      const zoneLength=i<24?24:12;
      const zoneCount=i<24?greenCount:i<36?amberCount:redCount;
      const position=i-zoneStart;
      const live=position>=zoneLength-zoneCount;
      cell.classList.toggle('is-live',live);
      cell.classList.toggle('is-soft',!live&&((i<24&&work.tone==='green')||(i>=24&&i<36&&work.tone==='amber')||(i>=36&&work.tone==='red')));
    });
    const label=tt(
      `任务状态：今日到期 ${work.urgent}，待完成 ${work.open}，今日完成 ${work.doneToday}。双击呼出语音球`,
      `Tasks: ${work.urgent} due today, ${work.open} open, ${work.doneToday} completed today. Double-click for voice orb`
    );
    captureRail.title=label;captureRail.setAttribute('aria-label',label);
    if(force||captureState.railKey&&captureState.railKey!==key){
      captureRail.classList.remove('is-changing');void captureRail.offsetWidth;captureRail.classList.add('is-changing');
      clearTimeout(captureState.railTimer);captureState.railTimer=setTimeout(()=>captureRail.classList.remove('is-changing'),980);
    }
    captureState.railKey=key;
  }
  function scheduleCaptureRail(force=false){
    if(captureState.updateFrame)return;
    captureState.updateFrame=requestAnimationFrame(()=>{captureState.updateFrame=0;updateCaptureRail(force)});
  }

  function orbText(){
    return `${captureState.finalText} ${captureState.interimText}`.replace(/\s+/g,' ').trim();
  }
  function setVoiceStatus(text){
    voiceStatus.textContent=text||'';
    if(text)voiceOrb.title=text;
  }
  function resetOrbShape(){
    voiceSurface.style.removeProperty('transform');
    voiceSurface.style.removeProperty('border-radius');
    voiceImage.style.removeProperty('transform');
    captureState.energy=0;
  }
  function morphVoiceOrb(level,now){
    if(captureState.reducedMotion.matches){resetOrbShape();return}
    captureState.energy=captureState.energy*.76+level*.24;
    const energy=captureState.energy,phase=now*.012;
    const xWave=Math.sin(phase),yWave=Math.cos(phase*.81),cross=Math.sin(phase*.57+1.2);
    const sx=1+xWave*(.016+energy*.115)+energy*.018;
    const sy=1+yWave*(.014+energy*.094)-energy*.01;
    const rotate=cross*(.4+energy*2.3);
    const warp=Math.max(-12,Math.min(12,xWave*energy*14));
    const warp2=Math.max(-11,Math.min(11,yWave*energy*13));
    voiceSurface.style.transform=`scale3d(${sx.toFixed(4)},${sy.toFixed(4)},1) rotate(${rotate.toFixed(3)}deg)`;
    voiceSurface.style.borderRadius=`${(50+warp).toFixed(2)}% ${(50-warp).toFixed(2)}% ${(50+warp2).toFixed(2)}% ${(50-warp2).toFixed(2)}% / ${(50-warp2).toFixed(2)}% ${(50+warp).toFixed(2)}% ${(50+warp2).toFixed(2)}% ${(50-warp).toFixed(2)}%`;
    voiceImage.style.transform=`translate3d(${(xWave*energy*3.4).toFixed(2)}px,${(yWave*energy*2.6).toFixed(2)}px,0) scale(${(1.075+energy*.046).toFixed(4)})`;
  }
  function meterLoop(now){
    if(!captureState.listening)return;
    let level=0;
    if(Date.now()<captureState.demoUntil){
      level=.54+.27*Math.sin(now*.0085)+.12*Math.sin(now*.019);
      level=Math.max(.22,Math.min(.92,level));
    }else if(captureState.analyser&&captureState.audioData){
      captureState.analyser.getByteTimeDomainData(captureState.audioData);
      let sum=0;for(let i=0;i<captureState.audioData.length;i++){const n=(captureState.audioData[i]-128)/128;sum+=n*n}
      const rms=Math.sqrt(sum/captureState.audioData.length);
      level=Math.max(0,Math.min(1,(rms-.008)*18));
    }else{
      level=.24+.18*Math.sin(now*.0065)+.1*Math.sin(now*.014);
      level=Math.max(.06,Math.min(.52,level));
    }
    voiceHost.classList.toggle('is-speaking',level>.11);
    morphVoiceOrb(level,now);
    captureState.meterFrame=requestAnimationFrame(meterLoop);
  }
  function stopAudioMeter(){
    cancelAnimationFrame(captureState.meterFrame);captureState.meterFrame=0;
    captureState.stream?.getTracks().forEach(track=>track.stop());captureState.stream=null;
    if(captureState.audioContext){captureState.audioContext.close().catch(()=>{});captureState.audioContext=null}
    captureState.analyser=null;captureState.audioData=null;
  }
  async function startAudioMeter(){
    if(!navigator.mediaDevices?.getUserMedia)return;
    try{
      const stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
      if(!captureState.listening){stream.getTracks().forEach(track=>track.stop());return}
      const AudioCtor=window.AudioContext||window.webkitAudioContext;if(!AudioCtor){stream.getTracks().forEach(track=>track.stop());return}
      captureState.stream=stream;captureState.audioContext=new AudioCtor();
      const source=captureState.audioContext.createMediaStreamSource(stream);
      captureState.analyser=captureState.audioContext.createAnalyser();captureState.analyser.fftSize=256;
      captureState.audioData=new Uint8Array(captureState.analyser.fftSize);source.connect(captureState.analyser);
    }catch(error){
      if(!captureState.warnedMic){
        captureState.warnedMic=true;
        toast(tt('麦克风不可用，已保留动效演示；按 T 可文字补录','Microphone unavailable; motion demo remains. Press T to type'));
      }
    }
  }
  function startSpeechRecognition(){
    const SpeechCtor=window.SpeechRecognition||window.webkitSpeechRecognition;
    if(!SpeechCtor)return;
    try{
      const recognition=new SpeechCtor();
      recognition.lang=S.settings.locale||'zh-CN';recognition.continuous=true;recognition.interimResults=true;
      recognition.onresult=event=>{
        let interim='';
        for(let i=event.resultIndex;i<event.results.length;i++){
          const text=event.results[i][0]?.transcript||'';
          if(event.results[i].isFinal)captureState.finalText+=`${text} `;else interim+=text;
        }
        captureState.interimText=interim;captureState.transcript=orbText();
        setVoiceStatus(captureState.transcript?tt(`正在聆听：${captureState.transcript}`,...[`Listening: ${captureState.transcript}`]):tt('正在聆听','Listening'));
      };
      recognition.onerror=event=>{
        if(!['no-speech','aborted'].includes(event.error||''))setVoiceStatus(tt('继续聆听；也可按 T 文字补录','Still listening; press T to type instead'));
      };
      recognition.onend=()=>{if(captureState.recognition===recognition)captureState.recognition=null};
      captureState.recognition=recognition;recognition.start();
    }catch(error){captureState.recognition=null}
  }
  function startListening(){
    if(captureState.listening)return;
    voiceHost.classList.add('is-open','is-listening');voiceHost.classList.remove('is-typing','is-captured');
    voiceHost.setAttribute('aria-hidden','false');voiceOrb.setAttribute('aria-pressed','true');
    voiceOrb.setAttribute('aria-label',tt('停止并收纳语音','Stop and capture voice'));
    captureState.listening=true;captureState.finalText='';captureState.interimText='';captureState.transcript='';
    setVoiceStatus(tt('正在聆听','Listening'));
    startSpeechRecognition();startAudioMeter();
    cancelAnimationFrame(captureState.meterFrame);captureState.meterFrame=requestAnimationFrame(meterLoop);
  }
  function commitVoiceCapture(text){
    const value=String(text||'').trim();if(!value)return false;
    if(typeof window.snapdoCreateNote==='function')window.snapdoCreateNote(value);
    voiceHost.classList.remove('is-listening','is-speaking','is-typing');voiceHost.classList.add('is-captured');
    voiceOrb.setAttribute('aria-pressed','false');setVoiceStatus(tt('已收纳到闪念','Captured to notes'));
    setTimeout(()=>{voiceHost.classList.remove('is-open','is-captured');voiceHost.setAttribute('aria-hidden','true');document.body.classList.remove('ff-voice-orb-open');resetOrbShape()},560);
    return true;
  }
  function stopListening({commit=false,keepOpen=true}={}){
    if(!captureState.listening)return false;
    captureState.listening=false;
    try{captureState.recognition?.stop()}catch(error){}
    captureState.recognition=null;stopAudioMeter();
    voiceHost.classList.remove('is-listening','is-speaking');voiceOrb.setAttribute('aria-pressed','false');
    voiceOrb.setAttribute('aria-label',tt('开始语音捕捉','Start voice capture'));resetOrbShape();
    const text=orbText();captureState.transcript=text;captureState.interimText='';
    if(commit&&commitVoiceCapture(text))return true;
    setVoiceStatus(text?tt(`已暂停：${text}`,...[`Paused: ${text}`]):tt('已暂停，单击继续','Paused, click to continue'));
    if(!keepOpen)hideVoiceOrb();return false;
  }
  function showVoiceOrb({listen=S.settings.voiceAutoListen!==false,demo=false}={}){
    voiceHost.classList.add('is-open');voiceHost.classList.remove('is-captured');
    voiceHost.setAttribute('aria-hidden','false');
    document.body.classList.add('ff-voice-orb-open');
    if(demo)captureState.demoUntil=Date.now()+9000;
    setVoiceStatus(tt('语音球已呼出；单击聆听，按 T 文字补录','Voice orb open; click to listen or press T to type'));
    if(listen)setTimeout(()=>{if(voiceHost.classList.contains('is-open'))startListening()},90);else voiceOrb.focus({preventScroll:true});
  }
  function hideVoiceOrb(){
    if(captureState.listening)stopListening({commit:false,keepOpen:true});
    captureState.demoUntil=0;
    voiceHost.classList.remove('is-open','is-listening','is-speaking','is-typing','is-captured');
    document.body.classList.remove('ff-voice-orb-open');
    voiceHost.setAttribute('aria-hidden','true');voiceTextInput.value='';resetOrbShape();
  }
  function toggleVoiceOrb(){
    if(!voiceHost.classList.contains('is-open')){showVoiceOrb();return}
    if(captureState.listening){
      const captured=stopListening({commit:true,keepOpen:false});if(!captured)hideVoiceOrb();
    }else hideVoiceOrb();
  }
  function openVoiceTyping(){
    if(captureState.listening)stopListening({commit:false,keepOpen:true});
    voiceHost.classList.add('is-open','is-typing');voiceHost.setAttribute('aria-hidden','false');
    setVoiceStatus(tt('文字补录','Type a note'));setTimeout(()=>voiceTextInput.focus(),0);
  }

  voiceOrb.onclick=()=>captureState.listening?stopListening({commit:true,keepOpen:true}):startListening();
  voiceOrb.oncontextmenu=e=>{e.preventDefault();openVoiceTyping()};
  captureRail.ondblclick=e=>{e.preventDefault();showVoiceOrb()};
  captureRail.onclick=e=>{if(e.detail===0)showVoiceOrb()};
  voiceTextForm.onsubmit=e=>{
    e.preventDefault();const value=voiceTextInput.value.trim();
    if(!value){voiceTextInput.focus();return}
    if(commitVoiceCapture(value))voiceTextInput.value='';
  };
  voiceTextInput.onkeydown=e=>{
    if(e.key==='Enter'){
      e.preventDefault();e.stopPropagation();const value=voiceTextInput.value.trim();
      if(value&&commitVoiceCapture(value))voiceTextInput.value='';
      return;
    }
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();hideVoiceOrb()}
  };
  document.addEventListener('keydown',e=>{
    if(captureState.recordingHotkey)return;
    if(matchHotkey(e,S.settings.voiceOrbHotkey)){
      e.preventDefault();e.stopImmediatePropagation();toggleVoiceOrb();return;
    }
    if(!voiceHost.classList.contains('is-open'))return;
    if(e.key==='Escape'){
      e.preventDefault();e.stopImmediatePropagation();hideVoiceOrb();return;
    }
    if(e.key==='Enter'&&captureState.listening){
      e.preventDefault();e.stopImmediatePropagation();stopListening({commit:true,keepOpen:true});return;
    }
    if(!e.ctrlKey&&!e.altKey&&!e.metaKey&&e.key.toLowerCase()==='t'&&document.activeElement!==voiceTextInput){
      e.preventDefault();e.stopImmediatePropagation();openVoiceTyping();
    }
  },true);

  function sameHotkey(a,b){
    return !!a&&!!b&&!!a.ctrl===!!b.ctrl&&!!a.shift===!!b.shift&&!!a.alt===!!b.alt&&a.key===b.key;
  }
  function installCaptureSettings(){
    const host=$('#stMain');if(!host)return;
    if(settingsTab==='hotkey'){
      const mainRow=$('#hkRec')?.closest('.st-row');
      if(mainRow&&!$('#ffVoiceHotkeyRow')){
        const row=document.createElement('div');row.className='st-row';row.id='ffVoiceHotkeyRow';
        row.innerHTML=`<div class="sl"><div class="t">${tt('独立呼出语音球','Open voice orb independently')}</div>
          <div class="d">${tt('状态轨关闭、主窗体隐藏时也可呼出；单击开始/停止，T 文字补录','Works with the rail off and the main window hidden; click to listen, T to type')}</div></div>
          <div class="ff-capture-setting-actions"><span class="hotkey-box" id="ffVoiceHotkeyBox">${hotkeyKbd(S.settings.voiceOrbHotkey)}</span>
          <button class="btn" id="ffVoiceHotkeyRec">${tt('录制','Record')}</button><button class="btn primary" id="ffVoiceOrbTry">${tt('立即呼出','Open now')}</button></div>`;
        mainRow.after(row);
        $('#ffVoiceOrbTry').onclick=()=>showVoiceOrb();
        $('#ffVoiceHotkeyRec').onclick=()=>{
          const box=$('#ffVoiceHotkeyBox');box.classList.add('recording');box.textContent=tt('请按下组合键…','Press a shortcut…');
          captureState.recordingHotkey=true;let finished=false;
          const finish=()=>{if(finished)return;finished=true;captureState.recordingHotkey=false;document.removeEventListener('keydown',record,true)};
          const record=e=>{
            e.preventDefault();e.stopImmediatePropagation();
            if(['Control','Shift','Alt','Meta'].includes(e.key))return;
            if(!e.ctrlKey&&!e.shiftKey&&!e.altKey){box.textContent=tt('需含 Ctrl / Shift / Alt','Include Ctrl, Shift, or Alt');return}
            const next={ctrl:e.ctrlKey,shift:e.shiftKey,alt:e.altKey,key:e.code};
            if(sameHotkey(next,S.settings.hotkey)){box.textContent=tt('不能与主窗体快捷键相同','Choose a shortcut different from the main window');return}
            S.settings.voiceOrbHotkey=next;recordActivity('更新语音球快捷键',fmtHotkey(next).join('+'),'settings');
            finish();save();renderSettings();toast(tt(`语音球快捷键：${fmtHotkey(next).join('+')}`,`Voice orb shortcut: ${fmtHotkey(next).join('+')}`));
          };
          document.addEventListener('keydown',record,true);
          setTimeout(()=>{if(finished)return;finish();renderSettings()},8000);
        };
      }
    }
    if(settingsTab==='general'&&!$('#ffCaptureSettings')){
      const details=document.createElement('details');details.className='ff-disclosure ff-capture-settings-details';details.id='ffCaptureSettings';
      details.innerHTML=`<summary><span>${tt('桌面捕捉层','Desktop capture layer')}</span>
        <small>${tt(`状态轨${S.settings.captureRail?'开启':'关闭'} · ${fmtHotkey(S.settings.voiceOrbHotkey).join('+')}`,`Rail ${S.settings.captureRail?'on':'off'} · ${fmtHotkey(S.settings.voiceOrbHotkey).join('+')}`)}</small></summary>
        <div class="ff-disclosure-body">
          <div class="st-row"><div class="sl"><div class="t">${tt('左侧任务状态轨','Left task status rail')}</div>
            <div class="d">${tt('极窄分段显示任务压力；双击任意位置呼出语音球','Ultra-thin segmented task pressure; double-click anywhere to open the orb')}</div></div>
            <span class="toggle ${S.settings.captureRail?'on':''}" id="ffCaptureRailToggle" role="switch" tabindex="0" aria-label="${tt('显示左侧任务状态轨','Show left task status rail')}" aria-checked="${S.settings.captureRail}"></span></div>
          <div class="st-row"><div class="sl"><div class="t">${tt('呼出后自动聆听','Listen immediately when opened')}</div>
            <div class="d">${tt('关闭后先显示静止球体，单击才启用麦克风','When off, the orb waits for a click before using the microphone')}</div></div>
            <span class="toggle ${S.settings.voiceAutoListen?'on':''}" id="ffVoiceAutoToggle" role="switch" tabindex="0" aria-label="${tt('呼出语音球后自动聆听','Listen immediately after opening voice orb')}" aria-checked="${S.settings.voiceAutoListen}"></span></div>
          <div class="st-row"><div class="sl"><div class="t">${tt('试用语音入口','Try voice capture')}</div>
            <div class="ff-capture-setting-note">${tt('Enter 收纳 · Esc 关闭 · T 文字补录','Enter captures · Esc closes · T opens typing')}</div></div>
            <button class="btn primary" id="ffCaptureTry">${tt('呼出语音球','Open voice orb')}</button></div>
        </div>`;
      host.appendChild(details);
      const railToggle=$('#ffCaptureRailToggle'),autoToggle=$('#ffVoiceAutoToggle');
      railToggle.onclick=e=>{
        S.settings.captureRail=!S.settings.captureRail;e.currentTarget.classList.toggle('on',S.settings.captureRail);
        e.currentTarget.setAttribute('aria-checked',String(S.settings.captureRail));recordActivity('更新桌面状态轨',S.settings.captureRail?'开启':'关闭','settings');
        save();updateCaptureRail(true);renderSettings();toast(tt(`桌面状态轨已${S.settings.captureRail?'开启':'关闭'}`,`Desktop rail ${S.settings.captureRail?'enabled':'disabled'}`));
      };
      autoToggle.onclick=e=>{
        S.settings.voiceAutoListen=!S.settings.voiceAutoListen;e.currentTarget.classList.toggle('on',S.settings.voiceAutoListen);
        e.currentTarget.setAttribute('aria-checked',String(S.settings.voiceAutoListen));recordActivity('更新语音球自动聆听',S.settings.voiceAutoListen?'开启':'关闭','settings');
        save();renderSettings();
      };
      [railToggle,autoToggle].forEach(control=>control.onkeydown=e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();control.click()}
      });
      $('#ffCaptureTry').onclick=()=>showVoiceOrb({listen:true,demo:true});
    }
  }

  const baseRenderSettingsCapture=renderSettings;
  renderSettings=function(){baseRenderSettingsCapture();installCaptureSettings()};
  const baseSaveCapture=save;
  save=function(){baseSaveCapture();scheduleCaptureRail()};
  const baseRenderAllCapture=renderAll;
  renderAll=function(){baseRenderAllCapture();scheduleCaptureRail()};
  if(captureSettingsChanged)save();
  updateCaptureRail(true);

  /* ==================================================================
     Silky kanban sorting
     Pointer overlay + RAF + inverted swap thresholds + FLIP layout motion.
     ================================================================== */
  const kanbanSort={
    pending:null,active:null,point:null,raf:0,suppressClickUntil:0,
    animations:new WeakMap(),layoutRects:new Map(),dropZone:null
  };
  const kanbanReducedMotion=()=>window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const kanbanInteractiveTarget=target=>target.closest?.('button,input,textarea,select,a,[contenteditable="true"]');
  const kanbanCards=zone=>[...zone.children].filter(el=>
    el.classList?.contains('kcard')&&!el.classList.contains('ff-drag-source')
  );
  const snapshotRect=element=>{
    const rect=element.getBoundingClientRect();
    return {left:rect.left,top:rect.top,right:rect.right,bottom:rect.bottom,width:rect.width,height:rect.height};
  };
  function cacheKanbanLayout(){
    kanbanSort.layoutRects.clear();
    $$('.kb-cards .kcard:not(.ff-drag-source)').forEach(el=>
      kanbanSort.layoutRects.set(el,snapshotRect(el))
    );
  }
  function shiftKanbanLayout({x=0,y=0},scope){
    kanbanSort.layoutRects.forEach((rect,card)=>{
      if(scope&&!scope.contains(card))return;
      kanbanSort.layoutRects.set(card,{
        ...rect,left:rect.left+x,right:rect.right+x,top:rect.top+y,bottom:rect.bottom+y
      });
    });
  }
  function measureKanbanCards(){
    const first=new Map();
    $$('.kb-cards .kcard:not(.ff-drag-source)').forEach(el=>{
      first.set(el,snapshotRect(el));
      kanbanSort.animations.get(el)?.cancel();
    });
    return first;
  }
  function animateKanbanFlip(first){
    const reducedMotion=kanbanReducedMotion();
    first.forEach((from,el)=>{
      if(!el.isConnected)return;
      const to=snapshotRect(el);
      kanbanSort.layoutRects.set(el,to);
      if(reducedMotion)return;
      const dx=from.left-to.left,dy=from.top-to.top;
      if(Math.abs(dx)<.5&&Math.abs(dy)<.5)return;
      kanbanSort.animations.get(el)?.cancel();
      el.classList.add('ff-flip-animating');
      const animation=el.animate([
        {transform:`translate3d(${dx}px,${dy}px,0)`},
        {transform:'translate3d(0,0,0)'}
      ],{duration:230,easing:'cubic-bezier(.2,.78,.2,1)',fill:'both'});
      kanbanSort.animations.set(el,animation);
      animation.onfinish=animation.oncancel=()=>{
        el.classList.remove('ff-flip-animating');
        if(kanbanSort.animations.get(el)===animation)kanbanSort.animations.delete(el);
      };
    });
  }
  function setKanbanDropZone(zone){
    if(kanbanSort.dropZone===zone)return;
    kanbanSort.dropZone?.classList.remove('ff-drop-active');
    kanbanSort.dropZone=zone||null;
  }
  function currentLogicalNext(ph,source){
    let next=ph.nextElementSibling;
    while(next===source)next=next.nextElementSibling;
    return next;
  }
  function moveKanbanPlaceholder(zone,y){
    const drag=kanbanSort.active;
    if(!drag||!zone)return;
    const direction=y-(drag.lastSortY??y);
    drag.lastSortY=y;
    const cards=kanbanCards(zone);
    let before=null;
    for(const card of cards){
      const rect=kanbanSort.layoutRects.get(card)||card.getBoundingClientRect();
      const ratio=direction>=0?.58:.42;
      if(y<rect.top+rect.height*ratio){before=card;break}
    }
    if(drag.placeholder.parentElement===zone&&currentLogicalNext(drag.placeholder,drag.source)===before){
      setKanbanDropZone(zone);drag.zone=zone;return;
    }
    const first=measureKanbanCards();
    if(before)zone.insertBefore(drag.placeholder,before);
    else zone.appendChild(drag.placeholder);
    drag.zone=zone;
    setKanbanDropZone(zone);
    animateKanbanFlip(first);
  }
  function kanbanAutoScroll(point,zone){
    let moved=false;
    if(zone){
      const drag=kanbanSort.active;
      const rect=drag?.zoneBounds.get(zone)||snapshotRect(zone),edge=Math.min(64,Math.max(34,rect.height*.16));
      let velocity=0;
      if(point.y<rect.top+edge)velocity=-Math.pow((rect.top+edge-point.y)/edge,1.35)*18;
      else if(point.y>rect.bottom-edge)velocity=Math.pow((point.y-(rect.bottom-edge))/edge,1.35)*18;
      if(velocity&&((velocity<0&&zone.scrollTop>0)||(velocity>0&&zone.scrollTop<zone.scrollHeight-zone.clientHeight))){
        const before=zone.scrollTop;
        zone.scrollTop+=velocity;
        const delta=zone.scrollTop-before;
        if(delta){shiftKanbanLayout({y:-delta},zone);moved=true}
      }
    }
    const board=$('#board');
    if(board){
      const rect=kanbanSort.active?.boardBounds||snapshotRect(board),edge=56;
      let velocity=0;
      if(point.x<rect.left+edge)velocity=-Math.pow((rect.left+edge-point.x)/edge,1.3)*16;
      else if(point.x>rect.right-edge)velocity=Math.pow((point.x-(rect.right-edge))/edge,1.3)*16;
      if(velocity&&((velocity<0&&board.scrollLeft>0)||(velocity>0&&board.scrollLeft<board.scrollWidth-board.clientWidth))){
        const before=board.scrollLeft;
        board.scrollLeft+=velocity;
        const delta=board.scrollLeft-before;
        if(delta){shiftKanbanLayout({x:-delta});moved=true}
      }
    }
    return moved;
  }
  function runKanbanDragFrame(){
    kanbanSort.raf=0;
    const drag=kanbanSort.active,point=kanbanSort.point;
    if(!drag||!point)return;
    drag.mirror.style.transform=
      `translate3d(${point.x-drag.offsetX}px,${point.y-drag.offsetY}px,0) scale(1.006)`;
    const hit=document.elementFromPoint(point.x,point.y);
    const zone=hit?.closest?.('.kb-cards');
    if(zone)moveKanbanPlaceholder(zone,point.y);
    const scrolling=kanbanAutoScroll(point,zone||drag.zone);
    if(scrolling)scheduleKanbanDragFrame();
  }
  function scheduleKanbanDragFrame(){
    if(!kanbanSort.raf)kanbanSort.raf=requestAnimationFrame(runKanbanDragFrame);
  }
  function beginKanbanDrag(event){
    const pending=kanbanSort.pending;
    if(!pending||kanbanSort.active)return;
    const source=pending.source,rect=source.getBoundingClientRect();
    const placeholder=document.createElement('div');
    placeholder.className='drop-ph ff-live-drop';
    placeholder.style.height=`${rect.height}px`;
    source.parentElement.insertBefore(placeholder,source);
    source.classList.add('ff-drag-source');
    source.setAttribute('aria-grabbed','true');

    const mirror=source.cloneNode(true);
    mirror.classList.remove('ff-drag-source','dragging','row-in','ff-flip-animating');
    mirror.classList.add('ff-drag-mirror');
    mirror.removeAttribute('draggable');
    mirror.removeAttribute('aria-grabbed');
    mirror.style.width=`${rect.width}px`;
    mirror.style.height=`${rect.height}px`;
    mirror.style.animation='none';
    mirror.style.transform=
      `translate3d(${event.clientX-pending.offsetX}px,${event.clientY-pending.offsetY}px,0) scale(1.006)`;
    mirror.classList.add('ff-drag-mirror-ready');
    document.body.appendChild(mirror);

    const task=S.tasks.find(item=>item.id===pending.id);
    kanbanSort.active={
      id:pending.id,source,mirror,placeholder,
      originParent:source.parentElement,originColumn:task?.column||source.parentElement.dataset.col||'',
      originRect:rect,zone:source.parentElement.classList.contains('kb-cards')?source.parentElement:null,
      offsetX:pending.offsetX,offsetY:pending.offsetY,lastSortY:event.clientY,
      zoneBounds:new Map($$('.kb-cards').map(zone=>[zone,snapshotRect(zone)])),
      boardBounds:$('#board')?snapshotRect($('#board')):null
    };
    kanbanSort.suppressClickUntil=performance.now()+500;
    document.body.classList.add('ff-kanban-dragging');
    setKanbanDropZone(kanbanSort.active.zone);
    cacheKanbanLayout();
    kanbanSort.point={x:event.clientX,y:event.clientY};
    scheduleKanbanDragFrame();
  }
  function commitKanbanOrder(id,targetColumn,beforeId){
    const task=S.tasks.find(item=>item.id===id);
    if(!task)return false;
    const fromColumn=task.column;
    const oldOrder=S.tasks.filter(item=>item.proj===task.proj&&item.column===fromColumn).map(item=>item.id);
    const oldIndex=oldOrder.indexOf(id);
    const absoluteIndex=S.tasks.indexOf(task);
    S.tasks.splice(absoluteIndex,1);
    task.column=targetColumn;
    if(targetColumn==='done'){task.done=true;task.doneAt=TODAY}
    else if(task.done){task.done=false;task.doneAt=null}

    let insertAt=-1;
    if(beforeId!=null)insertAt=S.tasks.findIndex(item=>item.id===beforeId);
    if(insertAt<0){
      for(let i=S.tasks.length-1;i>=0;i--){
        const item=S.tasks[i];
        if(item.proj===task.proj&&item.column===targetColumn){insertAt=i+1;break}
      }
    }
    if(insertAt<0)insertAt=S.tasks.length;
    S.tasks.splice(insertAt,0,task);
    const newOrder=S.tasks.filter(item=>item.proj===task.proj&&item.column===targetColumn).map(item=>item.id);
    const newIndex=newOrder.indexOf(id);
    const changed=fromColumn!==targetColumn||oldIndex!==newIndex;
    if(changed){
      recordActivity(
        fromColumn===targetColumn?'调整卡片顺序':`从 ${COL_NAME[fromColumn]||fromColumn} 移动到 ${COL_NAME[targetColumn]||targetColumn}`,
        task.title,'kanban'
      );
      save();
      renderTodo();
      toast(fromColumn===targetColumn?'卡片顺序已更新':`已移至「${COL_NAME[targetColumn]||targetColumn}」`);
    }
    return changed;
  }
  function cleanupKanbanDrag(drag,{discardSource=false}={}){
    drag.mirror.remove();
    if(discardSource)drag.source.remove();
    else{
      drag.source.classList.remove('ff-drag-source');
      drag.source.removeAttribute('aria-grabbed');
      drag.source.draggable=false;
    }
    document.body.classList.remove('ff-kanban-dragging');
    setKanbanDropZone(null);
    kanbanSort.active=null;
    kanbanSort.pending=null;
    kanbanSort.point=null;
    kanbanSort.layoutRects.clear();
  }
  function finishKanbanDrag(cancelled=false){
    const drag=kanbanSort.active;
    if(!drag)return;
    if(kanbanSort.raf){cancelAnimationFrame(kanbanSort.raf);kanbanSort.raf=0}
    if(!cancelled&&kanbanSort.point){
      runKanbanDragFrame();
      if(kanbanSort.raf){cancelAnimationFrame(kanbanSort.raf);kanbanSort.raf=0}
    }
    let targetZone=drag.zone;
    if(cancelled||!targetZone){
      const first=measureKanbanCards();
      drag.originParent.insertBefore(drag.placeholder,drag.source);
      animateKanbanFlip(first);
      targetZone=null;
    }

    let beforeId=null,targetColumn=drag.originColumn;
    if(targetZone){
      targetColumn=targetZone.dataset.col;
      const ordered=[...targetZone.children].filter(el=>
        el===drag.placeholder||(el.classList?.contains('kcard')&&!el.classList.contains('ff-drag-source'))
      );
      const placeholderIndex=ordered.indexOf(drag.placeholder);
      const after=ordered.slice(placeholderIndex+1).find(el=>el.classList?.contains('kcard'));
      beforeId=after?+after.dataset.id:null;
    }
    const targetRect=drag.placeholder.getBoundingClientRect();
    const fromTransform=drag.mirror.style.transform;
    const toTransform=`translate3d(${targetRect.left}px,${targetRect.top}px,0) rotate(0deg) scale(1)`;
    const duration=kanbanReducedMotion()?1:165;
    const landing=drag.mirror.animate([
      {transform:fromTransform,opacity:1},
      {transform:toTransform,opacity:.96}
    ],{duration,easing:'cubic-bezier(.16,.84,.24,1)',fill:'forwards'});

    const settle=()=>{
      if(!kanbanSort.active||kanbanSort.active!==drag)return;
      const changed=!cancelled&&targetZone?commitKanbanOrder(drag.id,targetColumn,beforeId):false;
      if(changed){
        drag.placeholder.remove();
        cleanupKanbanDrag(drag,{discardSource:true});
        renderBoard();
      }else{
        drag.placeholder.replaceWith(drag.source);
        cleanupKanbanDrag(drag);
      }
    };
    landing.onfinish=settle;
    landing.oncancel=settle;
  }
  function onKanbanPointerMove(event){
    const pending=kanbanSort.pending,active=kanbanSort.active;
    if(!pending&&!active)return;
    const pointerId=active?pending?.pointerId:pending?.pointerId;
    if(pointerId!=null&&event.pointerId!==pointerId)return;
    if(!active&&pending){
      const distance=Math.hypot(event.clientX-pending.startX,event.clientY-pending.startY);
      if(distance<5)return;
      beginKanbanDrag(event);
    }
    if(kanbanSort.active){
      event.preventDefault();
      kanbanSort.point={x:event.clientX,y:event.clientY};
      scheduleKanbanDragFrame();
    }
  }
  function onKanbanPointerUp(event){
    const pending=kanbanSort.pending;
    if(pending&&event.pointerId!==pending.pointerId)return;
    if(kanbanSort.active){
      kanbanSort.point={x:event.clientX,y:event.clientY};
      finishKanbanDrag(false);
    }
    else kanbanSort.pending=null;
  }
  window.addEventListener('pointermove',onKanbanPointerMove,{passive:false});
  window.addEventListener('pointerup',onKanbanPointerUp,{passive:true});
  window.addEventListener('pointercancel',()=>finishKanbanDrag(true),{passive:true});
  window.addEventListener('blur',()=>finishKanbanDrag(true));
  window.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&kanbanSort.active){event.preventDefault();finishKanbanDrag(true)}
  });

  function bindSmoothKanbanBoardEvents(){
    $$('.kcard').forEach(el=>{
      el.draggable=false;
      el.setAttribute('aria-grabbed','false');
      el.addEventListener('click',event=>{
        if(performance.now()<kanbanSort.suppressClickUntil){
          event.preventDefault();event.stopImmediatePropagation();return;
        }
        openDetail(+el.dataset.id);
      });
      el.addEventListener('pointerdown',event=>{
        if(event.button!==0||kanbanInteractiveTarget(event.target))return;
        event.preventDefault();
        const rect=el.getBoundingClientRect();
        kanbanSort.pending={
          id:+el.dataset.id,source:el,pointerId:event.pointerId,
          startX:event.clientX,startY:event.clientY,
          offsetX:event.clientX-rect.left,offsetY:event.clientY-rect.top
        };
      },{passive:false});
    });
    $$('[data-add]').forEach(btn=>btn.addEventListener('click',event=>{
      event.stopPropagation();showAddCard(btn.dataset.add);
    }));
  }
  window.FastFlowKanbanSort={
    bind:bindSmoothKanbanBoardEvents,
    cancel:()=>finishKanbanDrag(true),
    active:()=>!!kanbanSort.active
  };
  renderBoard();

  window.FastFlowCaptureLayer={
    show:options=>showVoiceOrb(options||{}),hide:hideVoiceOrb,toggle:toggleVoiceOrb,
    type:openVoiceTyping,listen:startListening,stop:options=>stopListening(options||{}),
    update:()=>updateCaptureRail(true),state:()=>({...currentCaptureWorkload(),open:voiceHost.classList.contains('is-open'),listening:captureState.listening})
  };
  window.FastFlowPrototype={state:()=>S,open:setMode,openColumns:openColumnManager,openReport:()=>setMode('reports'),openNotifications:()=>setMode('notifications'),capture:window.FastFlowCaptureLayer};
})();

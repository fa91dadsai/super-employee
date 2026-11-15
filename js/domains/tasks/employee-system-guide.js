// foh-opening/js/domains/tasks/employee-system-guide.js
// Comprehensive Bilingual Employee Guide for Role Clusters, Points, Levels, Schedule Matrix, Swaps & Merit Tips
(function (FOH) {
  'use strict';

  const GUIDE_SECTIONS = [
    {
      key: 'clusters',
      icon: '🎯',
      titleAr: 'المجموعات المعزولة حسب الدور (Role Clusters)',
      titleEn: 'Role-Isolated Clusters',
      summaryAr: 'مسار الكباتن (Captains) معزول تماماً عن الويترية (Waiters) والبارتندرية (Bartenders) والاستقبال (Hostesses).',
      summaryEn: 'Captains, Waiters, Bartenders, Hostesses, and Management progress in isolated tracks.',
      bulletsAr: [
        '• مستواك ونقاطك وأولوية اختيار الـ OFF تتنافس فقط مع زملاء نفس دورك الوظيفي.',
        '• الأكاديمية تعرض لك أصناف ومهارات دورك (أو المشروبات للبار) وترقّي مستواك داخل مجموعتك فقط.',
        '• فتح نافذة الأولوية لـ Level 5 عند الكباتن لا يؤثر على أولوية الويترية أو البارتندرية.',
      ],
      bulletsEn: [
        '• Levels, Academy tracks, and OFF quotas never mix across different job roles.',
        '• Only colleagues in your exact cluster share the daily OFF and shift slot pool.',
      ],
    },
    {
      key: 'points',
      icon: '⭐',
      titleAr: 'مصادر النقاط والخصومات (Points Ledger)',
      titleEn: 'Points & Penalties Ledger',
      summaryAr: 'تُحسب النقاط تلقائياً من التزامك الفعلي وتُراجع من الإدارة والمشرفين.',
      summaryEn: 'Points accrue from verified operational checklists, inventory counts, and Academy quizzes.',
      bulletsAr: [
        '• اعتماد الـ Checklist بدون نواقص: +15 نقطة | إغلاق بنواقص غير مبررة: -10 نقاط.',
        '• اعتماد الجرد الدقيق (Inventory): +20 نقطة | عجز/تلف غير مبرر: -15 نقطة.',
        '• اجتياز اختبار الأكاديمية (Quiz): +15 نقطة لكل سؤال +20 مكافأة إتقان الصنف 100%.',
        '• سلسلة الالتزام الأسبوعي: +25 | تأخر غير مبرر: -20 | غياب بدون تبليغ (No-Show): -50 + سؤال المدير عن نسبة خصم التبس (25% إلى 100%).',
      ],
      bulletsEn: [
        '• Clean Checklist sign-off: +15 | Incomplete override: -10.',
        '• Approved Inventory count: +20 | Unexcused shortage/write-off: -15.',
        '• Academy quiz mastery: +15/question +20 item bonus.',
        '• Weekly streak: +25 | Unexcused Late: -20 | No-Show: -50 + manager tip deduction.',
      ],
    },
    {
      key: 'levels',
      icon: '🏅',
      titleAr: 'المستويات الخمسة وامتيازات الجدول (Levels 1–5)',
      titleEn: 'Levels 1–5 & Schedule Privileges',
      summaryAr: 'كلما ارتفع مستواك زادت صلاحيتك في اختيار الشفتات وطلبات التبديل.',
      summaryEn: 'Higher levels unlock extra shift picks, monthly swaps, priority booking, and Merit Tip shares.',
      bulletsAr: [
        '• Level 1 (0+ نقطة): يوم OFF واحد بالأسبوع · 0 شفت · 0 تبديل.',
        '• Level 2 (100+ نقطة): 1 OFF + شفت واحد · تبديل/شهر · أولوية 6س · تأهل لنقطة المجتهدين بالتبس.',
        '• Level 3 (250+ نقطة): 1 OFF + شفتين · تبديلين/شهر · أولوية 12س · تأهل لنقطة المجتهدين.',
        '• Level 4 (500+ نقطة): 1 OFF + 3 شفتات · 3 تبديلات/شهر · أولوية 24س · تأهل لنقطة المجتهدين.',
        '• Level 5 (800+ نقطة): 1 OFF + 4 شفتات · 4 تبديلات/شهر · أولوية 48س · أعلى فرصة لنجم الأسبوع.',
      ],
      bulletsEn: [
        '• Lv 1 (0+): 1 OFF, 0 shifts | Lv 2 (100+): 1 OFF + 1 shift + Merit Tips eligible.',
        '• Lv 3 (250+): +2 shifts | Lv 4 (500+): +3 shifts | Lv 5 (800+): +4 shifts & 48h priority.',
      ],
    },
    {
      key: 'schedule_swaps',
      icon: '📅',
      titleAr: 'مصفوفة الجدول، سقف الشفتات، والتبديل الآمن',
      titleEn: 'Matrix Caps & Anti-Extortion Swaps',
      summaryAr: 'حماية عدالة التوزيع بين الفريق ومنع احتكار الأوقات أو ابتزاز الزملاء.',
      summaryEn: 'Matrix enforces peak-day limits, per-shift weekly caps, and safe 3-way/open-day swaps.',
      bulletsAr: [
        '• أيام الذروة التي يكون فيها الـ OFF صفر (مثل الخميس والجمعة) تختفي تلقائياً من الاختيار.',
        '• سقف شفتات الأسبوع: يمنع اختيار أكثر من العدد المحدد لنفس نوع الشفت (مثل حد أقصى يومين لشفت الساعة 5:00 أو يوم واحد صباحي).',
        '• 3 مسارات للتبديل: (1) الانتقال ليوم مفتوح، (2) تبديل 1-لـ-1 بنفس الدور، (3) تبديل ثلاثي (3-Way) ليوم مفتوح ثالث — ولا يُحذف يومك الحالي إلا بعد موافقة المدير.',
        '• يُمنع منعاً باتاً التنازل أو مبادلة النقاط بين الموظفين.',
      ],
      bulletsEn: [
        '• Zero-OFF peak days (e.g. Thu/Fri) are automatically hidden.',
        '• Weekly shift-type caps (e.g. max 2 days on 5 PM shift) prevent schedule monopolization.',
        '• Peer swaps require peer + manager approval and block peer-to-peer point transfers.',
      ],
    },
    {
      key: 'merit_tips',
      icon: '🏆',
      titleAr: 'نقطة المجتهدين بالتبس ونجم الأسبوع',
      titleEn: 'Merit Tip Pool & Star of the Week',
      summaryAr: 'مكافأة مالية عادلة من صندوق التبس بناءً على نقاط الأسبوع ونظافة الحضور.',
      summaryEn: 'Proportional tip pool reward for Level 2+ staff plus Star of the Week recognition.',
      bulletsAr: [
        '• نقطة المجتهدين تتوزع تلقائياً على جميع الموظفين من Level 2 فأعلى بنسبة نقاطهم الأسبوعية.',
        '• الحساب يتم بالفلس الدقيق (أكبر البواقي) لضمان عدم ضياع أي فلس.',
        '• نجم الأسبوع (⭐ Star of the Week): أعلى مجموع نقاط أسبوعي بشرط صفر غياب بدون تبليغ (No-Show).',
      ],
      bulletsEn: [
        '• Merit pool splits proportionally among Level 2+ staff using exact integer fils math.',
        '• Any NO_SHOW during the week disqualifies Star of the Week eligibility.',
      ],
    },
  ];

  const el = (tag, cls, text) => (FOH.view && FOH.view.el
    ? FOH.view.el(tag, cls, text)
    : Object.assign(document.createElement(tag), { className: cls || '', textContent: text || '' }));
  const isAr = () => (FOH.i18n ? FOH.i18n.lang === 'ar' : true);

  function buildSectionCard(sec, ar) {
    const card = el('div', 'dayoff-item');
    card.style.marginTop = '8px';
    card.style.padding = '10px 12px';
    card.append(
      el('b', '', `${sec.icon} ${ar ? sec.titleAr : sec.titleEn}`),
      el('p', 'setting-note', ar ? sec.summaryAr : sec.summaryEn),
    );
    const ul = el('div', '');
    ul.style.marginTop = '6px';
    (ar ? sec.bulletsAr : sec.bulletsEn).forEach((line) => {
      const p = el('p', '', line);
      p.style.margin = '4px 0';
      p.style.fontSize = '0.82rem';
      ul.append(p);
    });
    card.append(ul);
    return card;
  }

  function openEmployeeGuideModal(initialKey) {
    const ar = isAr();
    let activeKey = initialKey || 'clusters';
    let dlg = document.getElementById ? document.getElementById('empSystemGuideDlg') : null;
    if (!dlg) {
      dlg = el('dialog', 'sheet');
      dlg.id = 'empSystemGuideDlg';
      if (document.body && document.body.append) document.body.append(dlg);
    }

    function draw() {
      if (dlg.replaceChildren) dlg.replaceChildren();
      else if (Array.isArray(dlg.children)) dlg.children.length = 0;

      const wrap = el('div', '');
      wrap.style.padding = '16px 18px 22px';
      wrap.append(el('h3', '', ar ? '📖 الدليل الكامل للنقاط والجدول والتبس' : '📖 Complete System & Matrix Guide'));

      const tabs = el('div', 'dow-quick-pills');
      tabs.style.marginTop = '8px';
      GUIDE_SECTIONS.forEach((sec) => {
        const b = el('button', activeKey === sec.key ? 'btn primary' : 'btn', `${sec.icon} ${ar ? sec.titleAr.split('(')[0].trim() : sec.titleEn}`);
        b.type = 'button';
        b.addEventListener('click', (e) => {
          e.stopPropagation();
          activeKey = sec.key;
          draw();
        });
        tabs.append(b);
      });
      wrap.append(tabs);

      const current = GUIDE_SECTIONS.find((s) => s.key === activeKey) || GUIDE_SECTIONS[0];
      wrap.append(buildSectionCard(current, ar));

      const closeBtn = el('button', 'btn', ar ? 'إغلاق الدليل' : 'Close Guide');
      closeBtn.type = 'button';
      closeBtn.style.width = '100%';
      closeBtn.style.marginTop = '12px';
      closeBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (dlg.close) dlg.close();
      });
      wrap.append(closeBtn);
      dlg.append(wrap);
    }

    draw();
    if (dlg.showModal) dlg.showModal();
    return dlg;
  }

  function renderEmployeeGuideCollapsible(opts = {}) {
    const ar = opts.ar !== undefined ? opts.ar : isAr();
    const details = el('details', 'card');
    details.style.marginTop = '12px';
    details.style.padding = '10px 14px';

    const roleHint = opts.positionCode ? ` · ${opts.positionCode} Lv ${opts.currentLevel || 1}` : '';
    const sum = el('summary', '', ar
      ? `📖 الدليل الإرشادي للموظف: النقاط · المستويات · الجدول · التبديل · التبس${roleHint}`
      : `📖 Employee System Guide: Points · Levels · Matrix · Swaps · Tips${roleHint}`);
    sum.style.fontWeight = '700';
    sum.style.cursor = 'pointer';
    details.append(sum);

    const body = el('div', '');
    body.style.marginTop = '8px';
    GUIDE_SECTIONS.forEach((sec) => body.append(buildSectionCard(sec, ar)));

    const fullBtn = el('button', 'btn primary', ar ? '🔍 عرض الدليل بنسخة تفاعلية مبوّبة' : '🔍 Open Interactive Tabbed Guide');
    fullBtn.type = 'button';
    fullBtn.style.marginTop = '10px';
    fullBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      openEmployeeGuideModal('clusters');
    });
    body.append(fullBtn);
    details.append(body);
    return details;
  }

  FOH.employeeSystemGuide = {
    GUIDE_SECTIONS,
    renderEmployeeGuideCollapsible,
    openEmployeeGuideModal,
  };
})(window.FOH = window.FOH || {});

// foh-opening/js/core/i18n-format.js
// Bilingual (AR/EN) formatters and enum glossary wrapping FOH.i18n (keeps i18n.js unchanged).
(function (FOH) {
  'use strict';

  const isAr = () => Boolean(FOH.i18n && FOH.i18n.lang === 'ar');
  const pick = (en, ar) => (isAr() ? ar : en);

  // Integer fils → "12.345" (1 JOD = 1000 fils); non-integers are rejected, never rounded silently.
  function filsToJOD(fils) {
    const n = Number(fils);
    if (!Number.isInteger(n)) return '0.000';
    const sign = n < 0 ? '-' : '';
    const abs = Math.abs(n);
    return sign + Math.floor(abs / 1000) + '.' + String(abs % 1000).padStart(3, '0');
  }

  const formatJOD = (fils) => filsToJOD(fils) + ' ' + pick('JOD', 'د.أ');

  // "YYYY-MM-DD" → localized date that never shifts across time zones.
  function formatDate(iso, opts = {}) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(iso || ''))) return '';
    try {
      return new Intl.DateTimeFormat(pick('en-GB', 'ar-JO'), {
        timeZone: 'UTC', weekday: opts.weekday ? 'short' : undefined, day: 'numeric', month: 'short',
      }).format(new Date(iso + 'T00:00:00Z'));
    } catch (err) {
      /* Intl locale data unavailable: show the raw ISO date */
      return iso;
    }
  }

  function formatTimeHM(hm) {
    if (!/^\d{2}:\d{2}/.test(String(hm || ''))) return '';
    return String(hm).slice(0, 5);
  }

  const GLOSSARY = {
    tipStatus: { OPEN: ['Open', 'مفتوح'], CLOSED: ['Closed', 'مغلق'], PUBLISHED: ['Published', 'منشور'], PAID: ['Paid', 'مصروف'] },
    attendance: { worked: ['Worked', 'حاضر'], absent: ['Absent', 'غائب'], off: ['Off', 'إجازة'], late: ['Late', 'متأخر'] },
    preset_kind: { work: ['Shift', 'دوام'], off: ['Off', 'إجازة'], leave: ['Leave', 'مغادرة'], comp_off: ['Comp off', 'تعويض'] },
    breakage: { broken: ['Broken', 'مكسور'], repair: ['Repair', 'صيانة'], writeoff: ['Write-off', 'شطب'], pending: ['Pending', 'قيد المراجعة'] },
    dispatchStatus: {
      opened_whatsapp: ['Opened in WhatsApp', 'فُتحت في واتساب'],
      confirmed_sent: ['Confirmed Sent', 'تم الإرسال'],
      cancelled: ['Cancelled', 'ملغاة'],
      queued_offline: ['Queued Offline', 'بانتظار المزامنة'],
      sent: ['Sent', 'أُرسلت'],
      confirmed: ['Confirmed', 'مؤكدة'],
      copied: ['Copied', 'منسوخة'],
    },
    distributionMethod: { WEEKLY_POOL: ['Weekly Pool', 'توزيع أسبوعي'], DAILY_ELIGIBILITY: ['Daily Eligibility', 'أهلية يومية'] },
    publishIssue: {
      ROLE_REQUIRED: ['Position assignment required for work shift', 'يلزم تحديد الدور الوظيفي لشفت العمل'],
      EMPLOYEE_INACTIVE: ['Employee is inactive or archived', 'الموظف غير نشط أو مؤرشف'],
      OVERLAP: ['Overlapping shift times', 'تعارض وتداخل في أوقات الشفتات'],
      UNAVAILABLE: ['Employee marked unavailable on this date', 'الموظف غير متاح في هذا التاريخ'],
      UNQUALIFIED: ['Missing required station qualification', 'يفتقر لتأهيل المحطة المطلوب'],
      REST_TOO_SHORT: ['Rest gap between shifts is too short', 'فترة الراحة بين الشفتين أقل من المسموح'],
      PERIOD_TOO_LONG: ['Shift duration exceeds configured maximum', 'مدة الشفت تتجاوز الحد المسموح'],
      TOO_MANY_PERIODS: ['Too many work periods scheduled', 'عدد فترات العمل يتجاوز الحد'],
      OVERRIDE_ORPHANED: ['Existing attendance override lost its baseline', 'تعديل الحضور فقد الشفت المرجعي له'],
      OVERRIDE_TIMES_CHANGED: ['Shift times changed over an active override', 'تغيرت أوقات الشفت فوق تعديل حضور نشط'],
      OVERRIDE_INVALID: ['Invalid live attendance override state', 'حالة تعديل الحضور غير صالحة'],
    },
    closeBlocker: {
      UNRESOLVED_SYNC_CONFLICTS: ['Resolve attendance sync conflicts first', 'عالج تعارضات مزامنة الحضور أولاً'],
      ZERO_POINT_POSITIVE_DAYS: ['Employees with worked days have zero point rate', 'يوجد موظفون مداومون بمعدل نقاط يساوي صفراً'],
      UNALLOCATED_WEEKLY_TIP: ['Weekly tip has unallocated distribution days', 'يوجد تيب أسبوعي على أيام بلا موظفين مستحقين'],
      ZERO_POINTS_WITH_POOL: ['Total eligible points are zero while pool > 0', 'مجموع النقاط المستحقة صفر مع وجود رصيد للتوزيع'],
      NO_EMPLOYEES: ['No employees assigned to this tip week', 'لا يوجد موظفون مضافون في أسبوع التبس'],
    },
  };

  // Unknown codes come back as the raw code string (callers still escape before innerHTML).
  function glossary(kind, code) {
    const row = GLOSSARY[kind] && GLOSSARY[kind][code];
    return row ? pick(row[0], row[1]) : String(code == null ? '' : code);
  }

  FOH.fmt = { isAr, pick, filsToJOD, formatJOD, formatDate, formatTimeHM, glossary, GLOSSARY };
})(window.FOH = window.FOH || {});

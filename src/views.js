  notes() { return page('یادداشت‌ها', '<textarea id="notesInput" class="notes-area glass" placeholder="هر چیزی که باید یادتان بماند…">' + esc(state.notes) + '</textarea>'); },
  sms() {
    const c = cur().params, items = c.items;
    let body = '';
    if (smsSupported) {
      body = '<div class="card glass"><p class="muted" style="line-height:1.9">پیامک‌های بانکی صندوق گوشی خوانده و تراکنش‌های تشخیص‌داده‌شده نمایش داده می‌شود. هر مورد را با دکمه‌ی «افزودن» ثبت کنید. پیامک‌ها از گوشی خارج نمی‌شوند.</p><button class="btn" data-act="smsScan">' + ic('sms', 18) + ' خواندن پیامک‌ها</button></div>';
      if (items) body += items.length ? '<div class="between pad"><b>' + d2(items.length) + ' تراکنش جدید</b><button class="chip on" data-act="smsAll">افزودن همه</button></div><div class="card glass list">' + items.map((m, i) => '<div class="smsrow"><span class="tico ' + m.p.type + '">' + ic(m.p.type === 'income' ? 'up' : 'down', 18) + '</span><span class="tmid"><b>' + esc(m.p.title) + '</b><small>' + jshort(m.date) + ' ' + timeStr(m.date) + (m.p.balance ? ' · مانده ' + money(m.p.balance) : '') + '</small></span><span class="amt ' + m.p.type + '">' + money(m.p.amount) + '</span><button class="chip on" data-act="smsAdd" data-i="' + i + '">افزودن</button></div>').join('') + '</div>' : empty('check', 'پیامک جدیدی برای ثبت نیست');
    } else {
      body = '<div class="card glass"><p class="muted" style="line-height:1.9">خواندن خودکار پیامک در این نسخه فعال نیست (iOS اجازه نمی‌دهد و در اندروید برای عبور از هشدار Play Protect غیرفعال شده). متن پیامک بانکی را اینجا بچسبانید یا کپی‌کنید تا تراکنش ثبت شود.</p></div>';
    }
    body += '<div class="card glass"><b>ثبت از متن پیامک</b><textarea id="smsPaste" rows="4" placeholder="متن پیامک بانکی…"></textarea><div class="row2"><button class="btn" data-act="smsParse">ثبت از متن</button><button class="btn ghost" data-act="smsClip">' + ic('paste', 18) + ' چسباندن</button></div></div>';
    return page('پیامک بانکی', body);
  },
  profile() {
    return page('پروفایل', '<form class="form card glass" data-form="profile"><div class="avwrap"><span class="avatar xl">' + esc((state.profile.name || 'ک').trim().charAt(0)) + '</span></div>' + field('نام', '<input name="name" value="' + esc(state.profile.name) + '" maxlength="40">') + field('شماره موبایل (اختیاری)', '<input name="phone" inputmode="tel" value="' + esc(state.profile.phone) + '" dir="ltr" maxlength="15">') + '<button class="btn">ذخیره</button></form><div class="card glass list"><div class="kv"><span>عضویت از</span><b>' + jshort(state.profile.createdAt) + '</b></div><div class="kv"><span>تراکنش ثبت‌شده</span><b>' + num(state.transactions.length) + '</b></div></div>');
  },
  settings() {
    const s = state.settings, hasPin = !!state.security.pinHash;
    const sw = (arr, key, cur) => '<div class="seg">' + arr.map(a => '<button class="' + (cur === a[0] ? 'on' : '') + '" data-act="setPref" data-k="' + key + '" data-v="' + a[0] + '">' + a[1] + '</button>').join('') + '</div>';
    return page('تنظیمات',
      '<h5 class="sh">ظاهر</h5><div class="card glass"><div class="fld"><span>حالت نمایش</span>' + sw([['system', 'خودکار'], ['light', 'روشن'], ['dark', 'تیره']], 'mode', s.mode) + '</div><div class="fld"><span>رنگ برنامه</span><div class="swatches">' + THEMES.map(t => '<button class="swatch ' + (s.theme === t[1] ? 'on' : '') + '" style="background:' + t[1] + '" data-act="setPref" data-k="theme" data-v="' + t[1] + '" aria-label="' + t[0] + '"></button>').join('') + '</div></div><div class="fld"><span>واحد پول</span>' + sw([['rial', 'ریال'], ['toman', 'تومان']], 'unit', s.unit) + '</div><div class="fld"><span>ارقام</span>' + sw([['fa', '۱۲۳'], ['en', '123']], 'digits', s.digits) + '</div></div>' +
      '<h5 class="sh">امنیت و حریم خصوصی</h5><div class="card glass list">' + toggle('hideBalance', 'پنهان‌کردن مبالغ', 'مبالغ با ستاره نمایش داده می‌شود') + rowBtn('lock', hasPin ? 'تغییر رمز ورود' : 'تنظیم رمز ورود', 'pinSet', hasPin ? 'برنامه با رمز قفل است' : 'قفل برنامه غیرفعال است') + (hasPin ? '<div class="rowbtn static"><span class="lbl">قفل خودکار</span><div class="seg sm">' + [[0, 'فوری'], [60, '۱ دقیقه'], [300, '۵ دقیقه']].map(a => '<button class="' + (state.security.lockAfter === a[0] ? 'on' : '') + '" data-act="lockAfter" data-v="' + a[0] + '">' + a[1] + '</button>').join('') + '</div></div>' + rowBtn('x', 'حذف رمز ورود', 'pinOff') : '') + '</div>' +
      '<h5 class="sh">اعلان‌ها و بروزرسانی</h5><div class="card glass list">' + toggle('autoUpdate', 'بررسی خودکار بروزرسانی', 'هنگام باز شدن برنامه') + toggle('notify', 'اعلان بروزرسانی', 'وقتی نسخه جدید آماده شد') + (smsSupported ? toggle('smsAuto', 'بررسی پیامک بانکی', 'نمایش تعداد پیامک‌های جدید در خانه') : '') + '</div>' +
      '<h5 class="sh">داده‌ها</h5><div class="card glass list">' + rowBtn('download', 'پشتیبان‌گیری (JSON)', 'backup') + rowBtn('upload', 'بازیابی از پشتیبان', 'restore') + rowBtn('list', 'خروجی CSV تراکنش‌ها', 'exportCsv') + rowBtn('trash', 'پاک‌کردن همه‌ی داده‌ها', 'resetAll') + '</div><input type="file" id="restoreFile" accept=".json,application/json" hidden>');
  },
  about() {
    const i = state.update.info;
    return page('درباره کیف‌نت', '<div class="aboutlogo"><img class="logo l" src="logo-light.png" alt="کیف‌نت"><img class="logo d" src="logo-dark.png" alt=""><button class="ver" data-act="verTap">نسخه ' + d2(APP_VERSION) + '</button><small class="muted">' + (platform === 'ios' ? 'iOS' : platform === 'android' ? 'Android' : 'Web') + '</small></div>' + (i ? updateCard(true) : '<div class="card glass c"><span class="ico big ok">' + ic('check', 22) + '</span><p>' + (state.update.lastCheck ? 'برنامه به‌روز است' : 'هنوز بررسی نشده') + '</p></div>') + '<button class="btn ' + (i ? 'ghost' : '') + '" data-act="checkUpd">' + ic('refresh', 18) + ' بررسی بروزرسانی</button>' + (REPO_CONFIGURED ? '' : '<p class="muted c small">آدرس ریپوی گیت‌هاب در config.js تنظیم نشده است.</p>'));
  },
  admin() { return page('مدیریت', adminView(cur().params.tab)); }
};
export const TITLES = {};

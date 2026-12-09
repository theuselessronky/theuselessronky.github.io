/**
 * «Дополнительно» — контейнер для разделов настроек Lampa
 * 
 * Управление: 
 * - Удержание ОК / ЛКМ на разделе в главном меню -> открывает окно сортировки.
 * - Удержание ОК / ЛКМ на пункте внутри «Дополнительно» -> возвращает раздел в главное меню.
 */

(function () {
    'use strict';

    if (window.plugin_settings_additional) return;
    window.plugin_settings_additional = true;

    var COMPONENT = 'settings_additional';
    var TITLE = 'Дополнительно';

    // Разделы, которые при самом первом запуске остаются в главном меню (но их можно убрать в «Дополнительно»)
    var DEFAULT_MAIN = [
        'account', 'interface', 'content_rows', 'player', 'parser',
        'server', 'tmdb', 'plugins', 'parental_control', 'data',
        'remote_configuration', 'more', 'add_plugin'
    ];

    var KEY_OUT      = 'settings_additional_hidden_v3';
    var KEY_TITLES   = 'settings_additional_titles_v3';
    var KEY_ICONS    = 'settings_additional_icons_v3';
    var KEY_ORD_MAIN = 'settings_additional_order_main_v3';
    var KEY_ORD_ADD  = 'settings_additional_order_add_v3';
    var KEY_KNOWN    = 'settings_additional_known_v3';
    var KEY_INIT     = 'settings_additional_inited_v3';

    var currentOpen = null;
    var bgObserver = null;
    var modal = { kind: null, body: null, focus: null, row: 0, col: 0, open: false };

    var state = {
        out: load(KEY_OUT, []),
        titles: load(KEY_TITLES, {}),
        icons: load(KEY_ICONS, {}),
        orderMain: load(KEY_ORD_MAIN, []),
        orderAdd: load(KEY_ORD_ADD, []),
        known: load(KEY_KNOWN, [])
    };

    /* ---------- хранилище ---------- */

    function load(key, empty) {
        var value = null;
        try { value = Lampa.Storage.get(key, empty); } catch (e) { }
        if (value !== null && typeof value === typeof empty) return value;
        if (typeof value === 'string') {
            try { value = JSON.parse(value); } catch (e) { }
            if (value !== null && typeof value === typeof empty) return value;
        }
        return empty;
    }

    function save() {
        Lampa.Storage.set(KEY_OUT, state.out);
        Lampa.Storage.set(KEY_TITLES, state.titles);
        Lampa.Storage.set(KEY_ICONS, state.icons);
        Lampa.Storage.set(KEY_ORD_MAIN, state.orderMain);
        Lampa.Storage.set(KEY_ORD_ADD, state.orderAdd);
        Lampa.Storage.set(KEY_KNOWN, state.known);
    }

    /* ---------- правила ---------- */

    function isProtected(comp) {
        return comp === COMPONENT;
    }

    function registered(comp) {
        try { return !!Lampa.SettingsApi.getComponent(comp); } catch (e) { return false; }
    }

    // Только отрисованые в главном меню (исключает скрытые/битые разделы)
    function isMainMenuBody($body) {
        var markers = ['account', 'interface', 'player', 'more', 'content_rows', 'server', COMPONENT];
        for (var i = 0; i < markers.length; i++) {
            if ($body.find('.settings-folder[data-component="' + markers[i] + '"]').length) return true;
        }
        return false;
    }

    function mainMenuBody() {
        var found = null;
        try {
            $(Lampa.Settings.render()).find('.settings__content .scroll__body').each(function () {
                var $b = $(this);
                if (isMainMenuBody($b)) { found = $b; return false; }
            });
        } catch (e) { }
        return found;
    }

    // Берем только видимые разделы + те, которые скрыли МЫ САМИ (есть в state.known, но не в state.out)
    function liveMainComponents() {
        var list = [];
        var $body = mainMenuBody();
        if (!$body || !$body.length) return list;

        $body.find('.settings-folder[data-component]').each(function () {
            var $el = $(this);
            var c = $el.attr('data-component');
            if (!c) return;

            var isHiddenInDom = $el.hasClass('hide') || $el.css('display') === 'none';
            var hiddenByUs = $el.attr('data-sa-hide') === 'true';

            if (isHiddenInDom && !hiddenByUs) return;

            if (list.indexOf(c) === -1) list.push(c);
        });
        return list;
    }

    function containerItems() {
        var source = liveMainComponents();
        if (!source.length) source = state.known.slice();

        var items = [];
        source.forEach(function (comp) {
            if (isProtected(comp) || state.out.indexOf(comp) !== -1) return;
            if (items.indexOf(comp) === -1) items.push(comp);
        });

        items.sort(function (a, b) {
            var ia = state.orderAdd.indexOf(a); if (ia === -1) ia = 999;
            var ib = state.orderAdd.indexOf(b); if (ib === -1) ib = 999;
            return ia - ib;
        });

        if (state.orderAdd.join('|') !== items.join('|')) {
            state.orderAdd = items;
            save();
        }

        return items;
    }

    /* ---------- контейнер в главном меню ---------- */

    function registerContainer() {
        if (!Lampa.SettingsApi || registered(COMPONENT)) return;
        try {
            Lampa.SettingsApi.addComponent({
                component: COMPONENT,
                name: TITLE,
                icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>'
            });
        } catch (e) { }
    }

    function ensureContainerFolder(body) {
        var $all = body.find('.settings-folder[data-component="' + COMPONENT + '"]');
        if ($all.length > 1) $all.slice(1).remove();

        var $el = $all.first();
        var created = false;

        if (!$el.length) {
            if (!registered(COMPONENT)) return false;
            var iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>';
            $el = $('<div class="settings-folder selector" data-component="' + COMPONENT + '"><div class="settings-folder__icon">' + iconSvg + '</div><div class="settings-folder__name">' + TITLE + '</div></div>');
            body.append($el);
            created = true;
        }

        if (!$el.data('sa-click')) {
            $el.data('sa-click', true);
            var rawEl = $el[0];
            var lastOpenTime = 0;

            var openContainer = function () {
                if ($el.data('sa-long-fired')) {
                    $el.data('sa-long-fired', false);
                    return;
                }
                var now = Date.now();
                if (now - lastOpenTime < 350) return;
                lastOpenTime = now;
                try { Lampa.Settings.create(COMPONENT); } catch (e) { }
            };

            rawEl.addEventListener('mouseup', function (e) {
                if (e.button === 0) openContainer();
            }, true);

            $el.on('hover:enter', openContainer);
        }

        bindLong($el, 'main');
        return created;
    }

    /* ---------- долгое нажатие ---------- */

    function bindLong($el, kind) {
        if (!$el || !$el.length || $el.data('sa-long')) return;
        $el.data('sa-long', true);

        var rawEl = $el[0];
        var timer = null;

        // Пульт (ОК) и клавиатура (Enter)
        $el.on('hover:long', function () {
            $el.data('sa-long-fired', true);
            doLong(kind, $el);
        });

        // Мышь (удержание ЛКМ на фазе захвата)
        rawEl.addEventListener('mousedown', function (e) {
            if (e.button !== 0 || timer) return;
            $el.data('sa-long-fired', false);
            timer = setTimeout(function () {
                timer = null;
                $el.data('sa-long-fired', true);
                doLong(kind, $el);
            }, 600);
        }, true);

        var cancelTimer = function () {
            if (timer) {
                clearTimeout(timer);
                timer = null;
            }
        };

        rawEl.addEventListener('mouseup', cancelTimer, true);
        rawEl.addEventListener('mouseleave', cancelTimer, true);
    }

    function doLong(kind, $el) {
        if (modal.kind) return;
        if (kind === 'main') {
            openSortModal();
        } else {
            var comp = $el ? ($el.attr('data-comp') || $el.closest('[data-comp]').attr('data-comp')) : null;
            if (!comp) {
                comp = $('.settings-param.focus[data-comp]').attr('data-comp');
            }
            if (comp) returnToMain(comp);
        }
    }

    /* ---------- окно сортировки ---------- */

    var SVG = {
        up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"/></svg>',
        down: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>',
        on: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/><polyline points="8 12.5 11 15.5 16 9.5"/></svg>',
        off: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="3"/></svg>'
    };

    var styleInjected = false;

    function injectStyle() {
        if (styleInjected) return;
        styleInjected = true;

        $('head').append(
            '<style>' +
            '.settings-additional-sort{padding:1.2em 1.6em;max-height:70vh;overflow-y:auto;scrollbar-width:thin}' +
            '.settings-additional-sort::-webkit-scrollbar{width:0.5em}' +
            '.settings-additional-sort::-webkit-scrollbar-thumb{background:rgba(255,255,255,0.2);border-radius:0.3em}' +
            '.settings-additional-sort__row{display:flex;align-items:center;background-color:rgba(0,0,0,0.3);border-radius:0.5em;margin-bottom:0.7em;padding:0.9em 1.1em}' +
            '.settings-additional-sort__name{flex:1;display:flex;align-items:center;font-size:1.15em;overflow:hidden}' +
            '.settings-additional-sort__icon{width:1.6em;height:1.6em;margin-right:0.8em;flex:none;display:flex;align-items:center;justify-content:center}' +
            '.settings-additional-sort__icon svg,.settings-additional-sort__icon img{width:100%;height:100%;object-fit:contain;background:transparent !important}' +
            '.settings-additional-sort__icon i{width:100%;height:100%;display:block;background-color:#ffffff;-webkit-mask-size:contain;mask-size:contain;-webkit-mask-position:center;mask-position:center;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}' +
            '.settings-additional-sort__name span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '.settings-additional-sort__up,.settings-additional-sort__down,.settings-additional-sort__check{width:2.6em;height:2.6em;flex:none;display:flex;align-items:center;justify-content:center;border-radius:0.4em;margin-left:0.8em}' +
            '.settings-additional-sort__up svg,.settings-additional-sort__down svg,.settings-additional-sort__check svg{width:1.7em;height:1.7em}' +
            '.settings-additional-sort .dim{opacity:0.25}' +
            '.settings-additional-sort__check.locked{opacity:0.35;pointer-events:none}' +
            '.settings-additional-sort__hint{opacity:0.5;font-size:0.95em;margin-top:1em}' +
            '.settings-additional-sort__empty{opacity:0.6;padding:2em 0;text-align:center}' +
            '.settings-additional-param{display:flex !important;align-items:center}' +
            '.settings-additional-param__body{flex:1;min-width:0}' +
            '</style>'
        );
    }

    function getIcon(comp) {
        var wrap = $('<div class="settings-additional-sort__icon"></div>');
        try {
            var $root = mainMenuBody();
            if (!$root || !$root.length) $root = $(Lampa.Settings.render());

            var $f = $root.find('.settings-folder[data-component="' + comp + '"]').first();
            if ($f.length) {
                var ic = $f.find('.settings-folder__icon').first();
                if (!ic.length) ic = $f.children().not('span, .settings-folder__name').first();
                if (ic.length) {
                    var clone = ic.clone();
                    clone.removeClass('settings-folder__icon');
                    wrap.append(clone);
                    return wrap;
                }
            }
        } catch (e) { }

        if (state.icons[comp]) {
            wrap.html(state.icons[comp]);
            return wrap;
        }

        wrap.append('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/></svg>');
        return wrap;
    }

    function mainList() {
        // контейнер не участвует в пользовательском порядке — он всегда один и в самом конце
        var live = liveMainComponents().filter(function (c) { return c !== COMPONENT; });
        var items = [];

        // Сохраненный порядок (только если есть в DOM)
        state.orderMain.forEach(function (c) {
            if (c !== COMPONENT && live.indexOf(c) !== -1 && items.indexOf(c) === -1) items.push(c);
        });

        // Всё остальное из DOM (добиваем в конец, включая спрятанные)
        live.forEach(function (c) {
            if (items.indexOf(c) === -1) items.push(c);
        });

        // Контейнер — в самый конец
        items.push(COMPONENT);

        return items;
    }

    function renderModal() {
        if (!modal.body) return;
        injectStyle();

        var list = mainList();
        var body = modal.body.empty();

        if (!list.length) {
            body.append('<div class="settings-additional-sort__empty">Список пуст</div>');
            return;
        }

        list.forEach(function (comp, i) {
            var row = $('<div class="settings-additional-sort__row" data-comp="' + comp + '"></div>');

            var name = $('<div class="settings-additional-sort__name"></div>');
            name.append(getIcon(comp)).append($('<span></span>').text(state.titles[comp] || comp));
            row.append(name);

            var up = $('<div class="selector settings-additional-sort__up' + (i === 0 ? ' dim' : '') + '" data-comp="' + comp + '" data-ctrl="up">' + SVG.up + '</div>');
            var down = $('<div class="selector settings-additional-sort__down' + (i === list.length - 1 ? ' dim' : '') + '" data-comp="' + comp + '" data-ctrl="down">' + SVG.down + '</div>');

            up.on('click', function () { shiftItem(comp, -1); });
            down.on('click', function () { shiftItem(comp, 1); });

            row.append(up, down);

            var locked = isProtected(comp);
            var visible = locked || state.out.indexOf(comp) !== -1;
            var check = $('<div class="selector settings-additional-sort__check' + (locked ? ' locked' : '') + '" data-comp="' + comp + '" data-ctrl="check">' + (visible ? SVG.on : SVG.off) + '</div>');

            if (!locked) {
                check.on('click', function () { toggleVisible(comp); });
            }
            row.append(check);
            body.append(row);
        });

        body.append('<div class="settings-additional-sort__hint">↑↓ — выбор раздела · ←→ — стрелки и галочка · упор влево или вправо — выход</div>');
        attachScrollAndKeys(body);

        // восстановление позиции: тот же раздел, та же колонка
        modal.row = 0;
        if (modal.focus && modal.focus.comp) {
            list.forEach(function (c, j) { if (c === modal.focus.comp) modal.row = j; });
        }
        if (modal.row >= list.length) modal.row = Math.max(0, list.length - 1);
        paintModal();
    }

    /* ---- управление окном: ↑↓ — строки, ←→ — колонки, упор в край — выход ---- */

    var navStyled = false;

    function injectNavStyle() {
        if (navStyled) return;
        navStyled = true;

        $('head').append(
            '<style>' +
            '.settings-additional-sort__row.focus{background-color:rgba(255,255,255,0.12)}' +
            '.settings-additional-sort__up.focus,.settings-additional-sort__down.focus,.settings-additional-sort__check.focus{background-color:#ffffff;color:#000000}' +
            '</style>'
        );
    }

    function paintModal() {
        if (!modal.body) return;

        var rows = modal.body.find('.settings-additional-sort__row');
        rows.removeClass('focus');
        modal.body.find('.settings-additional-sort__up, .settings-additional-sort__down, .settings-additional-sort__check').removeClass('focus');

        var row = rows.eq(modal.row);
        if (!row.length) return;

        row.addClass('focus');

        var sel = modal.col === 0 ? '.settings-additional-sort__up'
                : modal.col === 1 ? '.settings-additional-sort__down'
                : '.settings-additional-sort__check';
        row.find(sel).addClass('focus');

        var comp = row.attr('data-comp');
        if (comp) modal.focus = { comp: comp, col: modal.col };

        // затемнение стрелок на краях списка
        row.find('.settings-additional-sort__up').toggleClass('dim', modal.row === 0);
        row.find('.settings-additional-sort__down').toggleClass('dim', modal.row === rows.length - 1);

        // держим строку в видимой области (прокрутка колесом и так работает)
        var el = row[0], box = modal.body[0];
        var top = el.offsetTop, h = el.offsetHeight;
        if (top < box.scrollTop) box.scrollTop = top - 10;
        else if (top + h > box.scrollTop + box.clientHeight) box.scrollTop = top + h - box.clientHeight + 10;
    }

    function modalNav(dir) {
        var rows = modal.body.find('.settings-additional-sort__row');
        var next = modal.row + dir;
        if (next < 0 || next >= rows.length) return;

        modal.row = next;
        modal.focus = { comp: rows.eq(modal.row).attr('data-comp'), col: modal.col };
        paintModal();
    }

    function modalCol(dir) {
        var next = modal.col + dir;
        if (next < 0 || next > 2) { closeModal(); return; } // упор влево/вправо — выход из окна

        modal.col = next;
        var row = modal.body.find('.settings-additional-sort__row').eq(modal.row);
        modal.focus = { comp: row.attr('data-comp'), col: modal.col };
        paintModal();
    }

    function activate() {
        if (!modal.body) return;

        var comp = modal.body.find('.settings-additional-sort__row').eq(modal.row).attr('data-comp');
        if (!comp) return;

        if (modal.col === 0) shiftItem(comp, -1);
        else if (modal.col === 1) shiftItem(comp, 1);
        else if (isProtected(comp)) Lampa.Noty.show('Этот раздел закреплён в главном меню');
        else toggleVisible(comp);
    }

    function modalKeyHandler(e) {
        if (!modal.body) return;

        var code = e.keyCode;

        if (code === 38 || code === 87) { modalNav(-1); return swallowKey(e); }
        if (code === 40 || code === 83) { modalNav(1); return swallowKey(e); }
        if (code === 37 || code === 65) { modalCol(-1); return swallowKey(e); }
        if (code === 39 || code === 68) { modalCol(1); return swallowKey(e); }
        if (code === 13) { activate(); return swallowKey(e); }
        if (code === 27 || code === 461 || code === 10009) { closeModal(); return swallowKey(e); }
    }

    function swallowKey(e) {
        e.preventDefault();
        e.stopImmediatePropagation();
    }

    function attachScrollAndKeys(body) {
        injectNavStyle();

        body.off('.saKeys');
        body.on('wheel.saKeys', function (e) {
            var delta = e.originalEvent && e.originalEvent.deltaY ? e.originalEvent.deltaY : 0;
            body[0].scrollTop += delta;
            e.preventDefault();
        });

        // мышь: наведение подсвечивает строку и колонку, клик срабатывает по привязке в renderModal
        body.on('mouseenter.saKeys', '.settings-additional-sort__up, .settings-additional-sort__down, .settings-additional-sort__check', function () {
            var row = $(this).closest('.settings-additional-sort__row');
            var idx = modal.body.find('.settings-additional-sort__row').index(row);
            if (idx < 0) return;

            modal.row = idx;
            modal.col = $(this).hasClass('settings-additional-sort__up') ? 0 : $(this).hasClass('settings-additional-sort__down') ? 1 : 2;
            modal.focus = { comp: row.attr('data-comp'), col: modal.col };
            paintModal();
        });

        // перехват клавиш на фазе захвата: контроллер Lampa за окном не двигает фокус
        document.removeEventListener('keydown', modalKeyHandler, true);
        document.addEventListener('keydown', modalKeyHandler, true);
    }
    
    function shiftItem(comp, dir) {
        var list = mainList().filter(function (c) { return c !== COMPONENT; });
        var i = list.indexOf(comp);
        if (i === -1) return;
        var j = i + dir;
        if (j < 0 || j >= list.length) return;

        list.splice(i, 1);
        list.splice(j, 0, comp);
        state.orderMain = list;
        save();

        modal.focus = { comp: comp, col: dir < 0 ? 0 : 1 };
        arrange();
        renderModal();
    }

    function toggleVisible(comp) {
        var i = state.out.indexOf(comp);
        if (i !== -1) {
            // галочку сняли — раздел уезжает в «Дополнительно»
            state.out.splice(i, 1);
            if (state.orderAdd.indexOf(comp) === -1) state.orderAdd.push(comp);
            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» перенесён в «' + TITLE + '»');
        } else {
            // галочку поставили — раздел возвращается в главное меню
            state.out.push(comp);
            if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);
            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» возвращён в главное меню');
        }
        save();
        lastSyncKey = null;
        arrange();
        syncContainerParams();
        renderModal();
    }

    function returnToMain(comp) {
        if (isProtected(comp) || state.out.indexOf(comp) !== -1) return;

        state.out.push(comp);
        if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);
        save();

        Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» возвращён в главное меню');
        lastSyncKey = null;
        arrange();
        syncContainerParams();
        if (currentOpen === COMPONENT) {
            $('.settings-param[data-comp="' + comp + '"]').remove();
        }
    }
    
    function openSortModal() {
        if (modal.kind) return;
        modal.kind = 'main';
        modal.focus = null;
        modal.row = 0;
        modal.col = 0;
        modal.open = true;

        var html = $('<div class="settings-additional-sort"></div>');
        Lampa.Modal.open({
            title: 'Главное меню',
            html: html,
            size: 'medium',
            onBack: function () { closeModal(); }
        });

        modal.body = html;
        renderModal();
    }

    function closeModal() {
        if (!modal.open) return;
        modal.open = false;
        modal.kind = null;
        modal.body = null;
        modal.focus = null;
        document.removeEventListener('keydown', modalKeyHandler, true);

        try { Lampa.Modal.close(); } catch (e) { }

        arrange();
        setTimeout(function () {
            arrange();
            try {
                Lampa.Controller.toggle('settings');
                var $body = mainMenuBody();
                if ($body && $body.length) {
                    var $target = $body.find('.settings-folder.focus:not(.hide)');
                    if (!$target.length) $target = $body.find('.settings-folder:not(.hide)').first();
                    if ($target.length) Lampa.Controller.collectionFocus($target[0], $body);
                }
            } catch (e) { }
        }, 50);

        if (currentOpen === COMPONENT) syncContainerParams();
    }

    /* ---------- содержимое контейнера ---------- */

    var lastSyncKey = null;

    function syncContainerParams() {
        if (!Lampa.SettingsApi) return;

        // набор разделов не менялся — DOM не трогаем, ноль мигания
        var nextKey = containerItems().join('|');
        if (nextKey === lastSyncKey) return;
        lastSyncKey = nextKey;

        try { Lampa.SettingsApi.removeParams(COMPONENT); } catch (e) { }

        var items = containerItems();

        // Пустой компонент Lampa открыть не сможет — держим валидный заголовок-подсказку
        if (!items.length) {
            try {
                Lampa.SettingsApi.addParam({
                    component: COMPONENT,
                    param: { name: COMPONENT + '_empty', type: 'title' },
                    field: {
                        name: 'Нет скрытых разделов (удерживайте ОК в меню для настройки)'
                    }
                });
            } catch (e) { }
            return;
        }

        items.forEach(function (comp) {
            if (!registered(comp) && state.known.indexOf(comp) === -1) return;

            Lampa.SettingsApi.addParam({
                component: COMPONENT,
                param: { name: COMPONENT + '_item_' + comp, type: 'button' },
                field: {
                    name: state.titles[comp] || comp,
                    description: 'Нажмите, чтобы открыть · удерживайте, чтобы вернуть'
                },
                onChange: function () {
                    var $el = $('.settings-param[data-comp="' + comp + '"]');
                    if ($el.data('sa-long-fired')) {
                        $el.data('sa-long-fired', false);
                        return;
                    }
                    try {
                        if (comp === 'plugins' && Lampa.Extensions && typeof Lampa.Extensions.show === 'function') {
                            Lampa.Extensions.show();
                        } else {
                            Lampa.Settings.create(comp, { back: COMPONENT });
                        }
                    } catch (e) { Lampa.Noty.show('Не удалось открыть раздел'); }
                },
                onRender: function ($item) {
                    injectStyle();
                    var $el = $($item);
                    $el.attr('data-comp', comp);

                    if (!$el.find('.settings-additional-sort__icon').length) {
                        var $wrap = $('<div class="settings-additional-param__body"></div>');
                        $el.children().appendTo($wrap);
                        var $ic = getIcon(comp);
                        $ic.css({ width: '1.8em', height: '1.8em', 'margin-right': '1em' });
                        $el.addClass('settings-additional-param').prepend($ic).append($wrap);
                    }

                    bindLong($el, 'add');
                }
            });
        });
    }

    /* ---------- перестройка меню ---------- */

    var arranging = false;

    function arrange() {
        if (arranging) return;
        arranging = true;
        try {
            var root;
            try { root = $(Lampa.Settings.render()); } catch (e) { return; }
            if (!root || !root.length) return;

            var changed = false;

            root.find('.scroll__body').each(function () {
                var body = $(this);
                var folders = body.find('.settings-folder[data-component]');

                if (!folders.length) return;
                if (!isMainMenuBody(body)) return;

                var visibilityChanged = false;

                // Удаляем дубли одинаковых разделов (если сторонний плагин продублировался)
                var seenComps = {};
                folders.each(function () {
                    var $item = $(this);
                    var c = $item.attr('data-component');
                    if (c) {
                        if (seenComps[c]) {
                            $item.remove();
                        } else {
                            seenComps[c] = true;
                        }
                    }
                });

                folders = body.find('.settings-folder[data-component]');
                folders.each(function () {
                    var $f = $(this);
                    var comp = $f.attr('data-component');
                    if (!comp) return;

                    var isHiddenInDom = $f.hasClass('hide') || $f.css('display') === 'none';
                    // "скрыли мы" = стоит наш атрибут data-sa-hide ИЛИ раздел известен, но не в белом списке state.out
                    var hiddenByUs = $f.attr('data-sa-hide') === 'true';

                    if (isHiddenInDom && !hiddenByUs) {
                        $f.attr('data-sa-external', 'true');
                        return;
                    }
                    // снимаем метку внешнего скрытия, если мы теперь управляем разделом
                    $f.removeAttr('data-sa-external');

                    if (state.known.indexOf(comp) === -1) {
                        state.known.push(comp);
                        changed = true;
                    }

                    var title = ($f.find('.settings-folder__name').first().text() || $f.find('span').first().text() || $f.text() || '').trim();
                    if (title && state.titles[comp] !== title) {
                        state.titles[comp] = title;
                        changed = true;
                    }

                    var $ic = $f.find('.settings-folder__icon').first();
                    if (!$ic.length) $ic = $f.children().not('span, .settings-folder__name').first();
                    if ($ic.length) {
                        var $clone = $ic.clone().removeClass('settings-folder__icon');
                        var iconHtml = $clone[0].outerHTML;
                        if (iconHtml && state.icons[comp] !== iconHtml) {
                            state.icons[comp] = iconHtml;
                            changed = true;
                        }
                    }

                    if (comp !== COMPONENT && state.orderMain.indexOf(comp) === -1) {
                        state.orderMain.push(comp);
                        changed = true;
                    }

                    if (!isProtected(comp)) {
                        var hide = state.out.indexOf(comp) === -1;
                        if (hide) $f.attr('data-sa-hide', 'true');
                        else $f.removeAttr('data-sa-hide');
                        if ($f.hasClass('hide') !== hide) {
                            $f.toggleClass('hide', hide);
                            visibilityChanged = true;
                        }
                    }

                    bindLong($f, 'main');

                    // Страховка для раздела «Расширения» после посещения «Дополнительно»
                    if (comp === 'plugins' && !$f.data('sa-plugins-fix')) {
                        $f.data('sa-plugins-fix', true);
                        $f.on('hover:enter click', function () {
                            if ($f.data('sa-long-fired')) return;
                            setTimeout(function () {
                                if (currentOpen !== 'plugins') {
                                    try {
                                        if (window.Lampa && Lampa.Extensions && typeof Lampa.Extensions.show === 'function') {
                                            Lampa.Extensions.show();
                                        } else {
                                            Lampa.Settings.create('plugins');
                                        }
                                    } catch (e) { }
                                }
                            }, 80);
                        });
                    }
                });

                if (ensureContainerFolder(body)) visibilityChanged = true;

                var desired = mainList();
                var current = [];
                body.find('.settings-folder[data-component]').each(function () {
                    current.push($(this).attr('data-component'));
                });

                var needReorder = current.length !== desired.length;
                for (var k = 0; k < Math.min(desired.length, current.length) && !needReorder; k++) {
                    if (desired[k] !== current[k]) needReorder = true;
                }

                if (needReorder) {
                    // Отключаем наблюдатель на время нашей перестановки, чтобы не триггерить самих себя
                    if (bgObserver) bgObserver.disconnect();
                    try {
                        desired.forEach(function (comp) {
                            var el = body.find('.settings-folder[data-component="' + comp + '"]')[0];
                            if (el && el.parentNode) el.parentNode.appendChild(el);
                        });
                    } finally {
                        var r = Lampa.Settings.render();
                        if (bgObserver && r && r.length) {
                            bgObserver.observe(r[0], { childList: true, subtree: true });
                        }
                    }
                }

                if (needReorder || visibilityChanged) {
                    try {
                        var ctrl = Lampa.Controller.enabled();
                        if (ctrl && ctrl.name === 'settings' && typeof Lampa.Controller.toggle === 'function') {
                            var $focused = body.find('.settings-folder.focus:not(.hide)');
                            if (!$focused.length) {
                                var $first = body.find('.settings-folder:not(.hide)').first();
                                if ($first.length) $first.addClass('focus');
                            }
                        }
                    } catch (e) { }
                }
            });

            if (changed) {
                save();
                lastSyncKey = null;
                syncContainerParams();
            }
        } finally {
            arranging = false;
        }
    }

    /* ---------- старт ---------- */

    function start() {
        if (!Lampa.SettingsApi) return;

        // При первом запуске заполняем белый список стандартными разделами по умолчанию
        if (!Lampa.Storage.get(KEY_INIT, false)) {
            DEFAULT_MAIN.forEach(function (c) {
                if (state.out.indexOf(c) === -1) state.out.push(c);
            });
            Lampa.Storage.set(KEY_INIT, true);
            save();
        }

        registerContainer();
        syncContainerParams();

        // сбрасываем возможный старый observer от предыдущего start()
        if (bgObserver) {
            bgObserver.disconnect();
            bgObserver = null;
        }

        Lampa.Settings.listener.follow('open', function (e) {
            currentOpen = e.name || null;

            startBackgroundArranger();

            requestAnimationFrame(arrange);
        });

        Lampa.Settings.listener.follow('close', function () {
            currentOpen = null;
        });

        var bgRetry = null;

        function startBackgroundArranger() {
            if (bgObserver) return; // уже запущен
            var root = Lampa.Settings.render();
            if (!root || !root.length) {
                if (bgRetry) clearTimeout(bgRetry);
                bgRetry = setTimeout(startBackgroundArranger, 500);
                return;
            }
            if (bgRetry) { clearTimeout(bgRetry); bgRetry = null; }

            var bgTimer = null;
            var reorderBurst = 0;
            var lastBurstReset = 0;

            bgObserver = new MutationObserver(function (mutations) {
                // Игнорируем изменения внутри элементов (например, смену .focus при движении мыши)
                var hasFolderChange = false;
                for (var i = 0; i < mutations.length; i++) {
                    if (mutations[i].addedNodes.length || mutations[i].removedNodes.length) {
                        hasFolderChange = true;
                        break;
                    }
                }
                if (!hasFolderChange) return;

                var now = Date.now();
                if (now - lastBurstReset > 1500) {
                    reorderBurst = 0;
                    lastBurstReset = now;
                }
                reorderBurst++;
                // Защита от бесконечного пинг-понга со сторонними плагинами (Интерфейс мод и т.п.)
                if (reorderBurst > 6) return;

                clearTimeout(bgTimer);
                bgTimer = setTimeout(arrange, 60);
            });

            bgObserver.observe(root[0], { childList: true, subtree: true });
            requestAnimationFrame(arrange);
        }

        startBackgroundArranger();
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();

/**
 * «Дополнительно» — контейнер для разделов настроек Lampa
 *
 * В главном меню настроек остаются только закреплённые разделы (PROTECTED),
 * всё остальное автоматически складывается в раздел «Дополнительно».
 *
 * Управление: удержание ОК на пульте или удержание левой кнопки мыши
 *   — открывает окно сортировки («Главное меню» или «Дополнительно»):
 *   стрелки меняют порядок разделов, галочка — показывает/убирает раздел.
 */

(function () {
    'use strict';

    if (window.plugin_settings_additional) return;
    window.plugin_settings_additional = true;

    var COMPONENT = 'settings_additional';
    var TITLE = 'Дополнительно';

    // Разделы, которые всегда остаются в главном меню настроек.
    // add_plugin существует только в ByLampa — если его нет, он просто пропустится.
    var PROTECTED = [
        'account',              // Синхронизация
        'interface',            // Интерфейс
        'content_rows',         // Каналы
        'player',               // Плеер
        'parser',               // Парсер
        'server',               // TorrServer
        'tmdb',                 // TMDB
        'plugins',              // Расширения
        'parental_control',     // Родительский контроль
        'data',                 // Кеш и данные
        'remote_configuration', // Удалённая конфигурация
        'more',                 // Остальное
        'add_plugin'            // Плагины (только ByLampa)
    ];

    var KEY_OUT      = 'settings_additional_out';
    var KEY_TITLES   = 'settings_additional_titles';
    var KEY_ORD_MAIN = 'settings_additional_order_main';
    var KEY_ORD_ADD  = 'settings_additional_order_add';

    var observer = null;
    var arrangeTimer = null;
    var currentOpen = null;
    var modal = { kind: null, body: null, focus: null };

    var state = {
        out: load(KEY_OUT, []),
        titles: load(KEY_TITLES, {}),
        orderMain: load(KEY_ORD_MAIN, []),
        orderAdd: load(KEY_ORD_ADD, [])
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
        Lampa.Storage.set(KEY_ORD_MAIN, state.orderMain);
        Lampa.Storage.set(KEY_ORD_ADD, state.orderAdd);
    }

    /* ---------- правила ---------- */

    function isProtected(comp) {
        return comp === COMPONENT || PROTECTED.indexOf(comp) !== -1;
    }

    function registered(comp) {
        try { return !!Lampa.SettingsApi.getComponent(comp); } catch (e) { return false; }
    }

    // Что лежит в контейнере: всё незакреплённое, что не вернули в главное меню
    // актуальный список компонентов, реально присутствующих в DOM главного меню
    function liveMainComponents() {
        var list = [];
        try {
            $(Lampa.Settings.render()).find('.scroll__body .settings-folder[data-component]').each(function () {
                var c = $(this).attr('data-component');
                if (c && list.indexOf(c) === -1) list.push(c);
            });
        } catch (e) { }
        return list;
    }

    function containerItems() {
        var live = liveMainComponents();
        var items = [];
        live.forEach(function (comp) {
            if (isProtected(comp)) return;
            if (state.out.indexOf(comp) === -1) return;
            if (!registered(comp)) return;
            if (items.indexOf(comp) === -1) items.push(comp);
        });

        // применяем сохранённый порядок
        items.sort(function (a, b) {
            var ia = state.orderAdd.indexOf(a);
            var ib = state.orderAdd.indexOf(b);
            if (ia === -1) ia = items.length;
            if (ib === -1) ib = items.length;
            return ia - ib;
        });

        // синхронизируем порядок: убираем устаревшие, дописываем новые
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
        var existing = body.find('.settings-folder[data-component="' + COMPONENT + '"]').first();

        if (existing.length) return; // позицию теперь задаёт arrange() по сохранённому порядку

        var el = $('<div class="settings-folder selector" data-component="' + COMPONENT + '"><span>' + TITLE + '</span></div>');

        el.on('hover:enter', function () {
            try { Lampa.Settings.create(COMPONENT); }
            catch (e) { Lampa.Noty.show('Не удалось открыть «' + TITLE + '»'); }
        });

        bindLong(el, 'main');
        body.append(el);
    }

    /* ---------- долгое нажатие ---------- */

    function bindLong($el, kind) {
        if (!$el || !$el.length || $el.data('sa-long')) return;
        $el.data('sa-long', true);

        // штатное долгое нажатие Lampa (~800 мс): ОК на пульте, тач и (в v3) мышь
        $el.on('hover:long', function () { doLong(kind); });

        // страховка для мыши: удержание левой кнопки ~0.7 сек
        var timer = null;
        $el.on('mousedown', function (e) {
            if (e.which !== 1 || timer) return;
            timer = setTimeout(function () {
                timer = null;
                doLong(kind);
            }, 700);
        });
        $el.on('mouseup mouseleave mouseout', function () {
            clearTimeout(timer);
            timer = null;
        });
    }

    function doLong(kind) {
        if (modal.kind) return;
        if (kind === 'main') {
            openSortModal();
        } else {
            var comp = $(document.activeElement).closest('[data-comp]').attr('data-comp');
            if (!comp) {
                try {
                    var el = Lampa.Controller.enabled().controller().current();
                    comp = $(el).closest('[data-comp]').attr('data-comp');
                } catch (e) { }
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
            '.settings-additional-sort__name svg{width:1.6em;height:1.6em;margin-right:0.8em;flex:none}' +
            '.settings-additional-sort__name span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '.settings-additional-sort__up,.settings-additional-sort__down,.settings-additional-sort__check{width:2.6em;height:2.6em;flex:none;display:flex;align-items:center;justify-content:center;border-radius:0.4em;margin-left:0.8em}' +
            '.settings-additional-sort__up svg,.settings-additional-sort__down svg,.settings-additional-sort__check svg{width:1.7em;height:1.7em}' +
            '.settings-additional-sort__up.focus,.settings-additional-sort__down.focus,.settings-additional-sort__check.focus{background-color:#ffffff;color:#000000}' +
            '.settings-additional-sort .dim{opacity:0.25}' +
            '.settings-additional-sort__check.locked{opacity:0.35;pointer-events:none}' +
            '.settings-additional-sort__hint{opacity:0.5;font-size:0.95em;margin-top:1em}' +
            '.settings-additional-sort__empty{opacity:0.6;padding:2em 0;text-align:center}' +
            '</style>'
        );
    }

    // иконка раздела — берём из живого пункта меню настроек
    function getIcon(comp) {
        try {
            var svg = $(Lampa.Settings.render()).find('.settings-folder[data-component="' + comp + '"] svg').first().clone();
            if (svg.length) return svg;
        } catch (e) { }
        return $('<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/></svg>');
    }

    // порядок главного меню: закреплённые + контейнер + возвращённые из «Дополнительно»
    function mainList() {
        var live = liveMainComponents();
        var items = [];

        state.orderMain.forEach(function (c) {
            if (live.indexOf(c) !== -1 && items.indexOf(c) === -1) items.push(c);
        });
        PROTECTED.forEach(function (c) {
            if (live.indexOf(c) !== -1 && items.indexOf(c) === -1) items.push(c);
        });
        if (live.indexOf(COMPONENT) !== -1 && items.indexOf(COMPONENT) === -1) items.push(COMPONENT);
        state.out.forEach(function (c) {
            if (live.indexOf(c) !== -1 && items.indexOf(c) === -1) items.push(c);
        });
        live.forEach(function (c) {
            if (items.indexOf(c) === -1) items.push(c);
        });

        return items;
    }

    function renderModal() {
        if (!modal.body) return;
        injectStyle();

        var list = mainList().filter(function (c) { return registered(c); });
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

            up.on('hover:enter click', function () { shiftItem(comp, -1); });
            down.on('hover:enter click', function () { shiftItem(comp, 1); });

            row.append(up, down);

            var locked = isProtected(comp);
            var visible = locked || state.out.indexOf(comp) === -1; // галочка = показывать в главном
            var check = $('<div class="selector settings-additional-sort__check' + (locked ? ' locked' : '') + '" data-comp="' + comp + '" data-ctrl="check">' + (visible ? SVG.on : SVG.off) + '</div>');

            if (!locked) {
                check.on('hover:enter click', function () { toggleVisible(comp); });
            }
            row.append(check);

            row.find('.selector').on('hover:focus', function () {
                modal.focus = { comp: comp, ctrl: $(this).attr('data-ctrl') };
            });

            body.append(row);
        });

        body.append('<div class="settings-additional-sort__hint">' +
            'Галочка — раздел показывается в главном меню · стрелки — порядок · ' +
            'снятая галочка переносит раздел в «' + TITLE + '»' +
            '</div>');

        attachScrollAndKeys(body);
        focusModal();
    }

    function focusModal() {
        try {
            var el = null;

            if (modal.focus) {
                el = modal.body.find('.selector[data-comp="' + modal.focus.comp + '"][data-ctrl="' + modal.focus.ctrl + '"]')[0];
            }
            if (!el) el = modal.body.find('.selector')[0];

            Lampa.Controller.collectionFocus(el, modal.body);
        } catch (e) { }
    }

    function attachScrollAndKeys(body) {
        body.off('.saKeys');

        body.on('wheel.saKeys', function (e) {
            var delta = e.originalEvent && e.originalEvent.deltaY ? e.originalEvent.deltaY : 0;
            body[0].scrollTop += delta;
            e.preventDefault();
        });

        $(document).off('.saModalKeys');
        $(document).on('keydown.saModalKeys', function (e) {
            if (!modal.kind) return;
            var key = e.key;

            if (key === 'ArrowUp' || key === 'w' || key === 'W') {
                body[0].scrollTop -= 40; e.preventDefault(); return;
            }
            if (key === 'ArrowDown' || key === 's' || key === 'S') {
                body[0].scrollTop += 40; e.preventDefault(); return;
            }
            if (key === 'ArrowRight' || key === 'd' || key === 'D') {
                moveFocus(1, body); e.preventDefault(); return;
            }
            if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
                if (!moveFocus(-1, body)) { closeModal(); }
                e.preventDefault(); return;
            }
            if (key === 'Escape' || key === 'Backspace') {
                closeModal(); e.preventDefault(); return;
            }
        });
    }

    function moveFocus(dir, body) {
        var $cur = body.find('.selector.focus').first();
        if (!$cur.length) { $cur = body.find('.selector').first(); }
        var $all = body.find('.selector');
        var idx = $all.index($cur);
        var next = idx + dir;
        if (next < 0 || next >= $all.length) return false;
        var $next = $all.eq(next);
        try { Lampa.Controller.collectionFocus($next[0], body); } catch (e) { }
        var top = $next[0].offsetTop;
        var h = body[0].clientHeight;
        if (top < body[0].scrollTop || top > body[0].scrollTop + h - 40) {
            body[0].scrollTop = top - h / 2;
        }
        return true;
    }
	
    // перемещение раздела стрелками
     function shiftItem(comp, dir) {
        var arr = state.orderMain;
        var i = arr.indexOf(comp);
        if (i === -1) { arr.push(comp); i = arr.length - 1; }
        var j = i + dir;
        if (j < 0 || j >= arr.length) return;
        arr.splice(i, 1);
        arr.splice(j, 0, comp);
        save();
        modal.focus = { comp: comp, ctrl: dir < 0 ? 'up' : 'down' };
        arrange();
        renderModal();
    }

    // инвертированная логика: галочка = показывать в главном
    function toggleVisible(comp) {
        var i = state.out.indexOf(comp);
        if (i === -1) {
            state.out.push(comp);
            if (state.orderAdd.indexOf(comp) === -1) state.orderAdd.push(comp);
            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» перенесён в «' + TITLE + '»');
        } else {
            state.out.splice(i, 1);
            if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);
            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» возвращён в главное меню');
        }
        save();
        arrange();
        syncContainerParams();
        renderModal();
    }

    // галочка в окне контейнера: вернуть раздел в главное меню
    function returnToMain(comp) {
        var i = state.out.indexOf(comp);
        if (i !== -1) {
            state.out.splice(i, 1);
            if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);
            save();
            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» возвращён в главное меню');
        }
        arrange();
        syncContainerParams();
        if (currentOpen === COMPONENT) {
            try { Lampa.Settings.update(); } catch (e) { }
        }
    }
	
    function openSortModal() {
        if (modal.kind) return;
        modal.kind = 'main';
        modal.focus = null;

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
        modal.kind = null;
        modal.body = null;
        modal.focus = null;
        $(document).off('.saModalKeys');
        try { Lampa.Modal.close(); } catch (e) { }
        arrange();
        if (currentOpen === COMPONENT) syncContainerParams();
    }

    function moveOut(comp) {
        if (isProtected(comp) || state.out.indexOf(comp) !== -1) return;

        state.out.push(comp);
        if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);
        save();

        // раздел сразу показываем в главном меню, если его DOM ещё жив
        try {
            $(Lampa.Settings.render()).find('.settings-folder[data-component="' + comp + '"]').removeClass('hide');
        } catch (e) { }

        syncContainerParams();
        Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» вернулся в основное меню');

        if (currentOpen === COMPONENT) {
            try { Lampa.Settings.update(); } catch (e) { }
        }
    }

    /* ---------- содержимое контейнера ---------- */

    function syncContainerParams() {
        if (!Lampa.SettingsApi) return;

        try { Lampa.SettingsApi.removeParams(COMPONENT); } catch (e) { }

        var items = containerItems();

        if (!items.length) {
            Lampa.SettingsApi.addParam({
                component: COMPONENT,
                param: { name: COMPONENT + '_empty', type: 'static' },
                field: {
                    name: 'Разделы не добавлены',
                    description: 'Удерживайте ОК на пульте (или левую кнопку мыши) на разделе в главном меню, чтобы перенести его сюда'
                }
            });
            return;
        }

        items.forEach(function (comp) {
            Lampa.SettingsApi.addParam({
                component: COMPONENT,
                param: { name: COMPONENT + '_item_' + comp, type: 'button' },
                field: {
                    name: state.titles[comp] || comp,
                    description: 'Нажмите, чтобы открыть · удерживайте, чтобы вернуть в основное меню'
                },
                onChange: function () {
                    try { Lampa.Settings.create(comp); }
                    catch (e) { Lampa.Noty.show('Не удалось открыть раздел'); }
                },
                onRender: function ($item) {
                    var $el = $($item);
                    $el.attr('data-comp', comp);
                    bindLong($el, 'add');
                    $el.on('hover:focus', function () {
                        $('.settings-additional-item-focus').removeClass('settings-additional-item-focus');
                        $el.addClass('settings-additional-item-focus');
                    });
                }
            });
        });
    }

    /* ---------- перестройка меню ---------- */

    function refocus(body) {
        try {
            if (!body.is(':visible')) return;

            var visible = body.find('.settings-folder[data-component]').filter(':visible');
            if (!visible.length) return;
            if (visible.filter('.focus').length) return;

            Navigator.focus(visible.first()[0]);
        } catch (e) { }
    }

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
                var isMain = folders.length > 0 || body.find('.settings-folder').length > 0;
                if (!isMain) return; // это не главное меню, а открытый раздел

                ensureContainerFolder(body);

                folders.each(function () {
                    var $f = $(this);
                    var comp = $f.attr('data-component');
                    if (!comp) return;

                    var title = ($f.find('span').first().text() || $f.text() || '').trim();
                    if (title && state.titles[comp] !== title) {
                        state.titles[comp] = title;
                        changed = true;
                    }

                    // новый раздел — добавляем в порядок главного меню
                    if (state.orderMain.indexOf(comp) === -1) {
                        state.orderMain.push(comp);
                        changed = true;
                    }

                    // незакреплённые разделы прячем в контейнер
                    if (!isProtected(comp) && registered(comp)) {
                        var hide = state.out.indexOf(comp) === -1;
                        if ($f.hasClass('hide') !== hide) $f.toggleClass('hide', hide);
                    }

                    bindLong($f, 'main');
                });

                // применяем сохранённый порядок (только если реально надо)
                var desired = mainList();
                var current = [];
                body.children('.settings-folder[data-component]').each(function () {
                    current.push($(this).attr('data-component'));
                });

                var needReorder = false;
                for (var k = 0; k < Math.max(desired.length, current.length); k++) {
                    if (desired[k] !== current[k]) { needReorder = true; break; }
                }

                if (needReorder) {
                    var frag = document.createDocumentFragment();
                    desired.forEach(function (comp) {
                        var el = body.find('.settings-folder[data-component="' + comp + '"]')[0];
                        if (el) frag.appendChild(el);
                    });
                    body.append(frag);
                }

                refocus(body);
            });

            if (changed) save();
        } finally {
            arranging = false;
        }
    }

    function startObserver() {
        if (observer) return true;
        try {
            var root = Lampa.Settings.render();
            if (!root || !root.length) return false;

            observer = new MutationObserver(function () {
                clearTimeout(arrangeTimer);
                arrangeTimer = setTimeout(arrange, 50);
            });

            observer.observe(root[0], { childList: true, subtree: true });
            return true;
        } catch (e) {
            return false;
        }
    }

    /* ---------- старт ---------- */

    function start() {
        if (!Lampa.SettingsApi) {
            Lampa.Noty.show('Плагин «Дополнительно»: Lampa.SettingsApi не найден в этой сборке');
            return;
        }

        registerContainer();
        syncContainerParams();

        Lampa.Settings.listener.follow('open', function (e) {
            currentOpen = e.name || null;
            startObserver();
            arrange();
        });

        if (!startObserver()) setTimeout(startObserver, 3000);
        arrange();
    }

    if (window.appready) start();
    else Lampa.Listener.follow('app', function (e) { if (e.type === 'ready') start(); });
})();

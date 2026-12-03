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
    function containerItems() {
        var items = [];
        Object.keys(state.titles).forEach(function (comp) {
            if (isProtected(comp) || state.out.indexOf(comp) !== -1) return;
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
        if (modal.kind) return; // hover:long и мышиный таймер могут сработать вместе — окно открываем один раз
        openSortModal(kind);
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
            '.settings-additional-sort{padding:1.5em 1.8em}' +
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
        var items = state.orderMain.slice();

        PROTECTED.forEach(function (c) {
            if (items.indexOf(c) === -1) items.push(c);
        });
        if (items.indexOf(COMPONENT) === -1) items.push(COMPONENT);
        state.out.forEach(function (c) {
            if (items.indexOf(c) === -1) items.push(c);
        });

        return items;
    }

    function renderModal() {
        if (!modal.body) return;
        injectStyle();

        var kind = modal.kind;
        var list = kind === 'main'
            ? mainList().filter(function (c) { return registered(c); })
            : containerItems();
        var body = modal.body.empty();

        if (!list.length) {
            body.append('<div class="settings-additional-sort__empty">Список пуст</div>');
            return;
        }

        list.forEach(function (comp, i) {
            var row = $('<div class="settings-additional-sort__row"></div>');

            var name = $('<div class="settings-additional-sort__name"></div>');
            name.append(getIcon(comp)).append($('<span></span>').text(state.titles[comp] || comp));
            row.append(name);

            var up = $('<div class="selector settings-additional-sort__up' + (i === 0 ? ' dim' : '') + '">' + SVG.up + '</div>');
            var down = $('<div class="selector settings-additional-sort__down' + (i === list.length - 1 ? ' dim' : '') + '">' + SVG.down + '</div>');

            up.on('hover:enter click', function () { shiftItem(kind, comp, -1); });
            down.on('hover:enter click', function () { shiftItem(kind, comp, 1); });

            row.append(up, down);

            var check;

            if (kind === 'main') {
                // закреплённые разделы и сам контейнер нельзя убирать из главного меню
                var locked = isProtected(comp);
                var checked = locked || state.out.indexOf(comp) !== -1;

                check = $('<div class="selector settings-additional-sort__check' + (locked ? ' locked' : '') + '">' + (checked ? SVG.on : SVG.off) + '</div>');

                if (!locked) {
                    check.on('hover:enter click', function () { toggleMain(comp); });
                }
            } else {
                check = $('<div class="selector settings-additional-sort__check">' + SVG.off + '</div>');
                check.on('hover:enter click', function () { returnToMain(comp); });
            }

            row.append(check);

            row.find('.selector').each(function () {
                var $c = $(this);
                $c.attr('data-comp', comp);
                $c.attr('data-ctrl', $c.hasClass('settings-additional-sort__up') ? 'up' : $c.hasClass('settings-additional-sort__down') ? 'down' : 'check');

                $c.on('hover:focus', function () {
                    modal.focus = { comp: comp, ctrl: $c.attr('data-ctrl') };
                });
            });

            body.append(row);
        });

        body.append('<div class="settings-additional-sort__hint">' + (kind === 'main'
            ? 'Стрелки — порядок разделов · галочка — показывать в главном меню (снята — раздел в «' + TITLE + '»)'
            : 'Стрелки — порядок разделов · галочка — вернуть раздел в главное меню') + '</div>');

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

    // перемещение раздела стрелками
    function shiftItem(kind, comp, dir) {
        var arr = kind === 'main' ? state.orderMain : state.orderAdd;
        var i = arr.indexOf(comp);
        var j = i + dir;

        if (i === -1 || j < 0 || j >= arr.length) return;

        arr.splice(i, 1);
        arr.splice(j, 0, comp);

        save();

        modal.focus = { comp: comp, ctrl: dir < 0 ? 'up' : 'down' };
        renderModal();
    }

    // галочка в окне главного меню: показать/убрать раздел
    function toggleMain(comp) {
        var i = state.out.indexOf(comp);

        if (i === -1) {
            // убираем в «Дополнительно»
            var mi = state.orderMain.indexOf(comp);
            if (mi !== -1) state.orderMain.splice(mi, 1);
            if (state.orderAdd.indexOf(comp) === -1) state.orderAdd.push(comp);

            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» перенесён в «' + TITLE + '»');
        } else {
            // возвращаем в главное меню
            state.out.splice(i, 1);
            if (state.orderMain.indexOf(comp) === -1) state.orderMain.push(comp);

            Lampa.Noty.show('«' + (state.titles[comp] || comp) + '» возвращён в главное меню');
        }

        save();
        arrange();
        syncContainerParams();

        if (currentOpen === COMPONENT) {
            try { Lampa.Settings.update(); } catch (e) { }
        }

        renderModal();
    }

    // галочка в окне контейнера: вернуть раздел в главное меню
    function returnToMain(comp) {
        moveOut(comp);
        arrange();
        renderModal();
    }

    function openSortModal(kind) {
        if (modal.kind) return;

        modal.kind = kind;
        modal.focus = null;

        var html = $('<div class="settings-additional-sort"></div>');

        Lampa.Modal.open({
            title: kind === 'main' ? 'Главное меню' : TITLE,
            html: html,
            size: 'medium',
            onBack: function () {
                modal.kind = null;
                modal.body = null;
                modal.focus = null;
                Lampa.Modal.close();

                arrange();
                if (currentOpen === COMPONENT) syncContainerParams();
            }
        });

        modal.body = html;
        renderModal();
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
                    bindLong($($item), 'add');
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

    function arrange() {
        var root;
        try { root = $(Lampa.Settings.render()); } catch (e) { return; }
        if (!root || !root.length) return;

        var changed = false;

        root.find('.scroll__body').each(function () {
            var body = $(this);
            var folders = body.find('.settings-folder[data-component]');
            if (!folders.length) return; // это не главное меню, а открытый раздел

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

            ensureContainerFolder(body);

            // применяем сохранённый порядок
            mainList().forEach(function (comp) {
                var el = body.find('.settings-folder[data-component="' + comp + '"]')[0];

                if (el && el.parentNode) el.parentNode.appendChild(el);
            });

            refocus(body);
        });

        if (changed) save();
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

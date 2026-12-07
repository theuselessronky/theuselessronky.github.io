(function () {
    'use strict';
    if (typeof Lampa === 'undefined') return;

    const SHOTS_KEY = 'stylish_show_shots';
    const DESC_KEY = 'stylish_show_description';

    /* ================= ИНИЦИАЛИЗАЦИЯ ================= */

    function startPluginV3() {
        if (!Lampa.Maker || !Lampa.Maker.map || !Lampa.Utils) return;
        if (window.plugin_interface_ready_v3) return;
        window.plugin_interface_ready_v3 = true;

        if (Lampa.Platform && typeof Lampa.Platform.is === 'function' && Lampa.Platform.is('android')) {
            document.body.classList.add('is-android-device');
        }

        addStyleV3();
        registerSettings();

        const mainMap = Lampa.Maker.map('Main');
        if (!mainMap || !mainMap.Items || !mainMap.Create) return;

        wrap(mainMap.Items, 'onInit', function (original, args) {
            if (original) original.apply(this, args);
            this.__newInterfaceEnabled = shouldUseNewInterface(this && this.object);
        });
        wrap(mainMap.Create, 'onCreate', function (original, args) {
            if (original) original.apply(this, args);
            if (!this.__newInterfaceEnabled) return;
            ensureState(this).attach();
        });
		wrap(mainMap.Create, 'onCreateAndAppend', function (original, args) {
			const element = args && args[0];
			if (this.__newInterfaceEnabled === undefined) {
				this.__newInterfaceEnabled = shouldUseNewInterface(this.object);
			}
			if (this.__newInterfaceEnabled && element) {
				prepareLineData(element);
			}
			return original ? original.apply(this, args) : undefined;
		});
		
        wrap(mainMap.Items, 'onAppend', function (original, args) {
            const item = args && args[0];
            const element = (args && args[1]) || (item && (item.data || item.object));

            if (this.__newInterfaceEnabled === undefined) {
                this.__newInterfaceEnabled = shouldUseNewInterface(this.object);
            }

            if (this.__newInterfaceEnabled && isShotsRow(item, element) && getSetting(SHOTS_KEY, true) === false) {
                if (item && typeof item.destroy === 'function') item.destroy();
                return;
            }

            if (original) original.apply(this, args);
            if (!this.__newInterfaceEnabled || !item) return;

            attachLineHandlers(this, item);
            applyFolderBackdrops(item, element);
        });
		
        wrap(mainMap.Items, 'onDestroy', function (original, args) {
            if (this.__newInterfaceState) {
                this.__newInterfaceState.destroy();
                delete this.__newInterfaceState;
            }
            delete this.__newInterfaceEnabled;
            if (original) original.apply(this, args);
        });

        // Мгновенная реакция на смену настроек фона
        if (Lampa.Storage && Lampa.Storage.listener) {
            Lampa.Storage.listener.follow('change', function (e) {
                if (e.name === 'background_type') {
                    if (window.__stylish_refresh) window.__stylish_refresh();
                }
            });
        }

        // Класс страницы «Избранное» — у папок там своя анимация фокуса
        const syncFolderPage = function (e) {
            if (e && e.type !== 'start' && e.type !== 'ready') return;
            const fromEvent = e && e.object && e.object.component;
            const act = Lampa.Activity.active && Lampa.Activity.active();
            const comp = String(fromEvent || (act && act.component) || '').toLowerCase();
            document.body.classList.toggle('stylish-folders-page',
                comp === 'bookmarks' || comp === 'favorite');
        };
        Lampa.Listener.follow('activity', syncFolderPage);

        // На Android при холодном старте ждём отрисовки стартовых рядов и бесшовно обновляем Главную
        const isAndroidBoot = Lampa.Platform && typeof Lampa.Platform.is === 'function' && Lampa.Platform.is('android');
        if (isAndroidBoot && !window.__stylish_menu_rebooted) {
            document.body.classList.add('stylish-boot-mask');
        }

        const finishBootMask = function () {
            document.body.classList.remove('stylish-boot-mask');
        };

        const rebootMainLikeMenu = function (attempt) {
            if (window.__stylish_menu_rebooted) {
                finishBootMask();
                return;
            }
            if (!isAndroidBoot || !Lampa.Activity || typeof Lampa.Activity.active !== 'function') {
                finishBootMask();
                return;
            }

            const active = Lampa.Activity.active();
            if (!active || active.component !== 'main') {
                finishBootMask();
                return;
            }

            const activityEl = active.activity && typeof active.activity.render === 'function' ? active.activity.render(true) : null;
            const linesCount = activityEl ? activityEl.querySelectorAll('.items-line').length : 0;

            if (linesCount === 0 && attempt < 5) {
                setTimeout(function () { rebootMainLikeMenu(attempt + 1); }, 300);
                return;
            }

            window.__stylish_menu_rebooted = true;
            if (typeof Lampa.Activity.out === 'function') Lampa.Activity.out();
            Lampa.Activity.push({
                url: '',
                title: Lampa.Lang.translate('title_main'),
                component: 'main',
                page: 1
            });
            setTimeout(finishBootMask, 120);
        };

        if (window.appready) {
            setTimeout(function () { rebootMainLikeMenu(0); }, 400);
        } else if (Lampa.Listener) {
            const onReady = function (e) {
                if (e && e.type === 'ready') {
                    Lampa.Listener.remove('app', onReady);
                    setTimeout(function () { rebootMainLikeMenu(0); }, 400);
                }
            };
            Lampa.Listener.follow('app', onReady);
        }
		
		if (!getSetting('stylish_bg_boxes', true)) {
			document.body.classList.add('hide-info-boxes');
		}
    }

    /* ================= ХЕЛПЕРЫ ================= */

    function getSetting(name, defaultValue) {
        const v = Lampa.Storage.field(name);
        return (v === undefined || v === null) ? defaultValue : v;
    }

    function isShotsRow(line, element) {
        if (!line && !element) return false;
        const title = String((element && (element.title || element.name)) || (line && line.title) || '').toLowerCase().trim();
        const comp = String((element && element.component) || (line && line.component) || '').toLowerCase().trim();
        return comp === 'shots' || title === 'shots' || title === 'шотс';
    }

    const VERTICAL_COMPONENTS = ['full', 'catalog', 'person', 'history', 'torrent', 'torrents',
        'torr', 'subscribe', 'releases', 'filter'];
    const VERTICAL_TITLE_HINTS = ['история', 'каталог', 'персоны', 'персона', 'торрент',
        'подписк', 'релиз', 'фильтр'];

    function isVerticalPage(object) {
        const comp = String(object.component || '').toLowerCase().trim();
        if (comp && VERTICAL_COMPONENTS.indexOf(comp) !== -1) return true;
        const title = String(object.title || object.name || '').toLowerCase().trim();
        if (!title) return false;
        for (let i = 0; i < VERTICAL_TITLE_HINTS.length; i++) {
            if (title.indexOf(VERTICAL_TITLE_HINTS[i]) !== -1) return true;
        }
        return false;
    }

    function shouldUseNewInterface(object) {
        if (!object) return false;
        if (object.component === 'full') return false;
        if (isVerticalPage(object)) return false;
		const isTv = Lampa.Platform && typeof Lampa.Platform.tv === 'function' ? Lampa.Platform.tv() : false;
		if (window.innerWidth > 0 && window.innerWidth < 480 && !isTv) return false;
        return true;
    }

    function ensureState(main) {
        if (main.__newInterfaceState) return main.__newInterfaceState;
        const state = createInterfaceState(main);
        main.__newInterfaceState = state;
        return state;
    }

    function isEpisodeItem(data) {
     if (!data || typeof data !== 'object') return false;
     if (data.media_type === 'episode') return true;
     if (data.show_id && typeof data.episode_number === 'number') return true;
     return false;
    }

	function prepareLineData(element) {
		if (!element || !Array.isArray(element.results)) return;
		element.results.forEach(function (item) {
			if (!item) return;
			if (item.still_path && (item.episode_number !== undefined || item.season_number !== undefined)) {
				if (!item.backdrop_path) item.backdrop_path = item.still_path;
			}
		});
		const comp = String(element.component || element.title || element.name || '').toLowerCase().trim();
		if (comp === 'bookmarks' || comp === 'favorite') return;
		Lampa.Utils.extendItemsParams(element.results, { style: { name: 'wide' } });
	}	

	function applyFolderBackdrops(item, data) {
		if (!item || typeof item.render !== 'function') return;
		const card = item.render(true);
		if (!card || !card.classList.contains('bookmarks-folder')) return;
		const imgs = card.querySelectorAll('.bookmarks-folder__body .card__img');
		if (!imgs.length) return;

		let list = null;
		const src = data || card.data || card.card_data || item.data || item.card_data || el_card_data(card);
		if (src) {
			if (Array.isArray(src) && src.length) list = src;
			else if (Array.isArray(src.items) && src.items.length) list = src.items;
			else if (Array.isArray(src.results) && src.results.length) list = src.results;
		}
		if (!list) return;
		for (let i = 0; i < imgs.length && i < list.length; i++) {
			if (i >= 3) {
				if (imgs[i].getAttribute('src')) imgs[i].removeAttribute('src');
				continue;
			}
			const it = list[i];
			const s = it && (it.backdrop_path || it.still_path);
			if (!s) continue;
			const src = Lampa.Api.img(s, 'w300');
			if (imgs[i].getAttribute('src') !== src) imgs[i].src = src;
		}
	}

    /* ================= СОСТОЯНИЕ ================= */

    function createInterfaceState(main) {
        const info = new InterfaceInfo();
        info.create();

        const state = {
            main,
            info,
            infoElement: null,
            backgroundTimer: null,
            backgroundLast: '',
            attached: false,
            lastData: null,
            lastUpdateTime: 0,
			
            slideshowNetwork: new Lampa.Reguest(),
            slideshowStartTimer: null,
            slideshowTimer: null,
            slideshowCache: {},
            slideshowImages: [],
            slideshowIndex: 0,
            slideshowCurrentId: null,

            attach() {
                if (this.attached) return;
                const container = main.render(true);
                if (!container) return;
                container.classList.add('new-interface');

                const infoNode = info.render(true);
                this.infoElement = infoNode;
                if (infoNode && infoNode.parentNode !== container) {
                    container.insertBefore(infoNode, container.firstChild || null);
                }
                if (main.scroll && typeof main.scroll.minus === 'function') {
                    main.scroll.minus(infoNode);
                }
                this.attached = true;			 

                this._isActive = true;
                this._activityListener = (e) => {
                    if (e.type !== 'start' || !this.infoElement) return;
                    const activeObj = Lampa.Activity && typeof Lampa.Activity.active === 'function' ? Lampa.Activity.active() : null;
                    const isCurrent = Boolean(
                        (e.object && e.object.activity === main.activity) ||
                        (activeObj && activeObj.activity === main.activity)
                    );
                    this._isActive = isCurrent;
                    this.infoElement.style.display = isCurrent ? '' : 'none';
                    if (!isCurrent) this.stopSlideshow();
                };
                Lampa.Listener.follow('activity', this._activityListener);

                this._refreshFn = () => {
                    if (this._isActive && this.lastData) {
                        this.update(this.lastData, true);
                    }
                };
                window.__stylish_refresh = this._refreshFn;

                if (this._isActive && this.lastData) this.update(this.lastData, true);
            },

            update(data, force) {
                if (!data || !this._isActive) return;
                const now = Date.now();
                const isSame = this.lastData && this.lastData.id === data.id;
                if (!force && isSame && now - this.lastUpdateTime < 150) return;
                this.lastUpdateTime = now;

                const isNewItem = !this.lastData || this.lastData.id !== data.id;
                this.lastData = data;

                info.update(data, force);

                if (force) {
                    this.backgroundLast = '';
                }

                const bgType = Lampa.Storage.get('background_type', 'complex');

                if (bgType === 'simple') {
                    clearTimeout(this.backgroundTimer);
                    this.stopSlideshow();
                    const nativeBg = Lampa.Utils && typeof Lampa.Utils.cardImgBackground === 'function'
                        ? Lampa.Utils.cardImgBackground(data)
                        : '';
                    if (nativeBg) this.setBackground(nativeBg);
                } else {
                    this.updateBackground(data, !!force);
                    if (isNewItem || force) {
                        this.stopSlideshow();
                        this.startSlideshow(data);
                    }
                }
            },

            updateBackground(data, immediate) {
                let imgPath = data && data.backdrop_path;
                if (!imgPath && data && data.still_path) imgPath = data.still_path;
                const path = imgPath ? Lampa.Api.img(imgPath, 'w1280') : '';
                if (!path || path === this.backgroundLast) return;
                clearTimeout(this.backgroundTimer);
                if (immediate) {
                    this.setBackground(path);
                } else {
                    this.backgroundTimer = setTimeout(() => {
                        this.setBackground(path);
                    }, 1000);
                }
            },

            setBackground(path) {
                if (!path || this.backgroundLast === path) return;
                this.backgroundLast = path;
                const preload = new Image();
                preload.onload = () => {
                    if (this.backgroundLast !== path) return;
                    if (Lampa.Background && typeof Lampa.Background.change === 'function') Lampa.Background.change(path);
                };
                preload.onerror = () => {
                    if (this.backgroundLast === path && Lampa.Background && typeof Lampa.Background.change === 'function') {
                        Lampa.Background.change(path);
                    }
                };
                preload.src = path;
            },

             startSlideshow(data) {
                this.slideshowImages = [];
                this.slideshowIndex = 0;
                this.slideshowCurrentId = null;

                if (!data || !data.id || isEpisodeItem(data)) return;
                this.slideshowCurrentId = data.id;
                if (!Lampa.TMDB || typeof Lampa.TMDB.api !== 'function' || typeof Lampa.TMDB.key !== 'function') return;

                const isTv = data.media_type === 'tv' || (!data.media_type && (data.first_air_date || data.number_of_seasons || (data.name && !data.title && !data.release_date)));
                const type = isTv ? 'tv' : 'movie';
                const url = Lampa.TMDB.api(
                    `${type}/${data.id}/images?api_key=${Lampa.TMDB.key()}`
                );

                const applyList = (list) => {
                    if (this.slideshowCurrentId !== data.id || !list.length) return;
                    if (this.slideshowTimer) clearInterval(this.slideshowTimer);
                    this.slideshowImages = list;
                    this.slideshowIndex = 0;
                    this.slideshowTimer = setInterval(() => {
                        if (!this.slideshowImages.length) return;
                        const next = this.slideshowImages[this.slideshowIndex % this.slideshowImages.length];
                        this.slideshowIndex++;
                        this.setBackground(Lampa.TMDB.image('t/p/w1280' + next));
                    }, 5000);
                };

                if (this.slideshowCache[url]) {
                    applyList(this.slideshowCache[url]);
                    return;
                }

                clearTimeout(this.slideshowStartTimer);
                this.slideshowStartTimer = setTimeout(() => {
                    if (this.slideshowCurrentId !== data.id) return;
                    this.slideshowNetwork.clear();
                    this.slideshowNetwork.timeout(5000);
                    this.slideshowNetwork.silent(url, (images) => {
                        const backdrops = (images && images.backdrops) ? images.backdrops : [];
                        const current = data.backdrop_path ? '/' + data.backdrop_path.replace(/^\//, '') : null;

                        const list = [];
                        const seen = {};
                        for (let i = 0; i < backdrops.length; i++) {
                            const img = backdrops[i];
                            if (!img || !img.file_path) continue;
                            const p = img.file_path;
                            if (p === current || seen[p]) continue;
                            seen[p] = 1;
                            list.push(p);
                        }

                        const cacheKeys = Object.keys(this.slideshowCache);
                        if (cacheKeys.length >= 40) delete this.slideshowCache[cacheKeys[0]];
                        this.slideshowCache[url] = list;
                        applyList(list);
                    });
                }, 1500);
            },

            stopSlideshow() {
                clearTimeout(this.slideshowStartTimer);
                this.slideshowStartTimer = null;
                if (this.slideshowTimer) {
                    clearInterval(this.slideshowTimer);
                    this.slideshowTimer = null;
                }
                this.slideshowImages = [];
                this.slideshowIndex = 0;
                this.slideshowCurrentId = null;
            },

            destroy() {
                clearTimeout(this.backgroundTimer);
                this.stopSlideshow();
                info.destroy();
                const container = main.render(true);
                if (container) container.classList.remove('new-interface');
                if (this.infoElement && this.infoElement.parentNode) {
                    this.infoElement.parentNode.removeChild(this.infoElement);
                }
                if (this._activityListener) {
                    Lampa.Listener.remove('activity', this._activityListener);
                    this._activityListener = null;
                }
                this.attached = false;
                this.lastData = null;
                if (window.__stylish_refresh === this._refreshFn) {
                    delete window.__stylish_refresh;
                }
            }
        };
        return state;
    }

    /* ================= КАРТОЧКИ ================= */

		let __focusLineEl = null;
		function setFocusLine(el) {
			if (!el || !el.closest) return;
			const line = el.closest('.items-line');
			if (!line || line === __focusLineEl) return;
			if (__focusLineEl && __focusLineEl.parentNode) __focusLineEl.classList.remove('__focus-line');
			line.classList.add('__focus-line');
			__focusLineEl = line;
		}

		function applyEpisodeClass(card) {
			if (!card) return;
			const el = typeof card.render === 'function' ? card.render(true) : null;
			if (!el) return;

			if (el.classList.contains('folder') ||
				el.classList.contains('register') || el.classList.contains('register-line')) {
				el.classList.remove('card--wide');
				return;
			}

			if (el.classList.contains('bookmarks-folder')) {
				el.classList.remove('episode-card');
				el.classList.add('card--wide');
				applyFolderBackdrops(card, card.data || el.card_data || null);
				return;
			}

			const data = card.data || el.card_data || null;
			
			if (data && data.media_type === 'person') return;

			if (isEpisodeItem(data)) {
				el.classList.add('episode-card');
			} else {
				el.classList.remove('episode-card');
				el.classList.add('card--wide');
			}
		}

	function updateCardTitle(card) {
		if (!card || typeof card.render !== 'function') return;
		const element = card.render(true);
		if (!element) return;
		if (!element.isConnected) {
			clearTimeout(card.__newInterfaceLabelTimer);
			card.__newInterfaceLabelTries = (card.__newInterfaceLabelTries || 0) + 1;
			if (card.__newInterfaceLabelTries > 40) return;
			card.__newInterfaceLabelTimer = setTimeout(() => updateCardTitle(card), 50);
			return;
		}
		card.__newInterfaceLabelTries = 0;

		if (element.classList.contains('register') || element.classList.contains('register-line')) {
			const seekReg = element.querySelector('.new-interface-card-title');
			if (seekReg && seekReg.parentNode) seekReg.parentNode.removeChild(seekReg);
			card.__newInterfaceLabel = null;
			return;
		}

		if (element.classList.contains('bookmarks-folder')) {
			const seekN = element.querySelector('.new-interface-card-title');
			if (seekN && seekN.parentNode) seekN.parentNode.removeChild(seekN);
			card.__newInterfaceLabel = null;
			return;
		}

		if (!element.classList.contains('card--wide') && !element.classList.contains('card-episode')) {
			const seekN = element.querySelector('.new-interface-card-title');
			if (seekN && seekN.parentNode) seekN.parentNode.removeChild(seekN);
			card.__newInterfaceLabel = null;
			return;
		}

        clearTimeout(card.__newInterfaceLabelTimer);
        const data = card.data || element.card_data;
        const rawTitle = data.title ||
            data.name ||
            data.original_title ||
            data.original_name ||
            data.heading ||
            data.label;
        const text = rawTitle ? String(rawTitle).trim() : '';
        const seek = element.querySelector('.new-interface-card-title');
        if (!text) {
            if (seek && seek.parentNode) seek.parentNode.removeChild(seek);
            card.__newInterfaceLabel = null;
            return;
        }
        let label = seek || card.__newInterfaceLabel;
        if (label && label.parentNode === element && label.textContent === text) return;
        if (!label) {
            label = document.createElement('div');
            label.className = 'new-interface-card-title';
        }
        label.textContent = text;
        if (!label.parentNode || label.parentNode !== element) {
            if (label.parentNode) label.parentNode.removeChild(label);
            element.appendChild(label);
        }
        card.__newInterfaceLabel = label;
		if (element.classList.contains('card-episode')) {
			const seekEmpty = element.querySelector('.new-interface-card-title');
			if (seekEmpty && seekEmpty.parentNode) seekEmpty.parentNode.removeChild(seekEmpty);
			card.__newInterfaceLabel = null;
			return;
		}
    }

    function decorateCard(state, card) {
		if (!card || card.__newInterfaceCard || typeof card.use !== 'function') return;
		card.__newInterfaceCard = true;

		const el0 = typeof card.render === 'function' ? card.render(true) : null;
		const isFolder = el0 && (el0.classList.contains('bookmarks-folder') || el0.classList.contains('folder') ||
			el0.classList.contains('register') || el0.classList.contains('register-line'));

		if (!isFolder) {
			card.params = card.params || {};
			card.params.style = card.params.style || {};
			if (!card.params.style.name) card.params.style.name = 'wide';
		}

        const getData = () => {
            const el = typeof card.render === 'function' ? card.render(true) : null;
            return card.data || (el && el.card_data) || null;
        };

        card.use({
            onFocus() {
				const d = getData();
				const el = typeof card.render === 'function' ? card.render(true) : null;
				if (el) setFocusLine(el);
				if (!d || state.lastData === d) return;
				setTimeout(() => state.update(d), 50);
			},
            onHover() {
                const d = getData();
                if (!d || state.lastData === d) return;
                state.update(d);
            },
            onTouch() {
                const d = getData();
                if (!d || state.lastData === d) return;
                state.update(d);
            },
            onVisible() {
                applyEpisodeClass(card);
                const el = typeof card.render === 'function' ? card.render(true) : null;
                if (el && el.isConnected) {
                    updateCardTitle(card);
                } else {
                    requestAnimationFrame(() => updateCardTitle(card));
                }
            },
            onUpdate() {
                applyEpisodeClass(card);
                updateCardTitle(card);
            },
            onDestroy() {
                clearTimeout(card.__newInterfaceLabelTimer);
                if (card.__newInterfaceLabel && card.__newInterfaceLabel.parentNode) {
                    card.__newInterfaceLabel.parentNode.removeChild(card.__newInterfaceLabel);
                }
                card.__newInterfaceLabel = null;
                delete card.__newInterfaceLabelTries;
                delete card.__newInterfaceCard;
            }
        });
        applyEpisodeClass(card);
        updateCardTitle(card);
    }

    function getCardData(card, element, index = 0) {
        if (card && card.data) return card.data;
        if (element && Array.isArray(element.results)) return element.results[index] || element.results[0];
        return null;
    }

    function getDomCardData(node) {
        if (!node) return null;
        let current = node && node.jquery ? node[0] : node;
        while (current && !current.card_data) current = current.parentNode;
        return current && current.card_data ? current.card_data : null;
    }

    function getFocusedCardData(line) {
        const container = line && typeof line.render === 'function' ? line.render(true) : null;
        if (!container || !container.querySelector) return null;
        const focus = container.querySelector('.card.focus') || container.querySelector('.selector.focus');
        return getDomCardData(focus);
    }

    function attachLineHandlers(main, line) {
		if (!line) return;

        const state = ensureState(main);
        const applyToCard = (card) => decorateCard(state, card);

        // Если строка уже обработана — только досинхронизируем карточки
        if (line.__newInterfaceLine) return;
        line.__newInterfaceLine = true;
        let moTimer = null;
        let syncTimer = null;
        let toggleTimer = null;

        const syncDomTitles = () => {
            const lineEl = typeof line.render === 'function' ? line.render(true) : null;
            if (!lineEl || !lineEl.querySelectorAll) return;
            const cards = lineEl.querySelectorAll('.card.card--wide');
            for (let i = 0; i < cards.length; i++) {
                const el = cards[i];
                if (el.classList.contains('bookmarks-folder') ||
                    el.classList.contains('card-episode') ||
                    el.classList.contains('register') ||
                    el.classList.contains('register-line')) continue;
                const data = el.card_data || (el.querySelector('.card__view') && el.querySelector('.card__view').card_data);
                if (!data) continue;
                const rawTitle = data.title || data.name || data.original_title || data.original_name || data.heading || data.label;
                const text = rawTitle ? String(rawTitle).trim() : '';
                if (!text) continue;
                let label = el.querySelector('.new-interface-card-title');
                if (!label) {
                    label = document.createElement('div');
                    label.className = 'new-interface-card-title';
                    el.appendChild(label);
                }
                if (label.textContent !== text) label.textContent = text;
            }
        };

        line.use({
            onInstance(card) { applyToCard(card); },
            onActive(card, itemData) {
                const current = getCardData(card, itemData);
                if (!current || state.lastData === current) return;
                state.update(current);
            },
            onToggle() {
                clearTimeout(toggleTimer);
                toggleTimer = setTimeout(() => {
                    const domData = getFocusedCardData(line);
                    if (domData) state.update(domData);
                    if (line.__newInterfaceDirty) {
                        line.__newInterfaceDirty = false;
                        syncDomTitles();
                    }
                }, 40);
            },
            onDestroy() {
                clearTimeout(moTimer);
                clearTimeout(syncTimer);
                clearTimeout(toggleTimer);
                if (line.__newInterfaceObserver) {
                    line.__newInterfaceObserver.disconnect();
                    delete line.__newInterfaceObserver;
                }
                delete line.__newInterfaceLine;
            }
        });

        if (Array.isArray(line.items) && line.items.length) line.items.forEach(applyToCard);
        syncTimer = setTimeout(() => {
            if (Array.isArray(line.items) && line.items.length) {
                line.items.forEach((card) => {
                    applyToCard(card);
                    updateCardTitle(card);
                });
            }
            syncDomTitles();
        }, 150);

        const lineEl = typeof line.render === 'function' ? line.render(true) : null;
        if (lineEl && typeof MutationObserver !== 'undefined') {
            line.__newInterfaceObserver = new MutationObserver((mutations) => {
                for (let i = 0; i < mutations.length; i++) {
                    const added = mutations[i].addedNodes;
                    if (!added || !added.length) continue;
                    for (let j = 0; j < added.length; j++) {
                        const n = added[j];
                        if (n && n.nodeType === 1 && !n.classList.contains('new-interface-card-title')) {
                            if (n.classList.contains('card') || n.classList.contains('card-episode') || (n.querySelector && n.querySelector('.card, .card-episode'))) {
                                line.__newInterfaceDirty = true;
                                clearTimeout(moTimer);
                                moTimer = setTimeout(syncDomTitles, 150);
                                return;
                            }
                        }
                    }
                }
            });
            line.__newInterfaceObserver.observe(lineEl, { childList: true, subtree: true });
        }
        if (line.last) {
            const lastData = getDomCardData(line.last);
            if (lastData) state.update(lastData);
        }
    }

    function wrap(target, method, handler) {
        if (!target) return;
        const original = typeof target[method] === 'function' ? target[method] : null;
        if (original && original.__wrapped) return;
        const wrapped = function (...args) {
            return handler.call(this, original, args);
        };
        wrapped.__wrapped = true;
        target[method] = wrapped;
    }

    /* ================= НАСТРОЙКИ ================= */

    function registerSettings() {
        if (window.__stylish_settings_registered) return;
        window.__stylish_settings_registered = true;

        Lampa.SettingsApi.addComponent({
            component: 'stylish_interface',
            name: 'Стильный Интерфейс',
            icon: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path fill="currentColor" d="M12 2l2.4 7.4H22l-6.2 4.5 2.4 7.4L12 16.8l-6.2 4.5 2.4-7.4L2 9.4h7.6z"/></svg>'
        });

        const params = [
            { name: 'stylish_show_pg',      label: 'Возрастное ограничение', desc: 'Показывать на фоне выделенной карточки' },
            { name: 'stylish_show_runtime', label: 'Время',                 desc: 'Показывать на фоне выделенной карточки' },
            { name: 'stylish_show_rating',  label: 'Рейтинг',               desc: 'Показывать на фоне выделенной карточки' },
            { name: 'stylish_show_genres',  label: 'Жанры',                 desc: 'Показывать на фоне выделенной карточки' },
            { name: 'stylish_show_year',    label: 'Год',                   desc: 'Показывать на фоне выделенной карточки' },
            { name: 'stylish_show_country', label: 'Страна',                desc: 'Показывать на фоне выделенной карточки' },
            { name: SHOTS_KEY,              label: 'Shots',                 desc: 'Показывать блок Shots на главной странице' },
            { name: DESC_KEY,               label: 'Описание',              desc: 'Показывать описание на фоне выделенной карточки' },
			{ name: 'stylish_bg_boxes',	 label: 'Полупрозрачные контейнеры', desc: 'Показывать подложку под описанием и метаданными на фоне' }
        ];

        params.forEach(function (p) {
            Lampa.SettingsApi.addParam({
                component: 'stylish_interface',
                param: { name: p.name, type: 'trigger', default: true },
                field: { name: p.label, description: p.desc },
                onChange: function () {
					if (Lampa.Storage.get('stylish_bg_boxes', true)) {
					document.body.classList.remove('hide-info-boxes');
					} else {
						document.body.classList.add('hide-info-boxes');
					}
					if (window.__stylish_refresh) window.__stylish_refresh();
				}
            });
        });
    }

    /* ================= СТИЛИ ================= */

    function addStyleV3() {
        if (addStyleV3.added) return;
        addStyleV3.added = true;
        Lampa.Template.add('new_interface_style_v3', `<style>
		
        body.stylish-boot-mask .new-interface {
            opacity: 0 !important;
        }
        .new-interface {
            position: relative;
            z-index: 10;
            transition: opacity 0.25s ease;
        }
        .new-interface .items-line,
        .new-interface .scroll { position: relative; z-index: 2; }

        /* Слой градиента «Чёрного стиля» — поверх родного фона/слайдшоу (z-index: 0-1), но ниже контента и меню (z-index: 10+) */
        body.black--style::after {
            content: '';
            position: fixed;
            top: 0;
            left: 0;
            width: 100vw;
            height: 100vh;
            z-index: 2;
            pointer-events: none;
            background: linear-gradient(90deg, rgba(0, 0, 0, 0.9) 0%, rgba(0, 0, 0, 0.5) 45%, rgba(0, 0, 0, 0) 80%),
                        linear-gradient(0deg, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0) 45%);
        }
        body.light--version::after {
            display: none !important;
        }
		.new-interface .card.card--wide:not(.register):not(.register-line),
		.new-interface .card-episode {
			width: 18.3em;
			padding-bottom: 1.9em;
			margin-bottom: 0;
		}

		.new-interface .card.card--wide:not(.card-episode):not(.bookmarks-folder) .card__title,
		.new-interface .card.card--wide:not(.card-episode):not(.bookmarks-folder) .card__age,
		.new-interface .card.card--wide:not(.card-episode):not(.bookmarks-folder) .card__type,
		.new-interface .card.card--wide:not(.card-episode):not(.bookmarks-folder) .card__head,
		.new-interface .card.card--wide:not(.card-episode):not(.bookmarks-folder) .card__top {
			display: none !important;
		}


        .new-interface-info {
            position: relative;
            z-index: 2;
            padding: 1.5em;
            height: calc(100vh - 25.5em);
            min-height: 15em;
            max-height: 25em;
            margin-bottom: 0;
            display: flex;
            flex-direction: column;
            justify-content: space-between;
            box-sizing: border-box;
            pointer-events: none;
        }
		
        .new-interface .items-line__head .full-person__photo,
        .new-interface .items-line__title .full-person__photo {
            display: none !important;
            background: none !important;
            background-color: transparent !important;
        }

        .new-interface-info__body {
            width: 100%;
            height: 100%;
            display: flex;
            align-items: flex-end;
            justify-content: space-between;
            gap: 1.5em;
            position: relative;
        }

        /* Скрываем дублирующее название и описание внутри широких карточек */
        .new-interface .card__description,
        .new-interface .card__promo,
        .new-interface .card__promo-title,
        .new-interface .card__promo-text {
            display: none !important;
        }

        /* Верхний правый угол фона: описание выделенного фильма */
        .new-interface-info__head {
            position: absolute;
            top: 1.5em;
            right: 1.5em;
            width: 45%;
            max-width: 38em;
            height: auto !important;
            min-height: 1em;
            display: flex !important;
            justify-content: flex-end;
            z-index: 2;
            pointer-events: none;
        }

        /* Левая нижняя колонка: жанры -> название -> год/страна */
        .new-interface-info__left-bottom {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            gap: 0.35em;
            max-width: 70%;
            min-width: 0;
        }
        .new-interface-info__meta-top { order: 1; }
        .new-interface-info__title    { order: 2; }
        .new-interface-info__genres   { order: 3; }

        /* Правая нижняя строка/колонка */
        .new-interface-info__right-bottom {
            display: flex;
            flex-direction: column;
            align-items: flex-end;
            justify-content: flex-end;
            gap: 0.45em;
            font-size: 0.95em;
            color: rgba(255, 255, 255, 0.85);
			text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
            white-space: nowrap;
            flex-shrink: 0;
        }
        .new-interface-info__right-bottom--boxed {
            background: rgba(0, 0, 0, 0.38);
            padding: 0.7em 1.6em;
            border-radius: 20px;
            box-sizing: border-box;
        }
        .new-interface-info__right-row {
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 0.6em;
        }
        .new-interface-info__right-meta {
            font-size: 1em;
            color: rgba(255, 255, 255, 0.75);
            display: flex;
            align-items: center;
            justify-content: flex-end;
            gap: 0.4em;
        }
        .new-interface-info__right-genres {
            font-size: 0.95em;
            color: rgba(255, 255, 255, 0.8);
            text-align: right;
        }
		
        /* Описание — строго 3 строки, нижний отступ всегда от нижней строки текста */
        .new-interface-info__description {
            font-size: 1em;
            font-weight: 300;
            line-height: 1.45;
            color: #fff !important;
            text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
            overflow: hidden;
            text-overflow: ellipsis;
            display: -webkit-box !important;
            -webkit-line-clamp: 3;
            line-clamp: 3;
            -webkit-box-orient: vertical;
            height: auto !important;
            max-height: none !important;
            text-align: right;
            width: fit-content;
            max-width: 100%;
            background: rgba(0, 0, 0, 0.38);
            padding: 1.05em 1.6em 1.15em 1.6em;
            border-radius: 20px;
            box-sizing: content-box;
        }
        .new-interface-info__description:empty { display: none !important; }

        /* Название / Лого */
        .new-interface-info__title {
            font-size: 3.2em;
            font-weight: 600;
            line-height: 1.1;
            color: #fff;
            text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            max-width: 100%;
            margin-top: 0.18em;
        }
        .new-interface-info__title img {
            max-height: 1.8em;
            max-width: 100%;
            margin-top: 0.12em;
            margin-bottom: 0.1em;
            display: block;
        }

        /* Год • Страна */
        .new-interface-info__meta-top {
            font-size: 0.95em;
            color: rgba(255, 255, 255, 0.75);
            text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
            display: flex;
            align-items: center;
            gap: 0.4em;
        }

        /* Жанры */
        .new-interface-info__genres {
            font-size: 0.9em;
            color: rgba(255, 255, 255, 0.8);
            text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
            margin-top: 0.2em;
        }

        /* Разделители */
        .new-interface-info__split {
            margin: 0 0.4em;
            font-size: 0.6em;
            color: rgba(255, 255, 255, 0.45);
            display: inline-block;
            vertical-align: middle;
        }

        /* Рейтинг */
        .new-interface-info__rate {
            display: inline-flex;
            align-items: baseline;
            gap: 0.2em;
        }
        .new-interface-info__rate > div:first-child {
            color: #fff;
            font-weight: 600;
            text-shadow: 0 2px 6px rgba(0, 0, 0, 0.9);
        }
        .new-interface-info__rate > div:last-child {
            color: rgba(255, 255, 255, 0.55);
            font-size: 0.8em;
        }

        .new-interface-card-title {
            position: relative !important;
            left: auto !important;
            right: auto !important;
            bottom: auto !important;
            margin-top: 0.55em !important;
            font-size: 1.05em;
            line-height: 1.25em;
            height: 1.25em;
            font-weight: 500;
            color: #fff;
            display: block;
            text-align: left;
            max-width: 100%;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            pointer-events: none;
        }
        body.light--version .new-interface-card-title { color: #111; }

        /* Светлая тема — инвертированная тень */
        body.light--version .new-interface-info__description,
        body.light--version .new-interface-info__title,
        body.light--version .new-interface-info__meta-top,
        body.light--version .new-interface-info__genres,
        body.light--version .new-interface-info__right-bottom,
        body.light--version .new-interface-info__right-meta,
        body.light--version .new-interface-info__right-genres {
            color: #111;
            text-shadow: 0 1px 6px rgba(255, 255, 255, 0.9), 0 0 2px rgba(255, 255, 255, 0.8);
        }
        body.light--version .new-interface-info__rate > div:first-child {
            color: #111;
            text-shadow: 0 1px 4px rgba(255, 255, 255, 0.9);
        }
        body.light--version .new-interface-info__rate > div:last-child {
            color: rgba(0, 0, 0, 0.55);
        }

        /* Приоритет другому плагину кнопок на странице фильма (Android) */
        .full-start-new__buttons .full-start__button.selector.focus,
        .full-start-new__buttons .full-start__button.selector:hover {
            opacity: 1 !important;
            visibility: visible !important;
            transform: none !important;
        }

        /* Увеличенная высота 2-й строки и отступ от года только на Android */
        body.is-android-device .card:not(.card--wide):not(.bookmarks-folder) {
            padding-bottom: 0.7em !important;
		}

		/* Межрядный отступ: чтобы названия рядов и карточки нижних рядов не наезжали */
		.new-interface .items-line {
			position: relative;
			z-index: 1;
			padding-bottom: 2.5em;
		}

		/* Папка закладок в стиле wide-карточек */
		.new-interface .card.bookmarks-folder {
			width: 18.3em;
			padding-bottom: 0;
			background: transparent !important;
			box-sizing: border-box;
		}
		.new-interface .card.bookmarks-folder .card__view {
			position: relative;
			width: 100%;
			padding-bottom: calc(56.25% + 1.9em);
			background: transparent !important;
			border-radius: 12px;
			overflow: hidden;
		}
		.new-interface .card.bookmarks-folder .bookmarks-folder__layer {
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			bottom: 0;
			background: transparent !important;
		}
		.new-interface .card.bookmarks-folder .bookmarks-folder__head {
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			display: flex;
			align-items: center;
			justify-content: space-between;
			gap: 0.5em;
			padding: 0.55em 0.55em 0;
			z-index: 9;
		}
		.new-interface .card.bookmarks-folder .bookmarks-folder__title {
			background: rgba(0, 0, 0, 0.65);
			border-radius: 0.6em;
			padding: 0.45em 0.7em;
			color: #fff;
			font-size: 1.05em;
			font-weight: 500;
			line-height: 1.2;
			min-width: 0;
			overflow: hidden;
			text-overflow: ellipsis;
			white-space: nowrap;
		}
		.new-interface .card.bookmarks-folder .bookmarks-folder__num {
			background: rgba(0, 0, 0, 0.65);
			border-radius: 0.6em;
			padding: 0.5em 0.7em;
			color: rgba(255, 255, 255, 0.85);
			font-size: 0.95em;
			line-height: 1.2;
			flex-shrink: 0;
		}
		.new-interface .card.bookmarks-folder .bookmarks-folder__body {
			position: absolute;
			top: 0;
			left: 0;
			right: 0;
			bottom: 0;
			background: transparent !important;
			z-index: 5;
		}
		.new-interface .card.bookmarks-folder .card__img {
			position: absolute;
			top: 0;
			left: 0;
			width: 100%;
			object-fit: cover;
			border-radius: 12px 12px 0 0;
		}
		.new-interface .card.bookmarks-folder .card__img.i-0 {
			height: calc(100% - 1.9em);
			z-index: 5;
			border-radius: 12px 12px 10px 10px;
		}
		.new-interface .card.bookmarks-folder .card__img.i-1 {
			height: calc(100% - 0.95em);
			z-index: 4;
			border-radius: 12px 12px 10px 10px;
		}
		.new-interface .card.bookmarks-folder .card__img.i-2 {
			height: 100%;
			z-index: 3;
			border-radius: 12px 12px 0 0;
		}
		.new-interface .card.bookmarks-folder .card__img:nth-child(n+4) {
			display: none;
		}

		/* Карточка в фокусе — выше соседей внутри строки */
		.new-interface .items-line .card.focus,
		.new-interface .items-line .card.selector.focus,
		.new-interface .items-line .card.card--wide.focus,
		.new-interface .items-line .card-episode.focus {
			z-index: 5;
		}
		
		/* Базовое состояние: плавный возврат, рост карточки от нижнего края */
		.new-interface .card,
		.new-interface .card-episode {
			transform-origin: 50% 100%;
			transition: transform 0.25s ease-out;
		}

		@keyframes stylish-card-jump {
			0%   { transform: translateY(0)     scale(1);     }
			35%  { transform: translateY(-13px) scale(1.06);  }
			60%  { transform: translateY(-5px)  scale(1.01);  }
			80%  { transform: translateY(-10px) scale(1.035); }
			100% { transform: translateY(-8px)  scale(1.03);  }
		}

		/* Тень фокуса — статичная, работает всегда */
		.new-interface .card.focus,
		.new-interface .card.selector.focus,
		.new-interface .card-episode.focus,
		.new-interface .card:hover {
			box-shadow: 0 10px 20px rgba(0, 0, 0, 0.5) !important;
		}

		/* Прыжок — только при включённой продвинутой анимации, папки — отдельно */
		body.advanced--animation .new-interface .card:not(.bookmarks-folder).focus,
		body.advanced--animation .new-interface .card:not(.bookmarks-folder).selector.focus,
		body.advanced--animation .new-interface .card-episode.focus,
		body.advanced--animation .new-interface .card:not(.bookmarks-folder):hover {
			animation: stylish-card-jump 0.45s ease-in-out both;
		}
		body.advanced--animation:not(.stylish-folders-page) .new-interface .card.bookmarks-folder.focus,
		body.advanced--animation:not(.stylish-folders-page) .new-interface .card.bookmarks-folder:hover {
			animation: stylish-card-jump 0.45s ease-in-out both;
		}

		/* Уважаем системное отключение анимаций в Лампе */
		body.no--animation .new-interface .card.focus,
		body.no--animation .new-interface .card-episode.focus,
		body.no--animation .new-interface .card:hover {
			animation: none !important;
			transform: none !important;
		}

		/* Папка в фокусе (Избранное): корешок сзади, шторка с надписью спереди */
		body.stylish-folders-page .new-interface .card.bookmarks-folder .card__view {
			overflow: visible;
			z-index: 1;
		}
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__body {
			border-radius: 12px;
			overflow: hidden;
		}
		/* Корешок — тёмный слой позади тела, с запасом высоты вниз (отскок не оголяет фон) */
		body.stylish-folders-page .new-interface .card.bookmarks-folder .card__view::before {
			content: '';
			position: absolute;
			top: 0;
			left: 0.3em;
			right: 0.3em;
			height: 3em;
			background: #1b1b1f;
			border-radius: 10px 10px 0 0;
			z-index: 0;
			transform: translateY(0);
			transition: transform 0.45s cubic-bezier(0.34, 1.35, 0.64, 1);
		}
		/* Название и число съезжают вверх — на выехавший корешок (только transform, без layout) */
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__title,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__title,
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__num,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__num {
			position: absolute;
			top: 0;
			transform: translateY(-2.4em);
			z-index: 8;
		}

		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__title,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__title {
			left: 0.55em;
			right: auto;
		}

		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__num,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__num {
			right: 0.55em;
			left: auto;
		}
		/* Шторка — передний слой, выезжает вместе с надписью КОЛЛЕКЦИЯ */
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__body::after {
			content: 'КОЛЛЕКЦИЯ';
			position: absolute;
			top: calc(50% - 0.95em);
			left: 0;
			right: 0;
			bottom: 0;
			background: #242428;
			border-radius: 0 0 12px 12px;
			display: flex;
			align-items: center;
			justify-content: center;
			color: rgba(255, 255, 255, 0.75);
			font-size: 0.9em;
			font-weight: 600;
			letter-spacing: 0.25em;
			text-indent: 0.25em;
			transform: translateY(102%);
			transition: transform 0.45s cubic-bezier(0.34, 1.15, 0.64, 1);
			will-change: transform;
			z-index: 7;
			visibility: hidden;
		}
		/* Плашки-контейнеры под названием и числом гаснут с затуханием, сам текст остаются видимыми */
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__title,
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__num {
			position: relative;
			top: 0;
			background: transparent !important;
			box-shadow: none !important;
			border: none !important;
			transform: translateY(0);
			transition: transform 0.45s cubic-bezier(0.34, 1.35, 0.64, 1), background-color 0.35s ease;
		}
		/* Псевдоэлементы-подложки под текстом, которые исчезают в фокусе */
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__title::before,
		body.stylish-folders-page .new-interface .card.bookmarks-folder .bookmarks-folder__num::before {
			content: '';
			position: absolute;
			inset: -0.15em -0.35em;
			background: rgba(0, 0, 0, 0.35);
			border-radius: 0.35em;
			z-index: -1;
			transition: opacity 0.35s ease;
		}
		/* Корешок выезжает над папкой, оставаясь подцепленным за её край */
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .card__view::before,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .card__view::before {
			transform: translateY(calc(-100% + 0.6em));
			will-change: transform;
		}
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__body::after,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__body::after {
			transform: translateY(0);
			visibility: visible;
			will-change: transform;
		}
		/* Подложки под названием и числом исчезают, текст остаётся */
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__title::before,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__title::before,
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .bookmarks-folder__num::before,
		body.stylish-folders-page .new-interface .card.bookmarks-folder:hover .bookmarks-folder__num::before {
			opacity: 0;
		}
		/* Рамка Лампы на папках в фокусе скрыта */
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus,
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .card__view {
			box-shadow: none !important;
			outline: none !important;
			border: none !important;
		}
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus::after,
		body.stylish-folders-page .new-interface .card.bookmarks-folder.focus .card__view::after {
			content: none !important;
		}
		body.no--animation .new-interface .card.bookmarks-folder .card__view::before,
		body.no--animation .new-interface .card.bookmarks-folder .bookmarks-folder__body::after,
		body.no--animation .new-interface .card.bookmarks-folder .bookmarks-folder__title,
		body.no--animation .new-interface .card.bookmarks-folder .bookmarks-folder__num,
		body.no--animation .new-interface .card.bookmarks-folder .bookmarks-folder__title::before,
		body.no--animation .new-interface .card.bookmarks-folder .bookmarks-folder__num::before {
			transition: none !important;
		}

		/* Строка с фокусом: выше соседних строк + расцепление только у неё */
		.new-interface .__focus-line {
			z-index: 50;
		}
		.new-interface .__focus-line .items-line__body,
		.new-interface .__focus-line .scroll,
		.new-interface .__focus-line .scroll__body {
			overflow: visible !important;
		}
		
		/* Скрываем постер и фон под эпизодами, оставляя название и год */
		.new-interface .card-episode__footer .card__imgbox {
			display: none !important;
		}

		/* Если фон задан через background у footer — убираем */
		.new-interface .card-episode__footer {
			background: transparent !important;
			height: auto !important;
			min-height: 0 !important;
			padding-bottom: 0 !important;
		}
		
		body.hide-info-boxes .new-interface-info__description,
		body.hide-info-boxes .new-interface-info__right-bottom--boxed {
			background: transparent !important;
			padding-left: 0 !important;
			padding-right: 0 !important;
			border-radius: 0 !important;
		}
		
		.new-interface .card-episode .card-episode__footer .card__age {
			display: none !important;
		}
		
	</style>`);

        $('body').append(Lampa.Template.get('new_interface_style_v3', {}, true));
}

    /* ================= INFO PANEL ================= */

    class InterfaceInfo {
        constructor() {
            this.html = null;
            this.timer = null;
            this.network = new Lampa.Reguest();
            this.loaded = {};
            this.currentUrl = null;
            this._lastDrawnUrl = null;
            this._lastId = null;
        }
        create() {
            if (this.html) return;
            this.html = $(`<div class="new-interface-info">
                <div class="new-interface-info__head">
                    <div class="new-interface-info__description"></div>
                </div>
                <div class="new-interface-info__body">
                    <div class="new-interface-info__left-bottom">
                        <div class="new-interface-info__meta-top"></div>
                        <div class="new-interface-info__title"></div>
                        <div class="new-interface-info__genres"></div>
                    </div>
                    <div class="new-interface-info__right-bottom"></div>
                </div>
            </div>`);
            this.els = {
                desc: this.html.find('.new-interface-info__description'),
                title: this.html.find('.new-interface-info__title'),
                meta: this.html.find('.new-interface-info__meta-top'),
                genres: this.html.find('.new-interface-info__genres'),
                right: this.html.find('.new-interface-info__right-bottom')
            };
        }
        render(js) {
            if (!this.html) this.create();
            return js ? this.html[0] : this.html;
        }

        clear() {
            clearTimeout(this.timer);
            if (!this.html) return;
            this.els.desc.empty();
            this.els.title.empty();
            this.els.meta.empty();
            this.els.genres.empty();
            this.els.right.removeClass('new-interface-info__right-bottom--boxed').empty();
        }
        update(data, force) {
            if (!data) return;
            if (!this.html) this.create();
            const sameItem = this._lastId === data.id;
            this._lastId = data.id;
            if (!sameItem || force) {
                this.currentUrl = null;
                this._lastDrawnUrl = null;
                this.clear();
            }

            const title = data.title || data.name || data.original_title || data.original_name || '';
            if (title) this.els.title.text(title);

            const showDesc = getSetting(DESC_KEY, true) !== false;
            if (showDesc && !isEpisodeItem(data)) {
                const overview = (data.overview || '').trim();
                if (overview && overview !== 'Без описания' && overview !== Lampa.Lang.translate('nofind_movie')) {
                    const short = this.truncateDescription(overview);
                    if (this.els.desc.text() !== short) this.els.desc.text(short);
                }
            }
            this.load(data);
        }
        truncateDescription(text, maxChars = 165) {
            if (!text) return '';
            if (text.length <= maxChars) return text;
            let cut = text.slice(0, maxChars);
            const lastSpace = cut.lastIndexOf(' ');
            if (lastSpace > maxChars * 0.6) cut = cut.slice(0, lastSpace);
            cut = cut.replace(/[\s,.;:!?-]+$/, '');
            return cut ? cut + '…' : text.slice(0, maxChars - 1) + '…';
        }
        load(data) {
            if (!data || !data.id) return;
            if (isEpisodeItem(data)) return;
            if (!Lampa.TMDB || typeof Lampa.TMDB.api !== 'function' || typeof Lampa.TMDB.key !== 'function') return;
            const isTv = data.media_type === 'tv' || (!data.media_type && (data.first_air_date || data.number_of_seasons || (data.name && !data.title && !data.release_date)));
            const type = isTv ? 'tv' : 'movie';
            const language = Lampa.Storage.get('language');
            const url = Lampa.TMDB.api(`${type}/${data.id}?api_key=${Lampa.TMDB.key()}&append_to_response=content_ratings,release_dates,images&language=${language}`);
            this.currentUrl = url;
            if (this.loaded[url]) {
                if (this._lastDrawnUrl === url) return;
                this.draw(this.loaded[url]);
                return;
            }
            clearTimeout(this.timer);
            this.timer = setTimeout(() => {
                this.network.timeout(5000);
                this.network.silent(url, (movie) => {
                    const loadedKeys = Object.keys(this.loaded);
                    if (loadedKeys.length >= 40) delete this.loaded[loadedKeys[0]];
                    this.loaded[url] = movie;
                    if (this.currentUrl === url) this.draw(movie);
                });
            }, 300);
        }
        draw(movie) {
            if (!movie || !this.html) return;
            this._lastDrawnUrl = this.currentUrl;
            const sources = Lampa.Api && Lampa.Api.sources && Lampa.Api.sources.tmdb ? Lampa.Api.sources.tmdb : null;
            const create = ((movie.release_date || movie.first_air_date || '0000') + '').slice(0, 4);
            const vote = parseFloat((movie.vote_average || 0) + '').toFixed(1);
            const countries = sources && typeof sources.parseCountries === 'function' ? sources.parseCountries(movie) : [];
            const pg = sources && typeof sources.parsePG === 'function' ? sources.parsePG(movie) : '';

            const showYear = getSetting('stylish_show_year', true);
            const showCountry = getSetting('stylish_show_country', true);
            const showRuntime = getSetting('stylish_show_runtime', true);
            const showRating = getSetting('stylish_show_rating', true);
            const showPg = getSetting('stylish_show_pg', true);
            const showGenres = getSetting('stylish_show_genres', true);

            // Левая нижняя колонка: жанры (снизу), название (над), год • страна (сверху)
            const moveMetaRight = !showPg && !showRuntime && !showRating;

            const cap = (Lampa.Utils && typeof Lampa.Utils.capitalizeFirstLetter === 'function')
                ? Lampa.Utils.capitalizeFirstLetter
                : (s) => s;
            const genresText = (showGenres && Array.isArray(movie.genres) && movie.genres.length)
                ? movie.genres.map((i) => cap(i.name)).join(', ')
                : '';

            const metaParts = [];
            if (showYear && create !== '0000') metaParts.push(create);
            if (showCountry && countries && countries.length) metaParts.push(countries.join(', '));
            const metaHtml = metaParts.length ? metaParts.join('<span class="new-interface-info__split">&#9679;</span>') : '';

            const rightBottomEl = this.els.right;
            rightBottomEl.removeClass('new-interface-info__right-bottom--boxed');

            if (moveMetaRight) {
                const rightStack = [];
                if (metaHtml) rightStack.push(`<div class="new-interface-info__right-meta">${metaHtml}</div>`);
                if (genresText) rightStack.push(`<div class="new-interface-info__right-genres">${genresText}</div>`);
                if (rightStack.length) {
                    rightBottomEl.addClass('new-interface-info__right-bottom--boxed').html(rightStack.join(''));
                }
            } else {
                if (genresText) {
                    this.els.genres.text(genresText);
                }
                if (metaHtml) {
                    this.els.meta.html(metaHtml);
                }

                // Правая нижняя строка: длительность • PG • рейтинг
                const rightParts = [];
                if (showRuntime && movie.runtime && Lampa.Utils && typeof Lampa.Utils.secondsToTime === 'function') {
                    rightParts.push({ html: Lampa.Utils.secondsToTime(movie.runtime * 60, true), isRate: false });
                }
                if (showPg && pg) {
                    rightParts.push({ html: pg, isRate: false });
                }
                if (showRating && vote > 0) {
                    rightParts.push({
                        html: `<div class="new-interface-info__rate"><div>${vote}</div><div>TMDB</div></div>`,
                        isRate: true
                    });
                }

                if (rightParts.length) {
                    const html = rightParts.map(function (part, index) {
                        if (index === 0) return part.html;
                        return '<span class="new-interface-info__split">&#9679;</span>' + part.html;
                    }).join('');
                    rightBottomEl.addClass('new-interface-info__right-bottom--boxed').html(`<div class="new-interface-info__right-row">${html}</div>`);
                }
            }

            const showDesc = getSetting(DESC_KEY, true) !== false;
            if (showDesc && movie.overview && !this.els.desc.text()) {
                const overview = String(movie.overview).trim();
                if (overview && overview !== 'Без описания' && overview !== Lampa.Lang.translate('nofind_movie')) {
                    this.els.desc.text(this.truncateDescription(overview));
                }
            }

            // Логотип заменяет текстовое название
            if (movie.images && movie.images.logos && movie.images.logos.length > 0) {
                const logoPath = movie.images.logos[0] && movie.images.logos[0].file_path;
                if (logoPath) {
                    const cleanPath = logoPath.replace(/^\/+/, '').replace(/\.[^.]+$/, '.png');
                    this.els.title.html(
                        '<img src="' + Lampa.TMDB.image('t/p/w500/' + cleanPath) + '" />'
                    );
                }
            }
        }
        destroy() {
            clearTimeout(this.timer);
            this.network.clear();
            this.loaded = {};
            this.currentUrl = null;
			this.els = null;
            if (this.html) { this.html.remove(); this.html = null; }
        }
    }

    /* ================= ЗАПУСК ================= */

    if (Lampa.Maker && Lampa.Maker.map) {
        startPluginV3();
    }
})();

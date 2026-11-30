(function () {
    'use strict';

    console.warn('=== [CDN PLUGIN] ЗАГРУЗКА НОВОЙ ВЕРСИИ v2 ===');

    if (window.lordfilm_online_loaded) {
        console.warn('=== [CDN PLUGIN] ДУБЛИКАТ ЗАГРУЗКИ ПРОПУЩЕН ===');
        return;
    }
    window.lordfilm_online_loaded = true;

    var Storage = Lampa.Storage;
    var Noty = Lampa.Noty;

    var KEY_BTN = 'lordfilm_button';        // кнопка на карточке
    var KEY_QUALITY = 'lordfilm_quality';   // предпочитаемое качество
    var KEY_SOURCE = 'lordfilm_source';     // выбранный источник (lordfilm / anixart)

    var PLAPI = 'https://' + 'plapi.' + 'cdnvideohub.com' + '/api/v1';
    var ANILIBRIA_API = 'https://' + 'api.anilibria.app' + '/api/v1';
    var PUB_LORDFILM = 157;                 // publisher id LordFilm
    var PUB_ANIXART = 1103;                 // publisher id Anixart
    var PUB = PUB_LORDFILM;
    var MIRROR = 'https://' + 'lordfilm-baza.info';
    var ANIXART_MIRROR = 'https://' + 'anixart.site';

    function ensureTemplates() {
        Lampa.Template.add('cdn_mod_item',
            '<div class="online selector">' +
            '  <div class="online__body">' +
            '    <div style="position: absolute;left: 0;top: -0.3em;width: 2.4em;height: 2.4em">' +
            '      <svg style="height: 2.4em; width: 2.4em;" viewBox="0 0 128 128" fill="none" xmlns="http://' + 'www.w3.org' + '/2000/svg">' +
            '        <circle cx="64" cy="64" r="56" stroke="white" stroke-width="16"/>' +
            '        <path d="M90.5 64.3827L50 87.7654L50 41L90.5 64.3827Z" fill="white"/>' +
            '      </svg>' +
            '    </div>' +
            '    <div class="online__title" style="padding-left: 2.1em;">{title}</div>' +
            '    <div class="online__quality" style="padding-left: 3.4em;">{quality}{info}</div>' +
            '  </div>' +
            '</div>'
        );
        Lampa.Template.add('cdn_mod_folder',
            '<div class="online selector">' +
            '  <div class="online__body">' +
            '    <div style="position: absolute;left: 0;top: -0.3em;width: 2.4em;height: 2.4em">' +
            '      <svg style="height: 2.4em; width: 2.4em;" viewBox="0 0 128 112" fill="none" xmlns="http://' + 'www.w3.org' + '/2000/svg">' +
            '        <rect y="20" width="128" height="92" rx="13" fill="white"/>' +
            '        <path d="M29.9963 8H98.0037C96.0446 3.3021 91.4079 0 86 0H42C36.5921 0 31.9555 3.3021 29.9963 8Z" fill="white" fill-opacity="0.23"/>' +
            '        <rect x="11" y="8" width="106" height="76" rx="13" fill="white" fill-opacity="0.51"/>' +
            '      </svg>' +
            '    </div>' +
            '    <div class="online__title" style="padding-left: 2.1em;">{title}</div>' +
            '    <div class="online__quality" style="padding-left: 3.4em;">{quality}{info}</div>' +
            '  </div>' +
            '</div>'
        );
    }

    // ------------------------------------------------------------------
    // Утилиты
    // ------------------------------------------------------------------

    function flagOn(key, dft) {
        var v = Storage.get(key, dft);
        return !(v === false || v === 'false' || v === 0 || v === '0');
    }

    function norm(s) {
        return (s || '').toLowerCase().replace(/ё/g, 'е').replace(/[^a-zа-я0-9]/g, '');
    }

    function isSerialCard(card) {
        return Boolean(card.name || card.number_of_seasons || card.first_air_date);
    }

    function isAnimeCard(card) {
        if (!card) return false;
        var hasAnimGenre = false;
        if (Array.isArray(card.genre_ids) && card.genre_ids.indexOf(16) !== -1) hasAnimGenre = true;
        if (Array.isArray(card.genres)) {
            card.genres.forEach(function (g) {
                var gName = (g && g.name || '').toLowerCase();
                if (g && (g.id == 16 || gName.indexOf('аниме') !== -1 || gName.indexOf('anime') !== -1 || gName.indexOf('мультфильм') !== -1)) {
                    hasAnimGenre = true;
                }
            });
        }
        var isJapanese = card.original_language === 'ja' ||
            (Array.isArray(card.origin_country) && card.origin_country.indexOf('JP') !== -1) ||
            (Array.isArray(card.production_countries) && card.production_countries.some(function (c) { return c && c.iso_3166_1 === 'JP'; }));

        if (!card.genre_ids && !card.genres && !card.original_language && !card.origin_country) return true;
        if (card.original_language && card.original_language !== 'ja' && !isJapanese) return false;
        return hasAnimGenre || isJapanese;
    }

    function fileHash() {
        var s = Array.prototype.join.call(arguments, ':');
        return Lampa.Utils.hash(s);
    }

    /** GET JSON: для cdnvideohub используем заголовки плеера на Android и прямой запрос + fallback на сервере */
    function getJson(url, call, error, customTimeout) {
        var net = new Lampa.Reguest();
        net.timeout(customTimeout || 15000);

        if (url.indexOf('cdnvideohub.com') !== -1) {
            var playerOrigin = 'https://' + 'player.' + 'cdnvideohub.com';
            var playerRef = playerOrigin + '/s2/v2.43.64/frame/';
            var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
            var reqMethod = isAndroid ? 'native' : 'silent';

            net[reqMethod](url, function (data) {
                call(data);
            }, function (a, c) {
                if (error) error((a && a.status ? a.status : '') + ' ' + (c || ''));
            }, false, {
                dataType: 'json',
                headers: isAndroid ? {
                    'Origin': playerOrigin,
                    'Referer': playerRef
                } : {}
            });
            return net;
        }

        net.silent(url, function (data) {
            call(data);
        }, function (a, c) {
            if (error) error((a && a.status ? a.status : '') + ' ' + (c || ''));
        }, false, { dataType: 'json' });
        return net;
    }

    /** GET текст (HTML) через Lampa.Reguest */
    function getText(url, call, error, post_data, customTimeout) {
        var net = new Lampa.Reguest();
        net.timeout(customTimeout || 4500);
        net.silent(url, function (data) {
            call(data);
        }, function (a, c) {
            if (error) error((a && a.status ? a.status : '') + ' ' + (c || ''));
        }, post_data || false, { dataType: 'text' });
        return net;
    }

    function eachLimit(arr, limit, worker, done) {
        var i = 0, active = 0, finished = 0;
        function next() {
            if (finished >= arr.length) return done && done();
            while (active < limit && i < arr.length) {
                (function (item) {
                    active++;
                    worker(item, function () {
                        active--; finished++;
                        setTimeout(next, 0);
                    });
                })(arr[i++]);
            }
        }
        if (!arr.length) return done && done();
        next();
    }

    // ------------------------------------------------------------------
    // API LordFilm/cdnvideohub
    // ------------------------------------------------------------------

    function playlistUrlImdb(imdb, pub) {
        return PLAPI + '/player/sv/playlist?pub=' + (pub || PUB_LORDFILM) + '&id=' + encodeURIComponent(imdb) + '&aggr=imdb';
    }

    function playlistUrlAggr(id, aggr, pub) {
        return PLAPI + '/player/sv/playlist?pub=' + (pub || PUB_LORDFILM) + '&id=' + encodeURIComponent(id) + '&aggr=' + encodeURIComponent(aggr || 'kp');
    }

    function playlistUrlKp(kp, pub) {
        return playlistUrlAggr(kp, 'kp', pub);
    }

    function videoUrl(vkId) {
        return PLAPI + '/player/sv/video/' + encodeURIComponent(vkId);
    }

    /** sources из /player/sv/video -> карта качеств Lampa (HLS первым сверху) */
    function sourcesToQuality(src) {
        var q = {};
        if (!src) return q;
        if (src.hlsUrl) q['HLS'] = src.hlsUrl;
        if (src.mpeg2kUrl) q['4K'] = src.mpeg2kUrl;
        else if (src.mpeg4kUrl) q['4K'] = src.mpeg4kUrl;
        if (src.mpegQhdUrl) q['1440p'] = src.mpegQhdUrl;
        if (src.mpegFullHdUrl) q['1080p'] = src.mpegFullHdUrl;
        if (src.mpegHighUrl) q['720p'] = src.mpegHighUrl;
        if (src.mpegMediumUrl) q['480p'] = src.mpegMediumUrl;
        if (src.mpegLowUrl) q['360p'] = src.mpegLowUrl;
        if (src.mpegLowestUrl) q['240p'] = src.mpegLowestUrl;
        if (src.mpegTinyUrl) q['144p'] = src.mpegTinyUrl;
        return q;
    }

    /**
     * Выбор URL по предпочитаемому качеству.
     * pref: 'auto' | 'hls' | 'uhd' | '1080' | '480' | '360'
     */
    function pickQuality(qualities, pref) {
        var order =
            pref == 'uhd' ? ['4K', '1440p', '1080p', '720p', '480p', '360p', 'HLS'] :
            pref == '1080' ? ['1080p', '720p', '480p', '4K', '360p', 'HLS'] :
            pref == '480' ? ['480p', '360p', '720p', '1080p', 'HLS'] :
            pref == '360' ? ['360p', '480p', '240p', '720p', '1080p', 'HLS'] :
            ['HLS', '4K', '1440p', '1080p', '720p', '480p', '360p', '240p', '144p'];
        for (var i = 0; i < order.length; i++) {
            if (qualities[order[i]]) return { name: order[i], url: qualities[order[i]] };
        }
        for (var k in qualities) {
            if (qualities[k]) return { name: k, url: qualities[k] };
        }
        return null;
    }

    function voiceLabel(item) {
        var parts = [];
        if (item.voiceStudio) parts.push(item.voiceStudio);
        if (item.voiceType && norm(item.voiceType) != norm(item.voiceStudio)) parts.push(item.voiceType);
        return parts.join(' / ') || item.voiceType || 'Озвучка';
    }

    // ------------------------------------------------------------------
    // Резолв ID карточки: IMDB -> (fallback) поиск на зеркале -> KP id
    // ------------------------------------------------------------------

    /**
     * call({url, idKey}) — готовый URL плейлиста и ключ для таймлайна.
     */
    function resolvePlaylist(card, sourceName, call, error, networks) {
        var isAnix = sourceName === 'anixart';
        var activePub = isAnix ? PUB_ANIXART : PUB_LORDFILM;
        var activeMirror = isAnix ? ANIXART_MIRROR : MIRROR;

        // Для LordFilm пробуем сначала прямой IMDB
        if (!isAnix) {
            var imdb = String(card.imdb_id || '').replace(/^tt0*/, '');
            if (imdb) return call({ url: playlistUrlImdb(imdb, activePub), idKey: 'imdb:' + imdb, titleId: imdb, pub: activePub, aggr: 'imdb' });

            if (card.source == 'tmdb' && card.id && Lampa.TMDB && Lampa.TMDB.external_imdb_id) {
                try {
                    var tmdbDone = false;
                    var tmdbTimer = setTimeout(function () {
                        if (!tmdbDone) {
                            tmdbDone = true;
                            mirrorFallback();
                        }
                    }, 3000);

            Lampa.TMDB.external_imdb_id({
                type: isSerialCard(card) ? 'tv' : 'movie',
                id: card.id
            }, function (id) {
                if (tmdbDone) return;
                tmdbDone = true;
                clearTimeout(tmdbTimer);
                id = String(id || '').replace(/^tt0*/, '');
                if (id) return call({ url: playlistUrlImdb(id, activePub), idKey: 'imdb:' + id, titleId: id, pub: activePub, aggr: 'imdb' });
                mirrorFallback();
            });
                    return;
                } catch (e) { }
            }
        }

        mirrorFallback();

        function mirrorFallback() {
            var attempts = [];
            var want = [];

            function pushTitle(t, searchAllowed) {
                if (!t || typeof t !== 'string') return;
                var clean = t.trim();
                var n = norm(clean);
                if (!n) return;
                if (want.indexOf(n) === -1) want.push(n);
                if (searchAllowed !== false && attempts.length < 2 && !attempts.some(function (a) { return norm(a) === n; })) {
                    attempts.push(clean);
                }
            }

            pushTitle(card.title);
            pushTitle(card.name);
            pushTitle(card.original_title);
            pushTitle(card.original_name);

            if (card.alternative_titles && card.alternative_titles.results) {
                card.alternative_titles.results.forEach(function (t) {
                    if (t && (t.iso_3166_1 === 'RU' || t.iso_3166_1 === 'US' || t.iso_3166_1 === 'JP' || t.iso_3166_1 === 'GB')) {
                        pushTitle(t.title, false);
                    }
                });
            }

            function startSearch() {
                if (!attempts.length) return error && error('нет названия для поиска');
                tryQuery(0);
            }

            // Если это карточка TMDB и ещё не загружены альтернативные/английские названия — подтягиваем из TMDB
            if (card.id && (card.source === 'tmdb' || card.source === 'cub') && typeof Lampa.TMDB !== 'undefined' && Lampa.TMDB.api) {
                var tmdbType = isSerialCard(card) ? 'tv' : 'movie';
                var tmdbUrl = Lampa.TMDB.api(tmdbType + '/' + card.id + '?api_key=4ef0d7355d9ffb5151e987764708ce96&language=en-US&append_to_response=alternative_titles');
                var netTmdb = getJson(tmdbUrl, function (meta) {
                    if (meta) {
                        pushTitle(meta.title, true);
                        pushTitle(meta.name, true);
                        pushTitle(meta.original_title, true);
                        pushTitle(meta.original_name, true);
                        var alt = (meta.alternative_titles && (meta.alternative_titles.titles || meta.alternative_titles.results)) || [];
                        alt.forEach(function (t) {
                            if (t && (t.iso_3166_1 === 'RU' || t.iso_3166_1 === 'US' || t.iso_3166_1 === 'JP')) {
                                pushTitle(t.title, false);
                            }
                        });
                    }
                    startSearch();
                }, function () {
                    startSearch();
                }, 4000);
                if (networks) networks.push(netTmdb);
                return;
            }

            startSearch();

            function tryQuery(i) {
                if (i >= attempts.length) return error && error(Lampa.Lang.translate('online_mod_query_start') + ' (' + (attempts[0] || '') + ') ' + Lampa.Lang.translate('online_mod_query_end'));
                var net = getText(activeMirror + '/index.php?do=search', function (html) {
                    var links = extractPageLinks(html);
                    if (!links.length) return tryQuery(i + 1);
                    tryPages(links, 0, function (titleId, pub, aggr) {
                        var finalAggr = aggr || (isAnix ? 'mali' : 'kp');
                        var finalPub = pub || activePub;
                        call({
                            url: playlistUrlAggr(titleId, finalAggr, finalPub),
                            idKey: finalAggr + ':' + titleId,
                            titleId: titleId,
                            pub: finalPub,
                            aggr: finalAggr
                        });
                    }, function () {
                        tryQuery(i + 1);
                    });
                }, function () {
                    error && error('Источник ' + activeMirror + ' не отвечает.');
                }, 'do=search&subaction=search&story=' + encodeURIComponent(attempts[i]), 4000);
                if (networks) networks.push(net);
            }

            function extractPageLinks(html) {
                var out = [], re = /href="((?:https?:\/\/[^"]+)?\/\d+-[^"#?]+\.html)"/gi, m;
                while ((m = re.exec(html)) && out.length < 2) {
                    var u = m[1];
                    if (u.charAt(0) == '/') u = activeMirror + u;
                    if (out.indexOf(u) == -1) out.push(u);
                }
                return out;
            }

            function cleanPageHeading(raw) {
                return String(raw || '')
                    .replace(/^(?:смотреть\s+онлайн|смотреть|аниме|сериал|фильм|мультфильм|дорама)\s+/i, '')
                    .replace(/\s*\(\d{4}[^)]*\).*$/i, '')
                    .replace(/\s*(?:смотреть\s+онлайн|все\s+серии|бесплатно|в\s+хорошем\s+качестве|онлайн|сезон\s+\d+).*$/i, '')
                    .trim();
            }

            function tryPages(links, i, ok, fail) {
                if (i >= links.length) return fail();
                var net = getText(links[i], function (page) {
                    var titleId = (/data-title-id="\s*(\d+)\s*"/.exec(page) || [])[1];
                    var pub = (/data-publisher-id="\s*(\d+)\s*"/.exec(page) || [])[1];
                    var aggr = (/data-aggregator="\s*([a-z0-9_-]+)\s*"/i.exec(page) || [])[1];
                    var og = (/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(page) || [])[1];
                    var h1 = (/<h1[^>]*>([^<]+)<\/h1>/i.exec(page) || [])[1];

                    var rawCandidates = [og, h1].filter(Boolean);
                    var titleCandidates = [];
                    rawCandidates.forEach(function (raw) {
                        var dec = decodeEntities(raw);
                        dec.split(/\s*[\/|]\s*/).forEach(function (part) {
                            var n = norm(cleanPageHeading(part));
                            if (n && titleCandidates.indexOf(n) === -1) titleCandidates.push(n);
                        });
                    });

                    var searchYear = parseInt(String(card.release_date || card.first_air_date || '').slice(0, 4), 10) || 0;
                    var pageYearMatch = /\((\d{4})\)/.exec(decodeEntities(og || h1 || ''));
                    var pageYear = pageYearMatch ? parseInt(pageYearMatch[1], 10) : 0;

                    if (titleId && titleCandidates.length && want.length) {
                        var titleExact = want.some(function (w) {
                            return titleCandidates.indexOf(w) !== -1;
                        });
                        var yearOk = !searchYear || !pageYear || Math.abs(pageYear - searchYear) <= 1;
                        if (titleExact && yearOk) return ok(titleId, pub, aggr);
                    }
                    tryPages(links, i + 1, ok, fail);
                }, function () {
                    tryPages(links, i + 1, ok, fail);
                });
                if (networks) networks.push(net);
            }

            function decodeEntities(s) {
                return String(s).replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&#(\d+);/g, function (_, c) {
                    return String.fromCharCode(parseInt(c, 10));
                });
            }
        }
    }

 // ------------------------------------------------------------------
    // Компонент в стиле online_mod (Фильтр + Балансеры LordFilm / Anixart)
    // ------------------------------------------------------------------

    function component(object) {
        var _this = this;
        var scroll = new Lampa.Scroll({
            mask: true,
            over: true
        });
        var files = new Lampa.Explorer(object);
        var filter = new Lampa.Filter(object);

        var SOURCES = [
            { name: 'lordfilm', title: 'LordFilm' },
            { name: 'anixart', title: 'Anixart' },
            { name: 'anilibria', title: 'AniLibria' }
        ];

        var currentSource = Storage.get(KEY_SOURCE, 'lordfilm');
        if (!SOURCES.some(function (s) { return s.name === currentSource; })) currentSource = 'lordfilm';

        var last;
        var destroyed = false;
        var networks = [];
        var contextmenu_all = [];
        var forcedQuality = '';
        var idKey = '';
        var videoToken = '';
        var lastPlaylistUrl = '';
        var lastMeta = { titleId: '', pub: '', aggr: '' };

        var choice = {
            season: 0,
            voice: 0,
            voice_name: ''
        };

        var extract = {
            isSerial: false,
            titleName: '',
            items: [],
            seasons: [],
            voices: []
        };

        var qualityFilter = {
            title: Lampa.Lang.translate('settings_player_quality') || 'Качество',
            subtitle: '',
            items: [],
            stype: 'quality'
        };

        ensureTemplates();
        scroll.body().addClass('torrent-list');
        scroll.minus(files.render().find('.explorer__files-head'));

        function sourceTitle(name) {
            var found = SOURCES.filter(function (s) { return s.name === name; })[0];
            return found ? found.title : 'LordFilm';
        }

        function inActivity() {
            var body = $('body');
            return !(body.hasClass('settings--open') || body.hasClass('menu--open') || body.hasClass('keyboard-input--visible') || body.hasClass('selectbox--open') || body.hasClass('search--open') || body.hasClass('ambience--enable') || $('div.modal').length);
        }

        function loading(status) {
            if (status) _this.activity.loader(true);
            else {
                _this.activity.loader(false);
                if (Lampa.Activity.active().activity === _this.activity && inActivity()) _this.activity.toggle();
            }
        }

        function closeFilter() {
            if ($('body').hasClass('selectbox--open')) Lampa.Select.close();
        }

        function reset() {
            contextmenu_all = [];
            last = filter.render().find('.selector').eq(0)[0];
            scroll.render().find('.empty').remove();
            scroll.clear();
            scroll.reset();
        }

        function empty(msg) {
            var emp = Lampa.Template.get('list_empty');
            if (msg) emp.find('.empty__descr').text(msg);
            scroll.append(emp);
            loading(false);
        }

        function updateQualityFilter() {
            var prefMap = {
                'auto': 'Авто (HLS)',
                'uhd': '4K',
                '1080': '1080p',
                '480': '480p',
                '360': '360p'
            };
            var currentPref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
            var labels = [
                { key: 'auto', title: 'Авто (HLS)' },
                { key: 'uhd', title: '4K' },
                { key: '1080', title: '1080p' },
                { key: '480', title: '480p' },
                { key: '360', title: '360p' }
            ];
            qualityFilter.subtitle = prefMap[currentPref] || 'Авто (HLS)';
            qualityFilter.items = labels.map(function (q, i) {
                return {
                    title: q.title,
                    key: q.key,
                    selected: q.key === currentPref,
                    index: i
                };
            });
        }

        function buildFilter() {
            var select = [];
            var chosen = [];

            select.push({
                title: Lampa.Lang.translate('torrent_parser_reset') || 'Сбросить фильтр',
                reset: true
            });

            select.push({
                title: Lampa.Lang.translate('online_mod_balanser') || 'Источник',
                subtitle: sourceTitle(currentSource),
                items: SOURCES.map(function (s, i) {
                    return {
                        title: s.title,
                        selected: s.name === currentSource,
                        index: i
                    };
                }),
                stype: 'source'
            });

            if (extract.voices.length) {
                select.push({
                    title: Lampa.Lang.translate('torrent_parser_voice') || 'Озвучка',
                    subtitle: extract.voices[choice.voice],
                    items: extract.voices.map(function (v, i) {
                        return {
                            title: v,
                            selected: i === choice.voice,
                            index: i
                        };
                    }),
                    stype: 'voice'
                });
                if (extract.voices.length > 1) {
                    chosen.push((Lampa.Lang.translate('torrent_parser_voice') || 'Озвучка') + ': ' + extract.voices[choice.voice]);
                }
            }

            if (extract.seasons.length) {
                select.push({
                    title: Lampa.Lang.translate('torrent_serial_season') || 'Сезон',
                    subtitle: (Lampa.Lang.translate('torrent_serial_season') || 'Сезон') + ' ' + extract.seasons[choice.season],
                    items: extract.seasons.map(function (s, i) {
                        return {
                            title: (Lampa.Lang.translate('torrent_serial_season') || 'Сезон') + ' ' + s,
                            selected: i === choice.season,
                            index: i
                        };
                    }),
                    stype: 'season'
                });
                if (extract.seasons.length > 1) {
                    chosen.push((Lampa.Lang.translate('torrent_serial_season') || 'Сезон') + ': ' + extract.seasons[choice.season]);
                }
            }

            updateQualityFilter();
            select.push(qualityFilter);

            filter.set('filter', select);
            filter.set('sort', SOURCES.map(function (s) {
                return {
                    source: s.name,
                    title: s.title,
                    selected: s.name === currentSource
                };
            }));

            filter.chosen('filter', chosen);
            filter.chosen('sort', [sourceTitle(currentSource)]);
        }

        function buildExtract(data) {
            var items = (data && data.items) || [];
            var seasons = [];
            var voices = [];

            if (data.isSerial) {
                items.forEach(function (it) {
                    var s = it.season || 1;
                    if (seasons.indexOf(s) === -1) seasons.push(s);
                });
                seasons.sort(function (a, b) { return a - b; });
                if (!seasons[choice.season]) choice.season = 0;

                var activeSeason = seasons[choice.season];
                items.forEach(function (it) {
                    if ((it.season || 1) === activeSeason) {
                        var v = voiceLabel(it);
                        if (voices.indexOf(v) === -1) voices.push(v);
                    }
                });
                if (choice.voice_name) {
                    var idx = voices.indexOf(choice.voice_name);
                    if (idx !== -1) choice.voice = idx;
                }
                if (!voices[choice.voice]) choice.voice = 0;
            }

            extract = {
                isSerial: Boolean(data.isSerial),
                titleName: data.titleName || (object.movie && (object.movie.title || object.movie.name)) || '',
                items: items,
                seasons: seasons,
                voices: voices
            };
        }

        function filtred() {
            if (!extract.isSerial) {
                return extract.items.map(function (it) {
                    return {
                        title: voiceLabel(it),
                        quality: 'HLS / 1080p',
                        info: ' / ' + sourceTitle(currentSource),
                        voiceName: it.voiceStudio || voiceLabel(it),
                        vkId: it.vkId
                    };
                });
            }

            var activeSeason = extract.seasons[choice.season];
            var activeVoice = extract.voices[choice.voice];
            var list = extract.items.filter(function (it) {
                return (it.season || 1) === activeSeason && voiceLabel(it) === activeVoice;
            });
            list.sort(function (a, b) { return (a.episode || 0) - (b.episode || 0); });

            return list.map(function (it) {
                var ep = it.episode || 1;
                return {
                    title: 'S' + activeSeason + ' / ' + (Lampa.Lang.translate('torrent_serial_episode') || 'Серия') + ' ' + ep,
                    quality: 'HLS / 1080p',
                    info: ' / ' + activeVoice,
                    season: activeSeason,
                    episode: ep,
                    voiceName: it.voiceStudio || activeVoice,
                    vkId: it.vkId
                };
            });
        }

        function getStream(element, call, error) {
            if (element.stream) return call(element);
            var vUrl = videoUrl(element.vkId) + (videoToken ? '?vt=' + encodeURIComponent(videoToken) : '');

            var net = getJson(vUrl, function (data) {
                if (destroyed) return;
                var qualities = sourcesToQuality(data && data.sources);
                var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
                var pick = pickQuality(qualities, pref);
                if (!pick) return error('no sources in json');
                element.stream = pick.url;
                element.qualitys = qualities;
                call(element);
            }, function (errMsg) {
                if (destroyed) return;
                if (lastPlaylistUrl && !element._vtRefreshed) {
                    element._vtRefreshed = true;
                    var netVt = getJson(lastPlaylistUrl, function (plData) {
                        if (destroyed) return;
                        if (plData && plData.vt && plData.vt !== videoToken) {
                            videoToken = plData.vt;
                            return getStream(element, call, error);
                        }
                        error(errMsg || 'vt refresh failed');
                    }, function (e2) { error(e2 || errMsg); });
                    networks.push(netVt);
                    return;
                }
                error(errMsg || 'request failed');
            });
            networks.push(net);
        }

        function openCvhIframePlayer(element) {
            var wrap = $(
                '<div class="cvh-lampa-overlay" style="position:fixed;inset:0;z-index:99999;background:#000;">' +
                '  <div class="cvh-lampa-close selector" style="position:absolute;top:1.2em;right:1.5em;z-index:100000;background:rgba(0,0,0,0.7);color:#fff;padding:0.5em 1em;border-radius:0.5em;cursor:pointer;">✕ Закрыть (Назад)</div>' +
                '  <div class="cvh-lampa-mount" style="width:100%;height:100%;"></div>' +
                '</div>'
            );

            function closePlayer() {
                wrap.remove();
                Lampa.Controller.toggle('content');
            }

            wrap.find('.cvh-lampa-close').on('click hover:enter', closePlayer);
            $('body').append(wrap);

            Lampa.Controller.add('cvh_player', {
                toggle: function () { },
                back: closePlayer
            });
            Lampa.Controller.toggle('cvh_player');

            function mountTag() {
                var vp = document.createElement('video-player');
                if (lastMeta.titleId) vp.setAttribute('data-title-id', String(lastMeta.titleId));
                if (lastMeta.pub) vp.setAttribute('data-publisher-id', String(lastMeta.pub));
                if (lastMeta.aggr) vp.setAttribute('data-aggregator', String(lastMeta.aggr));
                if (element.season) vp.setAttribute('season', String(element.season));
                if (element.episode) vp.setAttribute('episode', String(element.episode));
                if (element.voiceName) vp.setAttribute('priority-voice', String(element.voiceName));
                vp.setAttribute('tv-mode', 'true');
                wrap.find('.cvh-lampa-mount').empty().append(vp);
            }

            if (window.customElements && window.customElements.get('video-player')) {
                mountTag();
            } else {
                var s = document.createElement('script');
                s.src = 'https://' + 'player.' + 'cdnvideohub.com' + '/s2/stable/video-player.umd.js';
                s.onload = mountTag;
                s.onerror = function () {
                    closePlayer();
                    Noty.show('Не удалось загрузить плеер CDN VideoHub');
                };
                document.head.appendChild(s);
            }
        }

function append(items) {
reset();
buildFilter();
if (!items.length) {
empty('По выбранному фильтру нет результатов.');
return;
}
var viewed = Lampa.Storage.cache('online_view', 5000, []);
items.forEach(function (element) {
var hash = fileHash(currentSource, idKey, element.vkId);
var view = Lampa.Timeline.view(hash);
var item = Lampa.Template.get('cdn_mod_item', element);
element.timeline = view;
item.append(Lampa.Timeline.render(view));
if (Lampa.Timeline.details) {
item.find('.online__quality').append(Lampa.Timeline.details(view, ' / '));
}
if (viewed.indexOf(hash) !== -1) {
item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
}
item.on('hover:enter', function (event, options) {
if (element.loading) return;
if (object.movie && object.movie.id) {
try { Lampa.Favorite.add('history', object.movie, 100); } catch (e) { }
}
element.loading = true;
loading(true);
getStream(element, function (el) {
el.loading = false;
loading(false);
var first = {
url: el.stream,
quality: el.qualitys,
timeline: el.timeline,
title: el.season ? el.title : extract.titleName + ' / ' + el.title
};
if (options && options.runas) Lampa.Player.runas(options.runas);
Lampa.Player.play(first);
if (el.season && items.length > 1) {
var playlist = items.map(function (elem) {
if (elem === el) return first;
var cell = {
title: elem.title,
timeline: elem.timeline,
url: function (call) {
getStream(elem, function (ready) {
cell.url = ready.stream;
cell.quality = ready.qualitys;
call();
}, function () {
cell.url = '';
call();
});
}
};
return cell;
});
Lampa.Player.playlist(playlist);
} else {
Lampa.Player.playlist([first]);
}
if (viewed.indexOf(hash) === -1) {
viewed.push(hash);
item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
Lampa.Storage.set('online_view', viewed);
}
}, function () {
element.loading = false;
loading(false);
openCvhIframePlayer(element);
});

}).on('hover:focus', function (e) {
last = e.target;
scroll.update($(e.target), true);
});
scroll.append(item);
});
_this.start(true);
}

function loadAnilibriaRelease(releaseId, fallbackTitle) {
    var relUrl = ANILIBRIA_API + '/anime/releases/' + encodeURIComponent(releaseId);
    var netRel = getJson(relUrl, function (rel) {
        if (destroyed) return;
        loading(false);
        if (!rel || !rel.episodes || !rel.episodes.length) {
            return empty('В релизе AniLibria нет доступных серий.');
        }

        idKey = 'anilibria:' + rel.id;
        var isMovie = rel.type && rel.type.value === 'MOVIE' && rel.episodes.length === 1;
        var titleName = (rel.name && (rel.name.main || rel.name.english)) || fallbackTitle || '';

        var mappedItems = rel.episodes.map(function (ep, idx) {
            var qMap = {};
            if (ep.hls_1080) qMap['1080p'] = ep.hls_1080;
            if (ep.hls_720) qMap['720p'] = ep.hls_720;
            if (ep.hls_480) qMap['480p'] = ep.hls_480;
            var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
            var pick = pickQuality(qMap, pref);

            return {
                vkId: 'al_' + rel.id + '_' + (ep.ordinal || idx + 1),
                season: 1,
                episode: ep.ordinal || (idx + 1),
                voiceStudio: 'AniLibria',
                voiceType: ep.name || 'Озвучка',
                _directStream: pick ? pick.url : '',
                _directQualities: qMap
            };
        }).filter(function (it) { return Boolean(it._directStream); });

        if (!mappedItems.length) {
            return empty('Потоки AniLibria недоступны.');
        }

        buildExtract({
            isSerial: !isMovie,
            titleName: titleName,
            items: mappedItems
        });

        var entries = filtred();
        entries.forEach(function (entry) {
            var found = mappedItems.filter(function (m) { return m.vkId === entry.vkId; })[0];
            if (found) {
                entry.stream = found._directStream;
                entry.qualitys = found._directQualities;
            }
        });

        append(entries);
    }, function () {
        if (!destroyed) empty('Не удалось загрузить релиз AniLibria.');
    });
    networks.push(netRel);
}

function showAnilibriaSimilars(items, fallbackTitle) {
    reset();
    buildFilter();
    items.forEach(function (c) {
        var mainTitle = (c.name && (c.name.main || c.name.english)) || fallbackTitle;
        var altTitle = (c.name && c.name.english && c.name.english !== mainTitle) ? c.name.english : '';
        var info = [];
        if (altTitle) info.push(altTitle);
        if (c.episodes_total) info.push((Lampa.Lang.translate('online_mod_episodes_count') || 'Эпизодов') + ': ' + c.episodes_total);

        var folder = Lampa.Template.get('cdn_mod_folder', {
            title: mainTitle,
            quality: c.year ? String(c.year).slice(0, 4) : '----',
            info: info.length ? ' / ' + info.join(' / ') : ''
        });

        folder.on('hover:enter', function () {
            _this.activity.loader(true);
            reset();
            loadAnilibriaRelease(c.id, mainTitle);
        }).on('hover:focus', function (e) {
            last = e.target;
            scroll.update($(e.target), true);
        });

        scroll.append(folder);
    });
    loading(false);
    _this.start(true);
}

function modCleanTitle(str) {
    return String(str || '').replace(/[\s.,:;’'`!?]+/g, ' ').trim();
}
function modNormalizeTitle(str) {
    return modCleanTitle(String(str || '').toLowerCase().replace(/[\-\u2010-\u2015\u2E3A\u2E3B\uFE58\uFE63\uFF0D]+/g, '-').replace(/ё/g, 'е'));
}
function modEqualTitle(t1, t2) {
    return typeof t1 === 'string' && typeof t2 === 'string' && modNormalizeTitle(t1) === modNormalizeTitle(t2);
}
function modContainsTitle(str, title) {
    return typeof str === 'string' && typeof title === 'string' && modNormalizeTitle(str).indexOf(modNormalizeTitle(title)) !== -1;
}
function modEqualAnyTitle(strings, titles) {
    return titles.some(function (title) {
        return title && strings.some(function (str) { return str && modEqualTitle(str, title); });
    });
}
function modContainsAnyTitle(strings, titles) {
    return titles.some(function (title) {
        return title && strings.some(function (str) { return str && modContainsTitle(str, title); });
    });
}

function searchAnilibria(searchMovie) {
    var select_title = searchMovie._priorityQuery || object.search || searchMovie.title || searchMovie.name || '';
    select_title = select_title.replace(/\s+\d{4}$/, '').trim();
    if (!select_title) return empty('Нет названия для поиска в AniLibria.');

    var search_date = object.search_date || (!object.clarification && (searchMovie.release_date || searchMovie.first_air_date || searchMovie.last_air_date)) || '0000';
    var search_year = parseInt((search_date + '').slice(0, 4), 10) || 0;

    var orig_titles = [];
    if (searchMovie.alternative_titles && searchMovie.alternative_titles.results) {
        orig_titles = searchMovie.alternative_titles.results.map(function (t) { return t.title; });
    }
    if (searchMovie.original_title) orig_titles.push(searchMovie.original_title);
    if (searchMovie.original_name) orig_titles.push(searchMovie.original_name);

    var url = ANILIBRIA_API + '/app/search/releases?query=' + encodeURIComponent(select_title);
    var net = getJson(url, function (items) {
        if (destroyed) return;
        if (items && items.length && items.forEach) {
            var is_sure = false;
            items.forEach(function (c) {
                c.ru_title = c.name && c.name.main;
                c.en_title = c.name && c.name.english;
                c.alt_title = c.name && c.name.alternative;
            });

            var cards = items;
            if (cards.length) {
                if (orig_titles.length) {
                    var tmp = cards.filter(function (c) {
                        return modContainsAnyTitle([c.en_title, c.ru_title, c.alt_title], orig_titles);
                    });
                    if (tmp.length) {
                        cards = tmp;
                        is_sure = true;
                    }
                }

                if (select_title) {
                    var tmp2 = cards.filter(function (c) {
                        return modContainsAnyTitle([c.ru_title, c.en_title, c.alt_title], [select_title]);
                    });
                    if (tmp2.length) {
                        cards = tmp2;
                        is_sure = true;
                    }
                }

            }

            if (items.length === 1 && cards.length === 1 && is_sure) {
                var firstIdx = 0;
                var c0 = cards[firstIdx];
                var exactMatch = false;
                if (orig_titles.length) exactMatch |= modEqualAnyTitle([c0.en_title, c0.ru_title, c0.alt_title], orig_titles);
                if (select_title) exactMatch |= modEqualAnyTitle([c0.ru_title, c0.en_title, c0.alt_title], [select_title]);
                if (exactMatch) return loadAnilibriaRelease(c0.id, select_title);
            }

            showAnilibriaSimilars(items, select_title);
        } else {
            empty((Lampa.Lang.translate('online_mod_query_start') || 'По запросу') + ' (' + select_title + ') ' + (Lampa.Lang.translate('online_mod_query_end') || 'нет результатов'));
        }
    }, function () {
        if (!destroyed) empty('API AniLibria не ответил.');
    });
    networks.push(net);
}

function changeSource(newSource) {
    currentSource = newSource;
    Storage.set(KEY_SOURCE, currentSource);
    choice = { season: 0, voice: 0, voice_name: '' };
    closeFilter();
    _this.search();
}

this.search = function () {
    this.activity.loader(true);
    reset();
    extract = { isSerial: false, titleName: '', items: [], seasons: [], voices: [] };
    buildFilter();

    var searchMovie = object.movie;
    if (object.clarification && object.search) {
        var qNorm = norm(object.search);
        var cardTitles = [
            object.movie && object.movie.title,
            object.movie && object.movie.name,
            object.movie && object.movie.original_title,
            object.movie && object.movie.original_name
        ].filter(Boolean).map(norm);

        // Если выбрана одна из подсказок самой карточки — сохраняем все её метаданные и IMDb, но выбранное название ставим первым
        var isCardVariant = cardTitles.some(function (t) {
            return t && (qNorm.indexOf(t) !== -1 || t.indexOf(qNorm) !== -1);
        });

        if (isCardVariant) {
            searchMovie = Object.assign({}, object.movie, {
                _priorityQuery: object.search
            });
        } else {
            // Если пользователь ввёл название другого фильма вручную
            searchMovie = Object.assign({}, object.movie, {
                _priorityQuery: object.search,
                title: object.search,
                name: object.search,
                original_title: '',
                original_name: '',
                imdb_id: '',
                alternative_titles: null
            });
        }
    }

    if (currentSource === 'anilibria') {
        return searchAnilibria(searchMovie);
    }

    resolvePlaylist(searchMovie, currentSource, function (target) {
        idKey = target.idKey;
        lastPlaylistUrl = target.url;
        lastMeta = {
            titleId: target.titleId || '',
            pub: target.pub || '',
            aggr: target.aggr || ''
        };
        videoToken = '';
        var net = getJson(target.url, function (data) {
            if (destroyed) return;
            loading(false);
            if (!data || !(data.items instanceof Array) || !data.items.length) {
                return empty('По запросу (' + (object.search || (object.movie && object.movie.title) || '') + ') в ' + sourceTitle(currentSource) + ' нет результатов.');
            }
            videoToken = data.vt || '';
            buildExtract(data);
            append(filtred());
        }, function () {
            if (!destroyed) empty('API ' + sourceTitle(currentSource) + ' не ответил.');
        });
        networks.push(net);
    }, function (err) {
        if (!destroyed) empty(sourceTitle(currentSource) + ': ' + (err || 'не найдено'));
    }, networks);
};

        this.create = function () {
            this.activity.loader(true);

            filter.onSearch = function (value) {
                Lampa.Activity.replace({
                    search: value,
                    search_date: '',
                    clarification: true
                });
            };

            filter.onBack = function () {
                _this.start();
            };

            filter.onSelect = function (type, a, b) {
                if (type == 'filter') {
                    if (a.reset) {
                        choice = { season: 0, voice: 0, voice_name: '' };
                        forcedQuality = '';
                        if (extract.items.length) {
                            buildExtract({ isSerial: extract.isSerial, titleName: extract.titleName, items: extract.items });
                            append(filtred());
                        }
                        closeFilter();
                    } else if (a.stype == 'source') {
                        changeSource(SOURCES[b.index].name);
                    } else if (a.stype == 'voice') {
                        choice.voice = b.index;
                        choice.voice_name = extract.voices[b.index];
                        closeFilter();
                        append(filtred());
                    } else if (a.stype == 'season') {
                        choice.season = b.index;
                        buildExtract({ isSerial: extract.isSerial, titleName: extract.titleName, items: extract.items });
                        closeFilter();
                        append(filtred());
                    } else if (a.stype == 'quality') {
                        forcedQuality = b.key;
                        buildFilter();
                        closeFilter();
                    }
                } else if (type == 'sort') {
                    changeSource(a.source);
                }
            };

            filter.render().find('.filter--sort span').text('Источник');
            files.appendHead(filter.render());
            files.appendFiles(scroll.render());

            this.search();
            return this.render();
        };

        this.start = function (first_select) {
            if (first_select || !last) {
                var last_views = scroll.render().find('.selector.online').find('.torrent-item__viewed').parent().last();
                if (object.movie && object.movie.number_of_seasons && last_views.length) last = last_views.eq(0)[0];
                else last = scroll.render().find('.selector').eq(0)[0] || filter.render().find('.selector').eq(0)[0];
            }
			
if (object.movie) Lampa.Background.immediately(Lampa.Utils.cardImgBackground(object.movie));
Lampa.Controller.add('content', {
toggle: function () {
Lampa.Controller.collectionSet(scroll.render(), files.render());
Lampa.Controller.collectionFocus(last || false, scroll.render());
},
up: function () {
if (Navigator.canmove('up')) Navigator.move('up');
else Lampa.Controller.toggle('head');
},
down: function () {
Navigator.move('down');
},
right: function () {
if (Navigator.canmove('right')) Navigator.move('right');
else filter.show(Lampa.Lang.translate('title_filter') || 'Фильтр', 'filter');
},
left: function () {
if (Navigator.canmove('left')) Navigator.move('left');
else Lampa.Controller.toggle('menu');
},
back: this.back
});
if (inActivity()) Lampa.Controller.toggle('content');
};
this.render = function () {
return files.render();
};
this.back = function () {
Lampa.Activity.backward();
};
this.pause = function () { };
this.stop = function () { };
this.destroy = function () {
destroyed = true;
networks.forEach(function (n) { try { n.clear(); } catch (e) { } });
files.destroy();
scroll.destroy();
networks = null;
};
}

    // ------------------------------------------------------------------
    // Кнопка на карточке фильма
    // ------------------------------------------------------------------

    var BUTTON_HTML =
        '<div class="full-start__button selector view--online lordfilm--button" data-subtitle="кино и аниме CDN">' +
        '  <svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v12h14V6H5zm4 2.5 6 3.5-6 3.5v-7z"/></svg>' +
        '  <span>CDN</span>' +
        '</div>';

    function openLordFilm(movie) {
        var card = Object.assign({}, movie);
        if (!card.title) card.title = card.name || '';
        if (!card.original_title) card.original_title = card.original_name || card.title;

        ensureTemplates();
        Lampa.Component.add('cdn_online', component);
        Lampa.Activity.push({
            url: '',
            title: 'CDN',
            component: 'cdn_online',
            search: card.title,
            search_one: card.title,
            search_two: card.original_title,
            movie: card,
            page: 1
        });
    }

    function addButton(e) {
        if (!flagOn(KEY_BTN, true)) return;
        var body = (e.object && e.object.activity && e.object.activity.render()) || e.body;
        if (!body || !body.length) return;
        if (body.find('.lordfilm--button').length) return;

        var btn = $(BUTTON_HTML);
        btn.on('hover:enter', function () {
            openLordFilm(e.data.movie);
        });

        // после online_mod / free-online, иначе после торрентов, иначе в контейнер
        var modbtn = body.find('.view--online_mod');
        var freebtn = body.find('.free-online--button');
        var torrent = body.find('.view--torrent');
        var container = body.find('.buttons--container');
        if (modbtn.length) modbtn.after(btn);
        else if (freebtn.length) freebtn.after(btn);
        else if (torrent.length) torrent.after(btn);
        else if (container.length) container.append(btn);
        else body.find('.full-start-new__buttons').append(btn);
    }

    // ------------------------------------------------------------------
    // Настройки
    // ------------------------------------------------------------------

    function registerSettings() {
        Lampa.SettingsApi.addComponent({
            component: 'lordfilm',
            name: 'CDN',
            icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm5 4.5 6 3.5-6 3.5v-7z"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_BTN, type: 'trigger', default: true },
            field: {
                name: 'Кнопка «CDN» на карточке',
                description: 'Показывать кнопку рядом с торрентами'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_QUALITY, type: 'select', default: 'auto',
                values: {
                    'auto': 'Авто (HLS / лучшее)',
                    'uhd': '4K/UHD',
                    '1080': '1080p',
                    '480': '480p',
                    '360': '360p'
                }
            },
            field: {
                name: 'Предпочитаемое качество',
                description: 'В режиме Авто сначала выбирается HLS; если его нет — максимальное разрешение'
            }
        });
    }

    // ------------------------------------------------------------------
    // Запуск
    // ------------------------------------------------------------------

     function init() {
        Lampa.Component.add('cdn_online', component);
        try {
            Lampa.Manifest.plugins = {
                type: 'video',
                version: '1.1.0',
                name: 'CDN',
                description: 'Кино и аниме CDN',
                component: 'cdn_online'
            };
        } catch (e) { }
        registerSettings();

        Lampa.Listener.follow('full', function (e) {
            if (e.type == 'complite') addButton(e);
        });

        // карточка уже открыта (плагин догрузился позже)
        try {
            var active = Lampa.Activity.active();
            if (active && active.component == 'full' && active.card) {
                addButton({
                    body: active.activity.render(),
                    data: { movie: active.card }
                });
            }
        } catch (e) { }

        console.log('LordFilmOnline', 'init, api:', PLAPI, 'pub:', PUB);
    }

    // внутренности для тестов
    window.lordfilm_online_internal = {
        norm: norm,
        isSerialCard: isSerialCard,
        flagOn: flagOn,
        voiceLabel: voiceLabel,
        sourcesToQuality: sourcesToQuality,
        pickQuality: pickQuality,
        playlistUrlImdb: playlistUrlImdb,
        playlistUrlKp: playlistUrlKp,
        videoUrl: videoUrl,
        PLAPI: PLAPI,
        PUB: PUB
    };

    if (window.appready) init();
    else {
        Lampa.Listener.follow('app', function (e) {
            if (e.type == 'ready') init();
        });
    }
})();

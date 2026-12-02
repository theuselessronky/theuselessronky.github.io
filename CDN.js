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

    window.addEventListener('error', function (e) {
        Noty.show('JS: ' + (e && e.message ? e.message : 'ошибка скрипта'), { time: 8000 });
    });

    var KEY_QUALITY = 'lordfilm_quality';   // предпочитаемое качество
    var KEY_SOURCE = 'lordfilm_source';     // выбранный источник
    var KEY_MIRROR_ANILIBRIA = 'cdn_mirror_anilibria';
    var KEY_MIRROR_ANIMEVOST = 'cdn_mirror_animevost';
    var KEY_MIRROR_ANIMEVOST_ANDROID = 'cdn_mirror_animevost_android';
    var KEY_MIRROR_LORDFILM = 'cdn_mirror_lordfilm';
    var KEY_MIRROR_SHIKIMORI = 'cdn_mirror_shikimori';
    var KEY_REZKA_MIRROR = 'cdn_rezka_mirror';
    var KEY_REZKA_NAME = 'cdn_rezka_name';
    var KEY_REZKA_PASS = 'cdn_rezka_password';
    var KEY_REZKA_COOKIE = 'cdn_rezka_cookie';
    var KEY_FILMIX_TOKEN = 'cdn_filmix_token';
    var KEY_FILMIX_DEVID = 'cdn_filmix_devid';
    var KEY_MIRROR_FILMIX = 'cdn_mirror_filmix';
    var KEY_FILMIX_GOODHOST = 'cdn_filmix_goodhost';
    var KEY_ANIMEVOST_GOODHOST = 'cdn_animevost_goodhost';
    var KEY_REZKA_GOODHOST = 'cdn_rezka_goodhost';

    var PLAPI = 'https://' + 'plapi.' + 'cdnvideohub.com' + '/api/v1';
    var FILMIX_APP_HOSTS = ['https://' + 'filmixapp.vip', 'http://' + 'filmixapp.cyou'];
    var FILMIX_SITE_HOST = 'https://' + 'filmix.gg';
    var filmixHostIdx = 0;

    function getFilmixHosts() {
        var first = cleanBaseUrl(Storage.get(KEY_MIRROR_FILMIX, ''), FILMIX_APP_HOSTS[1]);
        return [first, FILMIX_APP_HOSTS[1], FILMIX_APP_HOSTS[0], 'https://' + 'fxapp.biz'].filter(function (h, i, a) { return a.indexOf(h) === i; });
    }

    function filmixAppHost() {
        return getFilmixHosts()[filmixHostIdx % getFilmixHosts().length];
    }
    var BASE_UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/153.0.0.0 Safari/537.36';
    var FILMIX_UA = 'okhttp/3.10.0';

    function randomHex(len) {
        var s = '', chars = '0123456789abcdef';
        for (var i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * 16));
        return s;
    }

    function randomId(len) {
        var s = '', chars = '0123456789abcdefghijklmnopqrstuvwxyz';
        for (var i = 0; i < len; i++) s += chars.charAt(Math.floor(Math.random() * chars.length));
        return s;
    }

    var filmixState = {
        maxQuality: 480,
        checked: false,
        devId: String(Storage.get(KEY_FILMIX_DEVID, '') || '').trim() || randomHex(16)
    };

    function getRezkaMirror() {
        var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
        var dft = isAndroid ? 'https://' + 'rezka.fi' : 'https://' + 'rezka.ag';
        var saved = cleanBaseUrl(Storage.get(KEY_REZKA_MIRROR, ''), '');
        var good = cleanBaseUrl(Storage.get(KEY_REZKA_GOODHOST, ''), '');
        var pick = good || saved || dft;
        var dead = ['hdrezka.sb', 'rezkafilm.co'];
        for (var d = 0; d < dead.length; d++) {
            if (pick.indexOf(dead[d]) !== -1) { console.warn('[CDN] rezka: зеркало ' + dead[d] + ' мёртвое, беру ' + dft); return dft; }
        }
        if (!isAndroid && !good && pick.indexOf('rezka.fi') !== -1) {
            console.warn('[CDN] rezka: rezka.fi не отвечает через прокси на вебе, беру rezka.ag');
            return 'https://' + 'rezka.ag';
        }
        return pick;
    }

    function filmixQueryParams(devId, token) {
        return '?user_dev_id=' + devId + '&user_dev_name=Xiaomi&user_dev_token=' + (token == null ? '' : token) + '&user_dev_vendor=Xiaomi&user_dev_os=14&user_dev_apk=2.2.0&app_lang=ru-rRU';
    }
    var MOD_PROXY_1 = 'https://' + 'cors.nb557.' + 'workers.dev/';
    var MOD_PROXY_2 = 'https://' + 'cors.fx666.' + 'workers.dev/';

    function modProxyEnc2t(rawUrl, extraParams, force, pickProxy) {
        var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
        if (isAndroid && !force) return rawUrl;
        var prox = pickProxy === 1 ? MOD_PROXY_1 : pickProxy === 2 ? MOD_PROXY_2 : MOD_PROXY_2;
        var pos = rawUrl.indexOf('/');
        if (pos !== -1 && rawUrl.charAt(pos + 1) === '/') pos++;
        var part1 = pos !== -1 ? rawUrl.substring(0, pos + 1) : '';
        var part2 = pos !== -1 ? rawUrl.substring(pos + 1) : rawUrl;
        return prox + 'enc/' + encodeURIComponent(btoa((extraParams || '') + part1)) + '/' + part2;
    }

    var PUB_LORDFILM = 157;                 // publisher id LordFilm
    var PUB_SHIKIMORI = 3058;               // publisher id Shikimori
    var PUB = PUB_LORDFILM;

    function cleanBaseUrl(u, dft) {
        var val = String(u || '').trim().replace(/\/+$/, '');
        if (!val) return dft;
        if (val.indexOf('http') !== 0) val = 'https://' + val;
        return val;
    }

    function getAnimevostApi() {
        var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
        var mirrorKey = isAndroid && String(Storage.get(KEY_MIRROR_ANIMEVOST_ANDROID, '') || '').trim() ? KEY_MIRROR_ANIMEVOST_ANDROID : KEY_MIRROR_ANIMEVOST;
        var base = cleanBaseUrl(Storage.get(mirrorKey, ''), 'https://' + 'api.animevost.org');
        return base.indexOf('/v1') !== -1 ? base : base + '/v1';
    }

    var ANIMEVOST_API_FALLBACKS = [
        'https://' + 'api.animevost.org/v1',
        'https://' + 'api.vost.pw/v1',
        'https://' + 'api.v7.vost.pw/v1',
        'https://' + 'api.animevost-rf.com/v1',
        'https://' + 'api.animevost.tv/v1'
    ];

    function animevostHosts() {
        var good = String(Storage.get(KEY_ANIMEVOST_GOODHOST, '') || '').trim();
        var list = ANIMEVOST_API_FALLBACKS.slice();
        if (good) {
            list = list.filter(function (h) { return h !== good; });
            list.unshift(good);
        }
        return list;
    }

    function getAnilibriaApi() {
        var base = cleanBaseUrl(Storage.get(KEY_MIRROR_ANILIBRIA, ''), 'https://' + 'api.anilibria.app');
        return base.indexOf('/api/v1') !== -1 ? base : base + '/api/v1';
    }

    function getShikimoriApi() {
        var base = cleanBaseUrl(Storage.get(KEY_MIRROR_SHIKIMORI, ''), 'https://' + 'shikimori.io');
        return base.indexOf('/api') !== -1 ? base : base + '/api';
    }

    function getLordfilmMirror() {
        return cleanBaseUrl(Storage.get(KEY_MIRROR_LORDFILM, ''), 'https://' + 'lordfilm-baza.info');
    }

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

    /** GET JSON через Lampa.Reguest**/
    function getJson(url, call, error, customTimeout) {
        var net = new Lampa.Reguest();
        net.timeout(customTimeout || 20000);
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
        net.timeout(customTimeout || 6000);
        net.silent(url, function (data) {
            call(typeof data === 'string' ? data : JSON.stringify(data));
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
        var isShiki = sourceName === 'shikimori';
        var activePub = isShiki ? PUB_SHIKIMORI : PUB_LORDFILM;
        var activeMirror = getLordfilmMirror();

        if (isShiki) {
            var qTitle = card._priorityQuery || card.title || card.name || card.original_title || card.original_name || '';
            qTitle = qTitle.replace(/\s+\d{4}$/, '').trim();
            if (!qTitle) return error && error('нет названия для поиска');

            var wantNames = [card.title, card.name, card.original_title, card.original_name].filter(Boolean).map(norm);
            var shikiUrl = getShikimoriApi() + '/animes?search=' + encodeURIComponent(qTitle) + '&limit=10';

            var netShiki = getJson(shikiUrl, function (list) {
                if (!list || !(list instanceof Array) || !list.length) {
                    return error && error('на Shikimori не найдено');
                }
                var matched = list.filter(function (a) {
                    var r = norm(a.russian);
                    var n = norm(a.name);
                    return wantNames.some(function (w) {
                        return (r && r === w) || (n && n === w);
                    });
                });
                var z = 0;
                var picked = matched.length ? matched[z] : list[z];
                if (!picked || !picked.id) return error && error('на Shikimori не найдено');

                call({
                    url: playlistUrlAggr(picked.id, 'mali', PUB_SHIKIMORI),
                    idKey: 'mali:' + picked.id
                });
            }, function () {
                error && error('API Shikimori не ответил');
            }, 6000);
            if (networks) networks.push(netShiki);
            return;
        }

        // Для LordFilm пробуем сначала прямой IMDB
        var imdb = String(card.imdb_id || '').replace(/^tt0*/, '');
        if (imdb) return call({ url: playlistUrlImdb(imdb, activePub), idKey: 'imdb:' + imdb });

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
                    if (id) return call({ url: playlistUrlImdb(id, activePub), idKey: 'imdb:' + id });
                    mirrorFallback();
                });
                return;
            } catch (e) { }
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
			var firstAttempt = attempts.length ? attempts[0] : '';
			if (i >= attempts.length) return error && error(Lampa.Lang.translate('online_mod_query_start') + ' (' + firstAttempt + ') ' + Lampa.Lang.translate('online_mod_query_end'));

                var net = getText(activeMirror + '/index.php?do=search', function (html) {
                    var links = extractPageLinks(html);
                    if (!links.length) return tryQuery(i + 1);
                    tryPages(links, 0, function (titleId, pub, aggr) {
                        var finalAggr = aggr || 'kp';
                        var finalPub = pub || activePub;
                        call({
                            url: playlistUrlAggr(titleId, finalAggr, finalPub),
                            idKey: finalAggr + ':' + titleId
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
    // Компонент в классическом стиле
    // ------------------------------------------------------------------

    function isAnimeCard(card) {
        if (!card) return false;
        var txt = '';
        (card.genres || []).forEach(function (g) { txt += ' ' + String(g && (g.name || g.title || g) || '').toLowerCase(); });
        var countries = card.countries || card.production_countries || [];
        var cty = '';
        countries.forEach(function (c) {
            cty += ' ' + String(c && (c.name || c.iso_3166_1 || c) || '').toLowerCase();
        });
        if (Array.isArray(card.origin_country)) {
            card.origin_country.forEach(function (c) { cty += ' ' + String(c).toLowerCase(); });
        }
        // Данных о жанрах и стране нет вообще — не скрываем источники
        if (!card.genres && !countries.length && !card.origin_country && !card.original_language) return true;
        var isAnimeGenre = txt.indexOf('аниме') !== -1 || txt.indexOf('anime') !== -1;
        var isToon = txt.indexOf('мульт') !== -1 || txt.indexOf('анимац') !== -1 || txt.indexOf('animat') !== -1;
        var isAsia = cty.indexOf('япон') !== -1 || cty.indexOf('japan') !== -1 ||
            cty.indexOf('корей') !== -1 || cty.indexOf('korea') !== -1 ||
            cty.indexOf('кита') !== -1 || cty.indexOf('china') !== -1 ||
            ['ja', 'ko', 'zh'].indexOf(String(card.original_language || '')) !== -1;
        return isAnimeGenre || (isToon && isAsia);
    }

    function component(object) {
        var _this = this;
        var scroll = new Lampa.Scroll({
            mask: true,
            over: true
        });
        var files = new Lampa.Explorer(object);
        var filter = new Lampa.Filter(object);

        var ALL_SOURCES = [
            { name: 'filmix', title: 'Filmix' },
            { name: 'rezka', title: 'HDrezka' },
            { name: 'rutube', title: 'Rutube' },
            { name: 'anilibria', title: 'AniLibria' },
            { name: 'animevost', title: 'AnimeVost' },
            { name: 'lordfilm', title: 'LordFilm' },
            { name: 'shikimori', title: 'Shikimori' }
        ];

        // Аниме-источники показываем только для аниме-карточек
        var ANIME_ONLY = ['anilibria', 'animevost', 'shikimori'];
        var cardIsAnime = isAnimeCard(object.movie);
        var SOURCES = ALL_SOURCES.filter(function (s) {
            return cardIsAnime || ANIME_ONLY.indexOf(s.name) === -1;
        });

        var currentSource = Storage.get(KEY_SOURCE, 'filmix');
        if (!SOURCES.some(function (s) { return s.name === currentSource; })) currentSource = 'filmix';

        var last;
        var destroyed = false;
        var networks = [];
        var contextmenu_all = [];
        var forcedQuality = '';
        var idKey = '';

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
            if (currentSource === 'rezka') return getRezkaStream(element, call, error);
            if (currentSource === 'rutube') return getRutubeStream(element, call, error);
            if (element.stream) return call(element);

            var net = getJson(videoUrl(element.vkId), function (data) {
                if (destroyed) return;
                var qualities = sourcesToQuality(data && data.sources);
                var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
                var pick = pickQuality(qualities, pref);
                if (!pick) return error();
                element.stream = pick.url;
                element.qualitys = qualities;
                call(element);
            }, function () {
                if (!destroyed) error();
            });
            networks.push(net);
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
}, function (err) {
element.loading = false;
loading(false);
Noty.show(sourceTitle(currentSource) + ': не удалось получить поток' + (err ? ' (' + String(err).trim() + ')' : ''), { time: 4000 });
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
    var relUrl = getAnilibriaApi() + '/anime/releases/' + encodeURIComponent(releaseId) + '?_cd=' + Date.now();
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
                voiceType: '',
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

        console.warn('[CDN] anilibria: entries=' + (entries ? entries.length : 'null') + ', items=' + (mappedItems ? mappedItems.length : 'null'));
        append(entries);
    }, function (a) {
        console.warn('[CDN] anilibria: ошибка релиза', a);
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
        if (c.episodes_total) info.push('Эпизодов: ' + c.episodes_total);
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
    console.warn('[CDN] anilibria: запуск поиска, запрос=' + String(object.search || (searchMovie && (searchMovie.title || searchMovie.name)) || ''));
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

var url = getAnilibriaApi() + '/app/search/releases?query=' + encodeURIComponent(select_title) + '&_cd=' + Date.now();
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

function loadAnimevostRelease(item, fallbackTitle) {
    var api = getAnimevostApi();
    var animevostRetryDone = false;

    function onLoad(raw) {
        if (destroyed) return;
        loading(false);
        var list;
        try { list = JSON.parse(raw); } catch (e) { list = null; }
        if (!list || !(list instanceof Array) || !list.length) {
            // Ответ есть, но не JSON — вероятно, страница блокировки провайдера. Повторяем через прокси
            if (!animevostRetryDone) {
                animevostRetryDone = true;
					var netR = getText(modProxyEnc2t(ANIMEVOST_API_FALLBACKS[0] + '/playlist', '', true), onLoad, function () {
                    if (!destroyed) empty('Не удалось загрузить плейлист AnimeVost.');
                }, 'id=' + encodeURIComponent(item.id), 8000);
                networks.push(netR);
                return;
            }
            return empty('В релизе AnimeVost нет доступных серий.');
        }

        idKey = 'animevost:' + item.id;

        function epNumOf(name, idx) {
            var nums = String(name || '').match(/\d+/g);
            return (nums && nums.length ? parseInt(nums[nums.length - 1], 10) : 0) || (idx + 1);
        }

        list.sort(function (a, b) {
            return epNumOf(a.name, 0) - epNumOf(b.name, 0);
        });

        var mappedItems = list.map(function (ep, idx) {
            var qMap = {};
            if (ep.hd) qMap['720p'] = ep.hd;
            if (ep.std) qMap['480p'] = ep.std;
            var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
            var pick = pickQuality(qMap, pref);

            return {
                vkId: 'av_' + item.id + '_' + (epNumOf(ep.name, idx)),
                season: 1,
                episode: epNumOf(ep.name, idx),
                voiceStudio: 'AnimeVost',
                voiceType: '',
                _directStream: pick ? pick.url : '',
                _directQualities: qMap
            };
        }).filter(function (it) { return Boolean(it._directStream); });

        if (!mappedItems.length) {
            return empty('Потоки AnimeVost недоступны.');
        }

        var z = 0;
        var titleParts = String(item.title || fallbackTitle || '').split('/');
        buildExtract({
            isSerial: mappedItems.length > 1,
            titleName: (titleParts[z] || fallbackTitle || '').trim(),
            items: mappedItems
        });

        var entries = filtred();
        entries.forEach(function (entry) {
            var found = mappedItems.filter(function (m) { return m.vkId === entry.vkId; })[z];
            if (found) {
                entry.stream = found._directStream;
                entry.qualitys = found._directQualities;
            }
        });

        append(entries);
    }

    function tryPlaylistDomain() {
        var hosts = animevostHosts();
        var d = hosts[Math.min(plIdx, hosts.length - 1)];
        plIdx++;
        if (plIdx > hosts.length) {
            return empty('Не удалось загрузить плейлист AnimeVost (резервные пути тоже).');
        }
        console.warn('[CDN] animevost: плейлист, домен ' + d);
        var netD = getText(modProxyEnc2t(d + '/playlist', '', true), function (raw) {
            Storage.set(KEY_ANIMEVOST_GOODHOST, d);
            onLoad(raw);
        }, tryPlaylistDomain, 'id=' + encodeURIComponent(item.id), 8000);
        networks.push(netD);
    }
    var plIdx = 0;
    var net = getText(api + '/playlist', onLoad, tryPlaylistDomain, 'id=' + encodeURIComponent(item.id), 8000);
    networks.push(net);
}

function showAnimevostSimilars(items, fallbackTitle) {
    reset();
    buildFilter();
    var z = 0;
    var one = 1;
    items.forEach(function (c) {
        var rawTitle = String(c.title || fallbackTitle || '').trim();
        rawTitle = rawTitle.replace(/\s*\/\s*\{.*$/, '').trim();
        var parts = rawTitle.split('/');
        var mainTitle = (parts[z] || fallbackTitle).trim().replace(/\s*\[[^\]]*\]\s*$/, '').trim();
        var altTitle = (parts[one] || '').trim();
        var info = [];
        if (altTitle) info.push(altTitle);
        var epM = rawTitle.match(/\[.*?из (\d+)\]/);
        if (epM) info.push('Серий: ' + epM[1]);

        var folder = Lampa.Template.get('cdn_mod_folder', {
            title: mainTitle,
            quality: c.year ? String(c.year).slice(0, 4) : '----',
            info: info.length ? ' / ' + info.join(' / ') : ''
        });

        folder.on('hover:enter', function () {
            _this.activity.loader(true);
            reset();
            loadAnimevostRelease(c, mainTitle);
        }).on('hover:focus', function (e) {
            last = e.target;
            scroll.update($(e.target), true);
        });

        scroll.append(folder);
    });
    loading(false);
    _this.start(true);
}

function searchAnimevost(searchMovie) {
    var title = searchMovie._priorityQuery || object.search || searchMovie.title || searchMovie.name || '';
    title = title.replace(/\s+\d{4}$/, '').trim();
    if (!title) return empty('Нет названия для поиска в AnimeVost.');

    var api = getAnimevostApi();

    function handleAnimevostResult(raw) {
        if (destroyed) return;
        var res;
        try { res = JSON.parse(raw); } catch (e) { res = null; }
        var items = (res && res.data) || [];
        if (!items.length) {
            return empty('По запросу (' + title + ') в AnimeVost нет результатов.');
        }
        if (items.length === 1) {
            var z = 0;
            return loadAnimevostRelease(items[z], title);
        }
        showAnimevostSimilars(items, title);
    }

    function animevostFallback() {
        if (destroyed) return;
        var apiIdx = 0;
        function tryApiDomain() {
            if (apiIdx >= ANIMEVOST_API_FALLBACKS.length) {
                return empty('API AnimeVost не ответил ни по одному домену. Домен заблокирован вашей сетью — попробуйте VPN или другое зеркало.');
            }
            var d = animevostHosts()[apiIdx++];
            console.warn('[CDN] animevost: пробую домен ' + d);
            var netD = getText(modProxyEnc2t(d + '/search', '', true), function (raw) {
                Storage.set(KEY_ANIMEVOST_GOODHOST, d);
                handleAnimevostResult(raw);
            }, function () {
                console.warn('[CDN] animevost: домен не ответил: ' + d);
                tryApiDomain();
            }, 'name=' + encodeURIComponent(title), 8000);
            networks.push(netD);
        }
        tryApiDomain();
    }

    var net = getText(api + '/search', handleAnimevostResult, animevostFallback, 'name=' + encodeURIComponent(title), 8000);
    networks.push(net);
}

function parseZetflixPlaylistStr(str) {
    var pl = [];
    if (!str || str.indexOf('[') !== 0) return pl;
    str.substring(1).split(/, *\[/).forEach(function (item) {
        item = item.trim();
        if (item.charAt(item.length - 1) === ',') item = item.slice(0, -1).trim();
        var end = item.indexOf(']');
        if (end >= 0) {
            var label = item.substring(0, end).trim();
            var links = item.substring(end + 1)
                .split(/\s+or\s+|#|,\s*(?=http)/)
                .map(function (l) { return l.trim().replace(/^http:\/\//i, 'https://'); })
                .filter(Boolean);
            if (links.length) pl.push({ label: label, links: links });
        }
    });
    return pl;
}

var savedFxDevId = String(Storage.get(KEY_FILMIX_DEVID, '') || '').trim();
if (!savedFxDevId || savedFxDevId.length !== 16) {
    savedFxDevId = randomHex(16);
    Storage.set(KEY_FILMIX_DEVID, savedFxDevId);
}

function searchFilmix(searchMovie) {
    var title = searchMovie._priorityQuery || object.search || searchMovie.title || searchMovie.name || '';
    title = title.replace(/\s+\d{4}$/, '').trim();
    if (!title) return empty('Нет названия для поиска в Filmix.');

    var token = String(Storage.get(KEY_FILMIX_TOKEN, '') || '').trim();
    var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
    var headers = isAndroid ? { 'User-Agent': FILMIX_UA } : {};

    function checkProfile(done) {
        if (filmixState.checked || !token) {
            filmixState.checked = true;
            return done();
        }
        filmixState.checked = true;
        var netP = new Lampa.Reguest();
        netP.timeout(8000);
        netP["native"](fxUrl(filmixAppHost() + '/api/v2/user_profile' + filmixQueryParams(filmixState.devId, token)), function (rawFound) {
            var found = rawFound;
            if (typeof found === 'string') {
                try { found = JSON.parse(found); } catch (e) { found = null; }
            }
            if (found && found.user_data) {
                filmixState.maxQuality = 720;
                if (found.user_data.is_pro) filmixState.maxQuality = 1080;
                if (found.user_data.is_pro_plus) filmixState.maxQuality = 2160;
            }
            done();
        }, function () { done(); }, 8000);
    }

    var fxProxEnc = 'param/User-Agent=' + encodeURIComponent(FILMIX_UA) + '/';
    function fxUrl(u) { return modProxyEnc2t(u, fxProxEnc); }
	    function fxAppGet(suffix, success, error, timeout) {
        var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
        var reqHeaders = isAndroid ? { 'User-Agent': FILMIX_UA } : {};
        var net = new Lampa.Reguest();
        net.timeout(timeout || 8000);
        var hosts = getFilmixHosts();
        var goodHost = String(Storage.get(KEY_FILMIX_GOODHOST, '') || '').trim();
        if (goodHost) {
            hosts = hosts.filter(function (h) { return h !== goodHost; });
            hosts.unshift(goodHost);
        }
        function tryProxied() {
            // последний резерв: принудительный прокси (нужен на Android, когда домены API не отвечают напрямую)
            if (!isAndroid) {
                if (error) error();
                return;
            }
            net["native"](modProxyEnc2t(hosts[0] + suffix, fxProxEnc, true), function (data) {
                if (destroyed) return;
                filmixHostIdx = 0;
                success(data);
            }, function () {
                if (error) error();
            }, false, { headers: reqHeaders });
        }
        function tryHost(i) {
            if (i >= hosts.length) {
                tryProxied();
                return;
            }
            net["native"](fxUrl(hosts[i] + suffix), function (data) {
                if (destroyed) return;
                filmixHostIdx = i; // запоминаем рабочий хост
                Storage.set(KEY_FILMIX_GOODHOST, hosts[i]);
                success(data);
            }, function () {
                tryHost(i + 1);
            }, false, { headers: reqHeaders });
        }

        tryHost(0);
        networks.push(net);
    }

    function openPost(postId) {
        var t0 = Date.now();
        console.warn('[CDN] filmix: открываю релиз, хост ' + (Storage.get(KEY_FILMIX_GOODHOST, '') || 'первый из списка'));
        fxAppGet('/api/v2/post/' + postId + filmixQueryParams(filmixState.devId, token || 'aaaabbbbccccddddeeeeffffaaaabbbb'), function (found) {
            console.warn('[CDN] filmix: релиз получен за ' + (Date.now() - t0) + ' мс');
            if (destroyed) return;
            loading(false);
            var pl = (found && found.player_links) || {};
            var mappedItems = [];
            var maxQ = filmixState.maxQuality;

            if (pl.playlist && Object.keys(pl.playlist).length > 0) {
                var sIdx = 0;
                for (var sKey in pl.playlist) {
                    sIdx++;
                    var sObj = pl.playlist[sKey];
                    for (var vKey in sObj) {
                        var epsObj = sObj[vKey];
                        var eIdx = 0;
                        for (var eKey in epsObj) {
                            eIdx++;
                            var epFile = epsObj[eKey];
                            var quals = (epFile.qualities || []).filter(function (q) { return !isNaN(q) && q <= maxQ; }).sort(function (a, b) { return b - a; });
                            var z = 0;
                            if (!quals.length) continue;
                            var qMap = {};
                            var cleanEpLink = String(epFile.link || '').replace(/^http:\/\//i, 'https://');
                            quals.forEach(function (q) { qMap[q + 'p'] = cleanEpLink.replace(/%s(\.mp4)/i, q + '$1'); });
							var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
                            var pick = pickQuality(qMap, pref);
                            var sNum = parseInt(sKey, 10) || sIdx;
                            var eNum = parseInt(eKey, 10) || eIdx;

                            mappedItems.push({
                                vkId: 'fx_' + postId + '_s' + sNum + '_e' + eNum + '_' + vKey,
                                season: sNum,
                                episode: eNum,
                                voiceStudio: vKey,
                                voiceType: '',
                                _directStream: pick ? pick.url : '',
                                _directQualities: qMap
                            });
                        }
                    }
                }
            } else if (pl.movie && Object.keys(pl.movie).length > 0) {
                for (var mId in pl.movie) {
                    var mFile = pl.movie[mId];
                    var rawLink = mFile.link || '';
                    var mQuals = rawLink.match(/\[([\d,]*)\]\.mp4/i);
                    var one = 1;
                    var qList = mQuals ? mQuals[one].split(',').map(function (q) { return parseInt(q, 10); }).filter(function (q) { return !isNaN(q) && q <= maxQ; }).sort(function (a, b) { return b - a; }) : [maxQ];
                    if (!qList.length) continue;
                    var templateUrl = rawLink.replace(/\[[\d,]*\](\.mp4)/i, '%s$1');
                    var qMapM = {};
                    var cleanTplUrl = String(templateUrl || '').replace(/^http:\/\//i, 'https://');
                    qList.forEach(function (q) { qMapM[q + 'p'] = cleanTplUrl.replace(/%s(\.mp4)/i, q + '$1'); });
                    var prefM = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
                    var pickM = pickQuality(qMapM, prefM);

                    mappedItems.push({
                        vkId: 'fx_' + postId + '_m' + mId,
                        season: 1,
                        episode: 1,
                        voiceStudio: mFile.translation || 'Озвучка',
                        voiceType: '',
                        _directStream: pickM ? pickM.url : '',
                        _directQualities: qMapM
                    });
                }
            }

            if (!mappedItems.length) {
                return empty('В Filmix нет доступных потоков.');
            }

            idKey = 'filmix:' + postId;
            var isSerial = Boolean(pl.playlist && Object.keys(pl.playlist).length > 0);
            buildExtract({
                isSerial: isSerial,
                titleName: found.title || title,
                items: mappedItems
            });

            var z = 0;
            var entries = filtred();
            entries.forEach(function (entry) {
                var m = mappedItems.filter(function (it) { return it.vkId === entry.vkId; })[z];
                if (m) {
                    entry.stream = m._directStream;
                    entry.qualitys = m._directQualities;
                }
            });
            append(entries);
        }, function () {
            if (!destroyed) empty('Filmix не ответил при загрузке релиза.');
        }, 12000);
    }

    function showFilmixResults(list) {
        if (!list || !(list instanceof Array) || !list.length) {
            return empty('По запросу (' + title + ') в Filmix нет результатов.');
        }
        var z = 0;
        if (list.length === 1) return openPost(list[z].id);
        if (isAnimeCard(object.movie)) {
            scroll.append($('<div class="cdn-hint" style="padding: 0.5em 1.5em; opacity: 0.55; font-size: 0.9em">Filmix чаще всего ограничивает аниме-сериалы по просьбе правообладателя</div>'));
        }

        reset();
        buildFilter();
        list.forEach(function (c) {
            var folder = Lampa.Template.get('cdn_mod_folder', {
                title: c.title || title,
                quality: c.year ? String(c.year) : '----',
                info: c.original_title ? ' / ' + c.original_title : ''
            });
            folder.on('hover:enter', function () {
                _this.activity.loader(true);
                reset();
                openPost(c.id);
            }).on('hover:focus', function (e) {
                last = e.target;
                scroll.update($(e.target), true);
            });
            scroll.append(folder);
        });
        loading(false);
        _this.start(true);
    }

    checkProfile(function () {
        var cleanQ = title.replace(/[\s.,:;’'`!?]+/g, ' ').trim();

        function requestSuggestions(url, isProxied) {
            var netSite = new Lampa.Reguest();
            netSite.timeout(10000);
            netSite["native"](url, function (json) {
                if (destroyed) return;
                if (typeof json === 'string') { try { json = JSON.parse(json); } catch (e) { json = null; } }
                if (json && json.posts) { console.warn('[CDN] filmix suggestions ок, постов: ' + (json.posts.length || 0)); return addFxResults(json.posts); }
                console.warn('[CDN] filmix suggestions (' + (isProxied ? 'proxy' : 'direct') + '): пусто или неожиданный формат');
                if (isProxied) addFxResults([]);
                else requestSuggestions(modProxyEnc2t(FILMIX_SITE_HOST + '/api/v2/suggestions?search_word=' + encodeURIComponent(cleanQ),
                    'param/Origin=' + encodeURIComponent(FILMIX_SITE_HOST) + '/param/Referer=' + encodeURIComponent(FILMIX_SITE_HOST + '/') + '/param/User-Agent=' + encodeURIComponent(BASE_UA) + '/'), true);
               }, function () {
                if (destroyed) return;
                if (isProxied) console.warn('[CDN] filmix suggestions: прямой и прокси не ответили');
                if (isProxied) addFxResults([]);
                else requestSuggestions(modProxyEnc2t(FILMIX_SITE_HOST + '/api/v2/suggestions?search_word=' + encodeURIComponent(cleanQ),
                    'param/Origin=' + encodeURIComponent(FILMIX_SITE_HOST) + '/param/Referer=' + encodeURIComponent(FILMIX_SITE_HOST + '/') + '/param/User-Agent=' + encodeURIComponent(BASE_UA) + '/'), true);
            }, false, { headers: { 'X-Requested-With': 'XMLHttpRequest' } });
            networks.push(netSite);
        }

        // Основной поиск (API) + всегда дополнительный запрос к сайту (suggestions) — объединяем результаты
        var fxMerged = [];
        var fxSeen = {};
        var fxPending = 2;
        function addFxResults(list) {
            (list || []).forEach(function (it) {
                if (it && it.id != null && !fxSeen[it.id]) {
                    fxSeen[it.id] = true;
                    fxMerged.push(it);
                }
            });
            if (--fxPending <= 0) showFilmixResults(fxMerged);
        }

        fxAppGet('/api/v2/search' + filmixQueryParams(filmixState.devId, token || 'aaaabbbbccccddddeeeeffffaaaabbbb') + '&story=' + encodeURIComponent(cleanQ), function (list) {
            if (destroyed) return;
            addFxResults(list instanceof Array ? list : []);
        }, function () {
            if (!destroyed) addFxResults([]);
        }, 10000);

        var fxAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
        var sugEnc = 'param/Origin=' + encodeURIComponent(FILMIX_SITE_HOST) + '/param/Referer=' + encodeURIComponent(FILMIX_SITE_HOST + '/') + '/param/User-Agent=' + encodeURIComponent(BASE_UA) + '/';
        requestSuggestions(modProxyEnc2t(FILMIX_SITE_HOST + '/api/v2/suggestions?search_word=' + encodeURIComponent(cleanQ), sugEnc, fxAndroid), fxAndroid);
    });
}

function decodeRezkaStream(data) {
    if (!data || data.indexOf('#') !== 0) return data;
    var enc = function (str) {
        return btoa(encodeURIComponent(str).replace(/%([0-9A-F]{2})/g, function (_, p1) {
            return String.fromCharCode('0x' + p1);
        }));
    };
    var dec = function (str) {
        return decodeURIComponent(atob(str).split('').map(function (c) {
            return '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2);
        }).join(''));
    };
    var trashList = ['$$!!@$$@^!@#$$@', '@@@@@!##!^^^', '####^!!##!@@', '^^^!@##!!##', '$$#!!@#!@##'];
    var x = data.substring(2);
    trashList.forEach(function (t) { x = x.replace('//_//' + enc(t), ''); });
    try { return dec(x); } catch (e) { return ''; }
}

var rezkaState = {
    host: '',
    filmId: '',
    favs: '',
    isSerial: false,
    voices: [],
    seasons: [],
    episodes: [],
    voiceData: {}
};

var rezkaSessionCookies = null;
var rezkaPageTried = {};

function getRezkaCookieStr() {
    var cookie = String(Storage.get(KEY_REZKA_COOKIE, '') || '').trim();
    var hasSess = cookie.indexOf('PHPSESSID=') !== -1;
    (rezkaSessionCookies || []).forEach(function (c) {
        var name = String(c).split('=')[0];
        if (!name) return;
        var re = new RegExp('(^|;\\s*)' + name + '=[^;]*');
        if (re.test(cookie)) cookie = cookie.replace(re, '$1' + c);
        else if (name === 'PHPSESSID') { if (!hasSess) { cookie = c + (cookie ? '; ' + cookie : ''); hasSess = true; } }
        else cookie = cookie ? cookie + '; ' + c : c;
    });
    if (!hasSess) cookie = 'PHPSESSID=' + randomId(26) + (cookie ? '; ' + cookie : '');
    return cookie;
}

function getRezkaHeaders(customHost) {
    var host = customHost || rezkaState.host || getRezkaMirror();
    var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
    var base = {
        'X-Requested-With': 'XMLHttpRequest',
        'Accept': 'application/json, text/javascript, */*; q=0.01'
    };
    if (isAndroid) {
        base['Origin'] = host;
        base['Referer'] = host + '/';
        base['User-Agent'] = BASE_UA;
        base['Cookie'] = getRezkaCookieStr();
    }
    return base;
}

function rezkaReqUrl(rawUrl) {
    var mOrigin = String(rawUrl || '').match(/^(https?:\/\/[^\/]+)/i);
    var host = mOrigin ? mOrigin[1] : getRezkaMirror();
    var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
    if (isAndroid) return rawUrl;
    var enc = 'param/Origin=' + encodeURIComponent(host) + '/' +
        'param/Referer=' + encodeURIComponent(host + '/') + '/' +
        'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/' +
        'cookie_plus/';
    return modProxyEnc2t(rawUrl, enc);
}

function rezkaForceUrl(rawUrl) {
    var mOrigin = String(rawUrl || '').match(/^(https?:\/\/[^\/]+)/i);
    var host = mOrigin ? mOrigin[1] : getRezkaMirror();
    var enc = 'param/Origin=' + encodeURIComponent(host) + '/' +
        'param/Referer=' + encodeURIComponent(host + '/') + '/' +
        'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/' +
        'cookie_plus/';
    return modProxyEnc2t(rawUrl, enc, true);
}

function getRezkaStream(element, call, error) {
    if (element.stream) return call(element);
    if (!rezkaState.favs) {
        Noty.show('HDrezka: ключ серий (favs) не получен со страницы. Проверьте куки/зеркало.', { time: 4000 });
        return error('ключ серий (favs) не получен');
    }
    var host = rezkaState.host || getRezkaMirror();
    var post = 'id=' + encodeURIComponent(rezkaState.filmId);
    if (rezkaState.isSerial) {
        post += '&translator_id=' + encodeURIComponent(element._rzTrId) +
            '&season=' + encodeURIComponent(element._rzSeasonId) +
            '&episode=' + encodeURIComponent(element._rzEpId) +
            '&favs=' + encodeURIComponent(rezkaState.favs) + '&action=get_stream';
    } else {
        post += '&translator_id=' + encodeURIComponent(element._rzTrId) +
            '&is_camrip=' + encodeURIComponent(element._rzCam || '0') +
            '&is_ads=' + encodeURIComponent(element._rzAds || '0') +
            '&is_director=' + encodeURIComponent(element._rzDir || '0') +
            '&favs=' + encodeURIComponent(rezkaState.favs) + '&action=get_movie';
    }

    var streamAttempt = 0;
    var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
    var streamUrls = [];
    var streamForced = rezkaForceUrl(host + '/ajax/get_cdn_series/?t=' + Date.now());
    streamUrls = [rezkaReqUrl(host + '/ajax/get_cdn_series/?t=' + Date.now()), streamForced];
    console.warn('[CDN] rezka stream: попыток=' + streamUrls.length + ' host=' + host + ' favs=' + (rezkaState.favs || 'нет'));

    function retryStream(status) {
        if (destroyed) return;
        if (streamAttempt < streamUrls.length - 1) {
            streamAttempt++;
            return attemptStream();
        }
        console.warn('[CDN] rezka stream: все попытки не удались, последний статус:', status);
        Noty.show('HDrezka: не удалось получить поток (' + (status || 'сервер не отвечает; проверьте куки/зеркало') + ')', { time: 4000 });
        error('не удалось получить поток (' + (status || 'нет ответа') + ')');
    }

    function attemptStream() {
    var net = new Lampa.Reguest();
    net.timeout(10000);
    net["native"](streamUrls[streamAttempt], function (rawRes) {
        if (destroyed) return;
        var json = rawRes;
        if (typeof json === 'string') {
            try { json = JSON.parse(json); } catch (e) { json = null; }
        }
     if (json && json.url) {
         var streamUrl = json.url;
         // Если ссылка не начинается с #, возможно это уже прямая ссылка или HLS
         if (streamUrl.indexOf('#') !== 0) {
             // Проверяем, не является ли это прямой ссылкой на m3u8 или mp4
             if (streamUrl.indexOf('http') === 0) {
                 // Пытаемся понять, это плейлист или файл
                 if (streamUrl.indexOf('.m3u8') !== -1) {
                     // Это HLS поток, создаем фейковый плейлист для совместимости с pickQuality
                     var qMapDirect = { 'HLS': streamUrl };
                     // Добавляем другие качества если они есть в json (иногда rezka присылает их отдельно)
                     if (json.hls_1080) qMapDirect['1080p'] = json.hls_1080;
                     if (json.hls_720) qMapDirect['720p'] = json.hls_720;
                     
                     var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
                     var pick = pickQuality(qMapDirect, pref);
                     if (!pick) return error();
                     
                     element.stream = pick.url;
                     element.qualitys = qMapDirect;
                     return call(element);
                 } else {
                     // Прямая ссылка на файл (редко, но бывает)
                     var qMapFile = { 'Auto': streamUrl };
                     element.stream = streamUrl;
                     element.qualitys = qMapFile;
                     return call(element);
                 }
             }
         }

         // Стандартная обработка закодированного плейлиста Zetflix/Rezka
         var decoded = decodeRezkaStream(streamUrl);
         var parsed = parseZetflixPlaylistStr(decoded);
         var qMap = {};
         var z = 0;
         parsed.forEach(function (p) {
                var hlsLinks = p.links.filter(function (u) { return /\.m3u8$/i.test(u); });
                var chosen = hlsLinks.length ? hlsLinks[z] : p.links[z];
                var fixedUrl = String(chosen || '').replace(/^http:\/\//i, 'https://');
                fixedUrl = fixedUrl.replace(/\/\/(stream\.voidboost\.(cc|top|link|club)|[^\/]*\.ukrtelcdn\.net)\//, '//femeretes.org/');
                var cleanLabel = String(p.label || '').replace(/\s+Ultra$/i, '').trim();
                if (cleanLabel === '2160p') cleanLabel = '4K';
                qMap[cleanLabel] = fixedUrl;
            });
            var pref = forcedQuality || Storage.get(KEY_QUALITY, 'auto');
            var pick = pickQuality(qMap, pref);
            if (!pick) {
                Noty.show('HDrezka: не удалось разобрать ссылки потока', { time: 4000 });
                return error();
            }
            element.stream = pick.url;
            element.qualitys = qMap;
            call(element);
        } else if (json && json.message) {
            Noty.show('HDrezka: ' + json.message, { time: 4000 });
            error();
        } else {
            console.warn('[CDN] rezka stream: ответ без url, начало: ' + String(rawRes).slice(0, 200));
            retryStream();
        }
    }, function (a) {
        retryStream(a && a.status);
}, post, {
    withCredentials: (typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android')),
    headers: getRezkaHeaders()
});
    networks.push(net);
    }

    attemptStream();
}

function renderRezkaEpisodes() {
    var mapped = [];
    var z = 0;
    if (rezkaState.isSerial) {
        var activeVoice = rezkaState.voices[choice.voice] || rezkaState.voices[z];
        var activeSeason = rezkaState.seasons[choice.season] || rezkaState.seasons[z];
        if (!activeVoice || !activeSeason) return empty('Нет серий в HDrezka.');

        rezkaState.episodes.forEach(function (ep, idx) {
            if (ep.seasonId == activeSeason.id) {
                mapped.push({
                    vkId: 'rz_' + rezkaState.filmId + '_v' + activeVoice.id + '_s' + ep.seasonId + '_e' + ep.epId,
                    season: parseInt(ep.seasonId, 10) || 1,
                    episode: parseInt(ep.epId, 10) || (idx + 1),
                    voiceStudio: activeVoice.name,
                    voiceType: '',
                    _rzTrId: activeVoice.id,
                    _rzSeasonId: ep.seasonId,
                    _rzEpId: ep.epId
                });
            }
        });
    } else {
        rezkaState.voices.forEach(function (v) {
            mapped.push({
                vkId: 'rz_' + rezkaState.filmId + '_m' + v.id,
                season: 1,
                episode: 1,
                voiceStudio: v.name,
                voiceType: '',
                _rzTrId: v.id,
                _rzCam: v.cam,
                _rzAds: v.ads,
                _rzDir: v.dir
            });
        });
    }

    extract = {
        isSerial: rezkaState.isSerial,
        titleName: rezkaState.title || '',
        items: mapped,
        seasons: rezkaState.isSerial ? rezkaState.seasons.map(function (s) { return parseInt(s.id, 10) || s.name; }) : [],
        voices: rezkaState.voices.map(function (v) { return v.name; })
    };
    append(filtred());
}

function fetchRezkaVoiceEpisodes(call) {
    if (!rezkaState.isSerial || !rezkaState.voices.length) return call();
    var z = 0;
    var vObj = rezkaState.voices[choice.voice] || rezkaState.voices[z];
    if (rezkaState.voiceData[vObj.id]) {
        rezkaState.seasons = rezkaState.voiceData[vObj.id].seasons;
        rezkaState.episodes = rezkaState.voiceData[vObj.id].episodes;
        return call();
    }
    var host = rezkaState.host || getRezkaMirror();
    var post = 'id=' + encodeURIComponent(rezkaState.filmId) + '&translator_id=' + encodeURIComponent(vObj.id) + '&favs=' + encodeURIComponent(rezkaState.favs) + '&action=get_episodes';
    var streamAttempt = 0;
    var streamUrls = [rezkaReqUrl(host + '/ajax/get_cdn_series/?t=' + Date.now())];
    var streamForced = rezkaForceUrl(host + '/ajax/get_cdn_series/?t=' + Date.now());
    if (streamForced !== streamUrls[0]) streamUrls.push(streamForced);

    function retryStream(status) {
        if (destroyed) return;
        if (streamAttempt < streamUrls.length - 1) {
            streamAttempt++;
            return attemptStream();
        }
        console.warn('[CDN] rezka episodes: все попытки не удались, последний статус:', status);
        Noty.show('HDrezka: не удалось получить серии (' + (status || 'сервер не отвечает; проверьте куки/зеркало') + ')', { time: 4000 });
        call();
    }

    function attemptStream() {
    var net = new Lampa.Reguest();
    net.timeout(10000);
    net["native"](streamUrls[streamAttempt], function (rawRes) {
        if (destroyed) return;
        var json = rawRes;
        if (typeof json === 'string') {
            try { json = JSON.parse(json); } catch (e) { json = null; }
        }
        var sList = [], eList = [];
        if (json && json.seasons) {
            $('<ul>' + json.seasons + '</ul>').find('.b-simple_season__item').each(function () {
                sList.push({ name: $(this).text().trim(), id: $(this).attr('data-tab_id') });
            });
        }
        if (json && json.episodes) {
            $('<div>' + json.episodes + '</div>').find('.b-simple_episode__item').each(function () {
                eList.push({ name: $(this).text().trim(), seasonId: $(this).attr('data-season_id'), epId: $(this).attr('data-episode_id') });
            });
        }
        rezkaState.voiceData[vObj.id] = { seasons: sList, episodes: eList };
        rezkaState.seasons = sList;
        rezkaState.episodes = eList;
        call();
    }, function () {
        if (destroyed) return;
        if (streamAttempt < streamUrls.length - 1) {
            streamAttempt++;
            return attemptStream();
        }
        call();
    }, post, { withCredentials: (typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android')), headers: getRezkaHeaders() });
    networks.push(net);
    }

    attemptStream();
}

function searchRezka(searchMovie) {
    var title = searchMovie._priorityQuery || object.search || searchMovie.title || searchMovie.name || '';
    title = title.replace(/\s+\d{4}$/, '').trim();
    if (!title) return empty('Нет названия для поиска в HDrezka.');

    var host = getRezkaMirror();
    var headers = getRezkaHeaders();
    var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');

    var search_date = object.search_date || (!object.clarification && (searchMovie.release_date || searchMovie.first_air_date || searchMovie.last_air_date)) || '0000';
    var search_year = parseInt((search_date + '').slice(0, 4), 10) || 0;
    var orig_titles = [];
    if (searchMovie.alternative_titles && searchMovie.alternative_titles.results) {
        orig_titles = searchMovie.alternative_titles.results.map(function (t) { return t.title; });
    }
    if (searchMovie.original_title) orig_titles.push(searchMovie.original_title);
    if (searchMovie.original_name) orig_titles.push(searchMovie.original_name);

    function checkRezkaErrorForm(str) {
        if (str.match(/<form id="check-form" class="check-form" method="post" action="\/ajax\/login\/">/) ||
            str.match(/<form id="loginForm" action="\/ajax\/login\/"/) ||
            (str.indexOf('b-login') !== -1 && str.indexOf('ctrl_favs') === -1)) {
            return 'Требуется авторизация HDrezka (Настройки → CDN → Заполнить куки).';
        }
        if (str.match(/<span>MIRROR<\/span>.*<button type="submit" onclick="\$\.cookie(\([^)]*\))/) ||
            str.match(/<script id="anubis_challenge"/)) {
            return 'Неподдерживаемое зеркало HDrezka (попробуйте сменить домен в настройках).';
        }
        return '';
    }

    function processRezkaSearchHtml(str, activeHost) {
        str = String(str || '').replace(/\n/g, '');
        var formErr = checkRezkaErrorForm(str);
        if (formErr) return empty(formErr);

        var items = [];
        var one = 1, two = 2, z = 0;

        // Парсинг стандартной страницы поиска GET /search/
        var cardsHtml = $(str).find('.b-content__inline_item');
        if (cardsHtml.length) {
            cardsHtml.each(function () {
                var el = $(this);
                var linkEl = el.find('.b-content__inline_item-link a');
                var titl = linkEl.text().trim();
                var href = linkEl.attr('href') || el.attr('data-url') || '';
                if (href && href.indexOf('//') === 0) href = 'https:' + href;
                if (href && href.indexOf('/') === 0) href = activeHost + href;
                // Абсолютные ссылки на другие зеркала rezka — на активное (прокси стабильно отвечает только ему)
                var mHost = href.match(/^https?:\/\/[^\/]+(\/.+)$/i);
                if (mHost && activeHost && href.indexOf(activeHost) !== 0) href = activeHost + mHost[1];
                var infoDiv = el.find('.b-content__inline_item-link div').text().trim();
                var yearM = infoDiv.match(/\b(\d{4})\b/);
                var year = yearM ? parseInt(yearM[one], 10) : 0;
                if (href && titl) {
                    items.push({ year: year, title: titl, orig_title: '', link: href });
                }
            });
        } else {
            // Запасной парсинг для AJAX-ответа
            var links = str.match(/<li><a href=.*?<\/li>/g) || [];
            items = links.map(function (l) {
                var li = $(l);
                var link = $('a', li);
                var enty = $('.enty', link);
                var rating = $('.rating', link);
                var titl = enty.text().trim() || '';
                enty.remove();
                rating.remove();
                var alt_titl = link.text().trim() || '';
                var orig_title = '';
                var year;
                var found = alt_titl.match(/\((.*,\s*)?\b(\d{4})(\s*-\s*[\d.]*)?\)$/);
                if (found) {
                    if (found[one]) {
                        var found_alt = found[one].match(/^([^а-яА-ЯёЁ]+),/);
                        if (found_alt) orig_title = found_alt[one].trim();
                    }
                    year = parseInt(found[two], 10);
                }
                var href = link.attr('href') || '';
                if (href && href.indexOf('//') === 0) href = 'https:' + href;
                if (href && href.indexOf('/') === 0) href = activeHost + href;
                return { year: year, title: titl, orig_title: orig_title, link: href };
            }).filter(function (c) { return c.link && c.title; });
        }

        if (!items.length) {
            return empty('По запросу (' + title + ') в HDrezka нет результатов.');
        }

        var is_sure = false;
        var cards = items;
        if (orig_titles.length) {
            var tmp = cards.filter(function (c) { return modContainsAnyTitle([c.orig_title, c.title], orig_titles); });
            if (tmp.length) { cards = tmp; is_sure = true; }
        }
        if (title) {
            var tmp2 = cards.filter(function (c) { return modContainsAnyTitle([c.title, c.orig_title], [title]); });
            if (tmp2.length) { cards = tmp2; is_sure = true; }
        }
        if (cards.length > 1 && search_year) {
            var tmpY = cards.filter(function (c) { return c.year == search_year; });
            if (!tmpY.length) tmpY = cards.filter(function (c) { return c.year && c.year > search_year - 2 && c.year < search_year + 2; });
            if (tmpY.length) cards = tmpY;
        }
        if (cards.length === 1 && is_sure) {
            if (search_year && cards[z].year) {
                is_sure = cards[z].year > search_year - 2 && cards[z].year < search_year + 2;
            }
            if (is_sure) {
                is_sure = false;
                if (orig_titles.length) is_sure |= modEqualAnyTitle([cards[z].orig_title, cards[z].title], orig_titles);
                if (title) is_sure |= modEqualAnyTitle([cards[z].title, cards[z].orig_title], [title]);
            }
        }

        if (cards.length === 1 && is_sure) return loadRezkaPage(cards[z].link, activeHost);

        reset();
        buildFilter();
        items.forEach(function (c) {
            var folder = Lampa.Template.get('cdn_mod_folder', {
                title: c.title,
                quality: c.year ? String(c.year) : '----',
                info: c.orig_title ? ' / ' + c.orig_title : ''
            });
            folder.on('hover:enter', function () {
                _this.activity.loader(true);
                reset();
                loadRezkaPage(c.link, activeHost);
            }).on('hover:focus', function (e) {
                last = e.target;
                scroll.update($(e.target), true);
            });
            scroll.append(folder);
        });
        loading(false);
        _this.start(true);
    }

    function processRezkaPageHtml(str, activeHost) {
        str = String(str || '').replace(/\n/g, '');
        var formErr = checkRezkaErrorForm(str);
        if (formErr) return empty(formErr);

        var one = 1, two = 2, three = 3, four = 4, five = 5;
        var cdnSeries = str.match(/\.initCDNSeriesEvents\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,/);
        var cdnMovie = str.match(/\.initCDNMoviesEvents\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,/);
        var trMatch = str.match(/<h2>В переводе<\/h2>:<\/td>\s*(<td>.*?<\/td>)/);
        var defVoiceName = trMatch ? $(trMatch[one]).text().trim() : 'Оригинал';

        rezkaState = { host: activeHost || getRezkaMirror(), filmId: '', favs: '', title: title, isSerial: false, voices: [], seasons: [], episodes: [], voiceData: {} };
        var favsIdx = String(str).indexOf('ctrl_favs');
        if (favsIdx !== -1) console.warn('[CDN] rezka: контекст ctrl_favs: ' + String(str).substr(Math.max(0, favsIdx - 80), 240).replace(/\s+/g, ' '));
        var s2 = String(str).replace(/\\(["'])/g, '$1'); // прокси иногда отдаёт HTML с экранированными кавычками
        var favsM = s2.match(/ctrl_favs[\s\S]{0,300}?value=["']([^"']{6,})["']/);
        if (!favsM) favsM = s2.match(/<input[^>]*id=["']ctrl_favs["'][^>]*value=["']([^"']*)["']/);
        if (!favsM) favsM = s2.match(/<input[^>]*value=["']([^"']*)["'][^>]*id=["']ctrl_favs["']/);
        if (!favsM) favsM = s2.match(/favs\s*[:=]\s*['"]([^'"]{8,})['"]/);
        if (!favsM && favsIdx !== -1) favsM = s2.substr(favsIdx, 300).match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i);
        if (favsM) rezkaState.favs = favsM[1];
        if (!rezkaState.favs) console.warn('[CDN] rezka: favs не найден на странице');

        var defVoice = null;
        if (cdnSeries) {
            rezkaState.isSerial = true;
            rezkaState.filmId = cdnSeries[one];
            defVoice = { name: defVoiceName, id: cdnSeries[two] };
            rezkaState.seasons.push({ name: 'Сезон ' + cdnSeries[three], id: cdnSeries[three] });
            rezkaState.episodes.push({ name: 'Серия ' + cdnSeries[four], seasonId: cdnSeries[three], epId: cdnSeries[four] });
        } else if (cdnMovie) {
            rezkaState.filmId = cdnMovie[one];
            defVoice = { name: defVoiceName, id: cdnMovie[two], cam: cdnMovie[three], ads: cdnMovie[four], dir: cdnMovie[five] };
        }

        var voicesM = str.match(/(<ul id="translators-list".*?<\/ul>)/);
        if (voicesM) {
            $(voicesM[one]).find('.b-translator__item').each(function () {
                var vTitle = ($(this).attr('title') || $(this).text() || '').trim();
                $('img', this).each(function () {
                    var lang = ($(this).attr('title') || $(this).attr('alt') || '').trim();
                    if (lang && vTitle.indexOf(lang) === -1) vTitle += ' (' + lang + ')';
                });
                rezkaState.voices.push({
                    name: vTitle,
                    id: $(this).attr('data-translator_id'),
                    cam: $(this).attr('data-camrip'),
                    ads: $(this).attr('data-ads'),
                    dir: $(this).attr('data-director')
                });
            });
        }
        if (!rezkaState.voices.length && defVoice) rezkaState.voices.push(defVoice);

        if (rezkaState.isSerial) {
            var sM = str.match(/(<ul id="simple-seasons-tabs".*?<\/ul>)/);
            if (sM) {
                rezkaState.seasons = [];
                $(sM[one]).find('.b-simple_season__item').each(function () {
                    rezkaState.seasons.push({ name: $(this).text().trim(), id: $(this).attr('data-tab_id') });
                });
            }
            rezkaState.episodes = [];
            var epTags = String(str || '').match(/<li[^>]*b-simple_episode__item[^>]*>/g) || [];
            epTags.forEach(function (tag) {
                var epId = (tag.match(/data-episode_id="([^"]+)"/) || [])[1];
                var sId = (tag.match(/data-season_id="([^"]+)"/) || [])[1];
                if (epId && sId) rezkaState.episodes.push({ name: 'Серия ' + epId, seasonId: sId, epId: epId });
            });
        }

        if (!rezkaState.filmId) return empty('Плеер HDrezka не найден на странице.');
        idKey = 'rezka:' + rezkaState.filmId;
        fetchRezkaVoiceEpisodes(renderRezkaEpisodes);
    }

    function loadRezkaPage(pageUrl, activeHost) {
        activeHost = activeHost || host;
        if (pageUrl.indexOf('http') !== 0) pageUrl = activeHost + (pageUrl.charAt(0) === '/' ? '' : '/') + pageUrl;
        var netP = new Lampa.Reguest();
        netP.timeout(10000);
        netP["native"](rezkaReqUrl(pageUrl), function (str, respHeaders) {
            if (destroyed) return;
            // Запоминаем cookies сессии, чтобы get_cdn_series шёл в той же сессии (иначе favs невалиден)
            (function (h) {
                if (!h) return;
                var s = typeof h === 'string' ? h : (h['set-cookie'] || h['Set-Cookie'] || '');
                var names = String(s).match(/[^=;\s]+=[^;,]*/g) || [];
                var picked = names.filter(function (c) { return /^(PHPSESSID|dle_user_id|dle_password|dle_name|dle_newpm)=/.test(c); }).map(function (c) { return c.trim(); });
                if (picked.length) rezkaSessionCookies = picked;
            })(respHeaders);
            loading(false);
            console.warn('[CDN] rezka: страница ' + String(str).length + ' симв., ctrl_favs в HTML ' + (String(str).indexOf('ctrl_favs') !== -1 ? 'есть' : 'НЕТ'));
            processRezkaPageHtml(str, activeHost);
            if (rezkaState.favs) Storage.set(KEY_REZKA_GOODHOST, activeHost);
            // favs не извлекся (зеркало отдало урезанный HTML) — один повтор той же страницы через принудительный прокси
            if (!rezkaState.favs && !rezkaPageTried['favs:' + pageUrl]) {
                rezkaPageTried['favs:' + pageUrl] = true;
                console.warn('[CDN] rezka: favs не найден, повтор страницы через прокси');
                var netF = new Lampa.Reguest();
                netF.timeout(12000);
                netF["native"](rezkaForceUrl(pageUrl), function (str2) {
                    if (destroyed) return;
                    processRezkaPageHtml(str2, activeHost);
                }, function () { }, false, { dataType: 'text', headers: getRezkaHeaders() });
                networks.push(netF);
            }
        }, function () {
            if (destroyed) return;
            var tryHosts = ['https://' + 'rezka.ag', 'https://' + 'kvk.zone'];
            for (var t = 0; t < tryHosts.length; t++) {
                var h = tryHosts[t];
                if (String(activeHost || '').indexOf(h.replace(/^https?:\/\//, '')) === -1 && !rezkaPageTried[h + pageUrl]) {
                    rezkaPageTried[h + pageUrl] = true;
                    return loadRezkaPage(String(pageUrl || '').replace(/^https?:\/\/[^\/]+/, h), h);
                }
            }
            empty('Страница HDrezka не ответила. Проверьте зеркало в настройках.');
        }, false, { dataType: 'text', withCredentials: isAndroid, headers: headers, returnHeaders: true });
        networks.push(netP);
    }

    function runRezkaSearch(targetHost, fallbackStage) {
        var searchUrl = targetHost + '/search/?do=search&subaction=search&q=' + encodeURIComponent(modCleanTitle(title));
        var netS = new Lampa.Reguest();
        netS.timeout(10000);
        var nextHost = fallbackStage === 'ag' ? ('https://' + 'rezka.ag') : fallbackStage === 'kvk' ? ('https://' + 'kvk.zone') : '';
        netS["native"](rezkaReqUrl(searchUrl), function (str) {
            if (destroyed) return;
            var looksLikeResults = /href="((?:https?:\/\/[^"]+)?\/\d+-[^"#?]+\.html)"/i.test(String(str || ''));
            if (looksLikeResults) return processRezkaSearchHtml(str, targetHost);
            // Ответ без ссылок на релизы (ошибка/404/челлендж зеркала) — пробуем резервные зеркала по цепочке
            if (nextHost) return runRezkaSearch(nextHost, fallbackStage === 'ag' ? 'kvk' : '');
            processRezkaSearchHtml(str, targetHost);
        }, function () {
            if (destroyed) return;
            if (nextHost) return runRezkaSearch(nextHost, fallbackStage === 'ag' ? 'kvk' : '');
            empty('Поиск HDrezka не ответил (проверьте зеркало в настройках).');
        }, false, { dataType: 'text', withCredentials: false, headers: headers });
        networks.push(netS);
    }
    runRezkaSearch(host, 'ag');
}

function searchRutube(searchMovie) {
    var q = String(object.search || (searchMovie && (searchMovie.title || searchMovie.name)) || '').trim();
    if (!q) return empty('Нет названия для поиска Rutube.');
    var isSerial = isSerialCard(object.movie);
    var rutUrl = 'https://' + 'rutube.ru/api/search/video/?query=' + encodeURIComponent(q) + '&no_adults=true';
    var t0 = Date.now();
    console.warn('[CDN] rutube: поиск «' + q + '», сериал=' + (isSerial ? 'да' : 'нет'));
    function fallback() {
        if (destroyed) return;
        console.warn('[CDN] rutube: прямой запрос не ответил, повтор через прокси');
        var net2 = new Lampa.Reguest();
        net2.timeout(12000);
        net2["native"](modProxyEnc2t(rutUrl, 'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/', true), onLoad, function () {
            if (!destroyed) empty('Rutube не ответил.');
        }, false, { dataType: 'text' });
        networks.push(net2);
    }
    function onLoad(raw) {
        if (destroyed) return;
        loading(false);
        console.warn('[CDN] rutube: ответ за ' + (Date.now() - t0) + ' мс');
        var res = raw;
        if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = null; } }
        var items = (res && res.results) || [];
        if (!items.length) return empty('По запросу (' + q + ') в Rutube нет результатов.');
        reset();
        buildFilter();

        if (!isSerial) {
            // Фильмы: плоский список, каждый ролик — отдельный контейнер
            items.forEach(function (v) {
                var folder = Lampa.Template.get('cdn_mod_folder', {
                    title: String(v.title || '').replace(/<[^>]+>/g, '').trim() || q,
                    quality: v.created_ts ? String(v.created_ts).slice(0, 4) : '----',
                    info: ' / Rutube'
                });
                folder.on('hover:enter', function () {
                    _this.activity.loader(true);
                    reset();
                    loadRutubeStream(v, q);
                }).on('hover:focus', function (e) {
                    last = e.target;
                    scroll.update($(e.target), true);
                });
                scroll.append(folder);
            });
            loading(false);
            _this.start(true);
            return;
        }

        // Сериалы: группируем по плейлистам (озвучка = название плейлиста), фолбэк — по каналу
        var anyPl = false;
        var groups = {}, order = [], seenV = {};
        items.forEach(function (v) {
            if (!v || !v.id || seenV[v.id]) return;
            seenV[v.id] = 1;
            var pl = v.playlist || null;
            if (pl && (pl.id || pl.name)) anyPl = true;
            var key = pl && pl.id ? 'pl_' + pl.id : 'au_' + ((v.author && v.author.id) || 0) + '_' + ((v.author && v.author.name) || '');
            if (!groups[key]) {
                groups[key] = {
                    id: pl && pl.id ? pl.id : null,
                    name: (pl && (pl.name || pl.title)) || (v.author && v.author.name) || 'Rutube',
                    videos: []
                };
                if (order.length < 30) order.push(key);
            }
            groups[key].videos.push(v);
        });
        console.warn('[CDN] rutube: плейлисты ' + (anyPl ? 'есть в ответе поиска' : 'НЕ найдены в ответе, группирую по каналам') + ', групп: ' + order.length);
        if (!order.length) return empty('По запросу (' + q + ') в Rutube нет плейлистов.');
        order.forEach(function (k) {
            var g = groups[k];
            var folder = Lampa.Template.get('cdn_mod_folder', {
                title: String(g.name || '').replace(/<[^>]+>/g, '').trim() || q,
                quality: g.videos.length + ' видео',
                info: ' / Rutube'
            });
            folder.on('hover:enter', function () {
                _this.activity.loader(true);
                reset();
                loadRutubePlaylist(g, q);
            }).on('hover:focus', function (e) {
                last = e.target;
                scroll.update($(e.target), true);
            });
            scroll.append(folder);
        });
        loading(false);
        _this.start(true);
    }
var net = new Lampa.Reguest();
net.timeout(10000);
var rutHeaders = {
    'User-Agent': BASE_UA,
    'Referer': 'https://rutube.ru/',
    'Origin': 'https://rutube.ru'
};
net["native"](rutUrl, onLoad, fallback, false, { dataType: 'text', headers: rutHeaders });
networks.push(net);
}

function rutGet(url, ok, err) {
    var rutH = { 'User-Agent': BASE_UA, 'Referer': 'https://rutube.ru/', 'Origin': 'https://rutube.ru' };
    var net = new Lampa.Reguest();
    net.timeout(8000);
    net["native"](url, ok, function () {
        if (destroyed) return;
        var net2 = new Lampa.Reguest();
        net2.timeout(12000);
        net2["native"](modProxyEnc2t(url, 'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/param/Referer=' + encodeURIComponent('https://rutube.ru/') + '/', true), ok, function () {
            if (destroyed) return;
            var net3 = new Lampa.Reguest();
            net3.timeout(12000);
            net3["native"]('https://api.allorigins.win/raw?url=' + encodeURIComponent(url), ok, err, false, { dataType: 'text' });
            networks.push(net3);
        }, false, { dataType: 'text' });
        networks.push(net2);
    }, false, { dataType: 'text', headers: rutH });
    networks.push(net);
}

function rutPlayHls(id, ok, err) {
    rutGet('https://' + 'rutube.ru/api/play/options/' + encodeURIComponent(id) + '/?format=json', function (raw) {
        var res = raw;
        if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = null; } }
        var hls = (res && res.video_balancer && res.video_balancer.m3u8) || '';
        if (!hls && res && res.results && res.results.length) {
            var fr = res.results[0].formats || [];
            for (var i = 0; i < fr.length; i++) if (fr[i] && fr[i].url && String(fr[i].url).indexOf('.m3u8') !== -1) { hls = fr[i].url; break; }
        }
        ok(hls);
    }, err);
}

function rutSeasonOf(t) {
    var m = String(t || '').match(/(\d+)\s*[-–]?\s*(?:сезон|season)/i) || String(t || '').match(/(?:сезон|season)\s*[:№]?\s*(\d+)/i) || String(t || '').match(/\b(\d+)x\d+/i);
    return m ? parseInt(m[1], 10) : 0;
}

function rutEpNum(t, idx) {
    var m = String(t || '').match(/(\d+)\s*(?:серия|эпизод|episode)/i) || String(t || '').match(/(?:серия|эпизод|episode)\s*[:№]?\s*(\d+)/i) || String(t || '').match(/\b\d+x(\d+)\b/i);
    return m ? parseInt(m[1], 10) : (idx + 1);
}

function loadRutubePlaylist(g, q) {
    var finished = false;
    function finishList(list) {
        if (finished || destroyed) return;
        finished = true;
        var seen = {};
        var eps = (list || []).filter(function (e) { if (e && e.id && !seen[e.id]) { seen[e.id] = 1; return true; } return false; });
        if (!eps.length) return empty('В плейлисте Rutube нет доступных серий.');
        if (eps.length > 200) eps = eps.slice(0, 200);
        var mapped = [];
        eps.forEach(function (ep, i) {
            mapped.push({
                vkId: 'rt_' + ep.id,
                season: rutSeasonOf(ep.title) || 1,
                episode: rutEpNum(ep.title, i),
                voiceStudio: g.name,
                voiceType: '',
                title: ep.title || ('Серия ' + (i + 1))
            });
        });
        mapped.sort(function (a, b) { return (a.season - b.season) || (a.episode - b.episode); });
        console.warn('[CDN] rutube: плейлист «' + g.name + '», серий: ' + mapped.length);
        buildExtract({ isSerial: true, titleName: q, items: mapped });
        var entries = filtred();
        console.warn('[CDN] rutube: к показу серий: ' + entries.length);
        if (!entries.length) {
            loading(false);
            return empty('Rutube: серии собраны (' + mapped.length + '), но не прошли фильтр.');
        }
        append(entries);
    }
    if (g.id) {
        var urls = [
            'https://' + 'rutube.ru/api/playlist/video/list/?playlist_id=' + encodeURIComponent(g.id),
            'https://' + 'rutube.ru/api/playlist/' + encodeURIComponent(g.id) + '/?format=json'
        ];
        var tried = 0;
        function tryUrl() {
            if (tried >= urls.length) return finishList(g.videos);
            rutGet(urls[tried++], function (raw) {
                if (destroyed || finished) return;
                var res = raw;
                if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = null; } }
                var list = (res && res.results) || (res && res.items) || [];
                if (list.length) finishList(list);
                else tryUrl();
            }, tryUrl);
        }
        tryUrl();
    } else {
        finishList(g.videos);
    }
}

function getRutubeStream(element, call, error) {
    if (element.stream) return call(element);
    var id = String(element.vkId || '').replace(/^rt_/, '');
    if (!id) return error('Rutube: нет id видео');
    rutPlayHls(id, function (hls) {
        if (hls) {
            element.stream = hls;
            element.qualitys = { 'Авто': hls };
            call(element);
        } else {
            error('Rutube: поток не найден');
        }
    }, function () {
        error('Rutube: не удалось получить поток');
    });
}

function loadRutubeStream(v, q) {
    var playUrl = 'https://' + 'rutube.ru/api/play/options/' + encodeURIComponent(v.id) + '/?format=json';
    function onLoad(raw) {
        if (destroyed) return;
        loading(false);
        var res = raw;
        if (typeof res === 'string') { try { res = JSON.parse(res); } catch (e) { res = null; } }
        var hls = (res && res.hls) || '';
        if (!hls && res && res.results && res.results.length) {
            var fr = res.results[0].formats || [];
            for (var i = 0; i < fr.length; i++) {
                if (fr[i] && fr[i].url && String(fr[i].url).indexOf('.m3u8') !== -1) { hls = fr[i].url; break; }
            }
        }
        if (!hls) return empty('Rutube: поток не найден (видео может быть недоступно).');
        buildExtract({ isSerial: false, titleName: q, items: [{
            vkId: 'rt_' + v.id,
            season: 1,
            episode: 1,
            voiceStudio: (v.author && v.author.name) || 'Rutube',
            voiceType: '',
            _directStream: hls,
            _directQualities: { 'Авто': hls }
        }] });
        var entries = filtred();
        entries.forEach(function (entry) {
            entry.stream = hls;
            entry.qualitys = { 'Авто': hls };
        });
        append(entries);
    }
var net = new Lampa.Reguest();
net.timeout(10000);
var rutH2 = { 'User-Agent': BASE_UA, 'Referer': 'https://rutube.ru/', 'Origin': 'https://rutube.ru' };
net["native"](playUrl, onLoad, function () {
    if (destroyed) return;
    var net2 = new Lampa.Reguest();
    net2.timeout(12000);
    net2["native"](modProxyEnc2t(playUrl, 'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/param/Referer=' + encodeURIComponent('https://rutube.ru/') + '/', true), onLoad, function () {
        if (!destroyed) empty('Rutube: не удалось получить поток.');
    }, false, { dataType: 'text' });
    networks.push(net2);
}, false, { dataType: 'text', headers: rutH2 });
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

    if (currentSource === 'filmix') {
        return searchFilmix(searchMovie);
    }

    if (currentSource === 'rezka') {
        return searchRezka(searchMovie);
    }

    if (currentSource === 'rutube') {
        return searchRutube(searchMovie);
    }

    if (currentSource === 'animevost') {
        return searchAnimevost(searchMovie);
    }

    if (currentSource === 'anilibria') {
        return searchAnilibria(searchMovie);
    }

    resolvePlaylist(searchMovie, currentSource, function (target) {
        idKey = target.idKey;
        var net = getJson(target.url, function (data) {
            if (destroyed) return;
            loading(false);
            if (!data || !(data.items instanceof Array) || !data.items.length) {
                return empty('По запросу (' + (object.search || (object.movie && object.movie.title) || '') + ') в ' + sourceTitle(currentSource) + ' нет результатов.');
            }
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
                        if (currentSource === 'rezka') {
                            _this.activity.loader(true);
                            reset();
                            return fetchRezkaVoiceEpisodes(renderRezkaEpisodes);
                        }
                        append(filtred());
                                       } else if (a.stype == 'season') {
                        choice.season = b.index;
                        closeFilter();
                        if (currentSource === 'rezka') {
                            return renderRezkaEpisodes();
                        }
                        buildExtract({ isSerial: extract.isSerial, titleName: extract.titleName, items: extract.items });
                        append(filtred());
                    } else if (a.stype == 'quality') {
    forcedQuality = b.key;
    buildFilter();
    closeFilter();
    var rows = scroll.render().find('.selector.online');
    if (rows.length && extract.items.length) {
        var curItems = filtred();
        curItems.forEach(function (it) {
            var orig = extract.items.filter(function (m) { return m.vkId === it.vkId; })[0];
            if (orig && orig._directQualities) {
                var p = pickQuality(orig._directQualities, forcedQuality);
                if (p) {
                    orig._directStream = p.url;
                    it.stream = p.url;
                    it.qualitys = orig._directQualities;
                }
            }
        });
        append(curItems);
    }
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
        var body = (e.object && e.object.activity && e.object.activity.render()) || e.body;
        if (!body || !body.length) return;

        function placeFirst() {
            var btn = body.find('.lordfilm--button');
            if (!btn.length) {
                btn = $(BUTTON_HTML);
                btn.on('hover:enter', function () {
                    openLordFilm(e.data.movie);
                });
            }

            var newBtns = body.find('.full-start-new__buttons');
            var oldBtns = body.find('.full-start__buttons');
            var container = body.find('.buttons--container');

            if (newBtns.length) newBtns.prepend(btn);
            else if (oldBtns.length) oldBtns.prepend(btn);
            else if (container.length) container.prepend(btn);
            else {
                var firstBtn = body.find('.full-start__button').not('.lordfilm--button').first();
                if (firstBtn.length) firstBtn.before(btn);
            }
        }

        placeFirst();
        [50, 300, 800, 1500, 3000].forEach(function (ms) {
            setTimeout(placeFirst, ms);
        });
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

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_MIRROR_ANIMEVOST,
                placeholder: 'Нажмите, чтобы ввести',
                type: 'input',
                values: '',
                default: 'https://' + 'api.animevost.org'
            },
            field: {
                name: 'Зеркало AnimeVost',
                description: 'Домен API AnimeVost (по умолчанию https://api.animevost.org)'
            }
        });
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_MIRROR_ANIMEVOST_ANDROID,
                placeholder: 'Нажмите, чтобы ввести',
                type: 'input',
                values: '',
                default: ''
            },
            field: {
                name: 'Зеркало AnimeVost (Android)',
                description: 'Отдельный домен API для Android; если пусто — берётся общее зеркало выше'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_MIRROR_ANILIBRIA,
                placeholder: 'Нажмите, чтобы ввести',
                type: 'input',
                values: '',
                default: 'https://' + 'api.anilibria.app'
            },
            field: {
                name: 'Зеркало AniLibria',
                description: 'Домен API AniLibria (по умолчанию https://anilibria.app)'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_MIRROR_LORDFILM,
                placeholder: 'Нажмите, чтобы ввести',
                type: 'input',
                values: '',
                default: 'https://' + 'lordfilm-baza.info'
            },
            field: {
                name: 'Зеркало LordFilm',
                description: 'Новое зеркало сработает, если это сайт на DLE с поиском /index.php?do=search и атрибутами data-title-id / data-publisher-id'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_MIRROR_SHIKIMORI,
                placeholder: 'Нажмите, чтобы ввести',
                type: 'input',
                values: '',
                default: 'https://' + 'shikimori.io'
            },
            field: {
                name: 'Зеркало Shikimori',
                description: 'Зеркало сработает, если оно поддерживает стандартный REST API /api/animes?search (например, shikimori.one, shikimori.me)'
            }
        });

        // --- Настройки HDrezka ---
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_REZKA_MIRROR, placeholder: 'Нажмите, чтобы ввести', type: 'input', values: '', default: 'https://' + 'rezka.ag' },
            field: { name: 'Зеркало HDrezka', description: 'Рабочее зеркало HDrezka (по умолчанию https://rezka.ag)' }
        });
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_REZKA_NAME, placeholder: 'Нажмите, чтобы ввести', type: 'input', values: '', default: '' },
            field: { name: 'Логин или email для HDrezka' }
        });
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_REZKA_PASS, placeholder: 'Нажмите, чтобы ввести', type: 'input', values: '', default: '' },
            field: { name: 'Пароль для HDrezka' }
        });
        var rezkaCookieParam = {};
        // Пункт с ручным вводом кук убран: куки заполняются кнопкой ниже
        var rezkaFillBtn = {};
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: 'cdn_rezka_fill_cookie', type: 'button' },
            field: { name: 'Заполнить куки для HDrezka', description: 'Авторизоваться по логину/паролю и сохранить куки' },
            onRender: function (item) {
                rezkaFillBtn = item;
                item.append('<div class="settings-param__status"></div>');
            },
            onChange: function () {
                var st = $('.settings-param__status', rezkaFillBtn).removeClass('active error wait').addClass('wait');
                var host = getRezkaMirror();
                var post = 'login_name=' + encodeURIComponent(Storage.get(KEY_REZKA_NAME, '')) +
                    '&login_password=' + encodeURIComponent(Storage.get(KEY_REZKA_PASS, '')) + '&login_not_save=0';
                var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
                var headers = isAndroid ? { 'User-Agent': BASE_UA } : {};
                var loginEnc = isAndroid ? '' : 'param/User-Agent=' + encodeURIComponent(BASE_UA) + '/cookie_plus/param/Cookie=/';
                var z = 0, one = 1;

                function applySetCookie(setCookies, values, prevSid) {
                    var sid = prevSid || '';
                    if (setCookies && setCookies.forEach) {
                        setCookies.forEach(function (param) {
                            var parts = param.split(';')[z].split('=');
                            if (parts[z]) {
                                if (parts[one] === 'deleted') delete values[parts[z]];
                                else values[parts[z]] = parts[one] || '';
                            }
                        });
                        sid = values['PHPSESSID'] || sid;
                        delete values['PHPSESSID'];
                    }
                    var list = [];
                    for (var k in values) list.push(k + '=' + values[k]);
                    var str = list.join('; ');
                    if (str) Storage.set(KEY_REZKA_COOKIE, str);
                    return { cookie: str, sid: sid };
                }

                function finishOk() {
                    st.removeClass('active error wait').addClass('active');
                    var ck = String(Storage.get(KEY_REZKA_COOKIE, '') || '').trim();
                    rezkaFillBtn.find('.cdn-cookie-info').remove();
                    if (ck) {
                        var short = ck.split(';')[0] + ' … (всего кук: ' + ck.split(';').length + ')';
                        rezkaFillBtn.find('.settings-param__name').first().after('<div class="settings-param__description cdn-cookie-info">Куки сохранены: ' + short + '</div>');
                    }
                    Noty.show('HDrezka: вход выполнен успешно');
                    if (Lampa.Params && rezkaCookieParam.length) Lampa.Params.update(rezkaCookieParam, [], null);
                }

                function finishErr(msg) {
                    st.removeClass('active error wait').addClass('error');
                    if (msg) Noty.show(msg);
                    if (Lampa.Params && rezkaCookieParam.length) Lampa.Params.update(rezkaCookieParam, [], null);
                }

                var net = new Lampa.Reguest();
                net.timeout(8000);
                net["native"](modProxyEnc2t(host + '/ajax/login/', loginEnc), function (res) {
                    var body = res && res.body ? res.body : res;
                    if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
                    if (!body || !body.success) {
                        return finishErr(body && body.message ? body.message : 'HDrezka: неверный логин или пароль');
                    }
                    var values = {};
                    var parsed = applySetCookie(res && res.headers && res.headers['set-cookie'], values, '');
                    if (!parsed.cookie) return finishErr('HDrezka: сервер не вернул куки');

                    var fullCookie = parsed.cookie.indexOf('PHPSESSID=') === -1
                        ? 'PHPSESSID=' + (parsed.sid || randomId(26)) + '; ' + parsed.cookie
                        : parsed.cookie;
                    var enc2 = isAndroid ? '' : loginEnc + 'param/Cookie=' + encodeURIComponent(fullCookie) + '/';
                    var headers2 = isAndroid ? { 'User-Agent': BASE_UA, 'Cookie': fullCookie } : {};

                    var net2 = new Lampa.Reguest();
                    net2.timeout(8000);
                    net2["native"](modProxyEnc2t(host + '/', enc2), function (res2) {
                        var json2 = typeof res2 === 'string' ? Lampa.Arrays.decodeJson(res2, {}) : res2;
                        var html2 = ((json2 && json2.body) || '').replace(/\n/g, '');
                        parsed = applySetCookie(json2 && json2.headers && json2.headers['set-cookie'], values, parsed.sid);

                        var verify = html2.match(/<span>MIRROR<\/span>.*<button type="submit" onclick="\$\.cookie(\([^)]*\))/);
                        if (verify) {
                            var vc = null;
                            try {
                                vc = (new Function('return (function(name, value){ return {name: name, value: value}; })' + verify[one]))();
                            } catch (e) { }
                            if (vc && vc.name) {
                                values[vc.name] = vc.value;
                                var ck2 = [];
                                for (var k2 in values) ck2.push(k2 + '=' + values[k2]);
                                var str2 = ck2.join('; ');
                                if (str2) Storage.set(KEY_REZKA_COOKIE, str2);
                                var fullCookie2 = str2.indexOf('PHPSESSID=') === -1
                                    ? 'PHPSESSID=' + (parsed.sid || randomId(26)) + '; ' + str2
                                    : str2;
                                var enc3 = isAndroid ? '' : loginEnc + 'param/Cookie=' + encodeURIComponent(fullCookie2) + '/';
                                var headers3 = isAndroid ? { 'User-Agent': BASE_UA, 'Cookie': fullCookie2 } : {};

                                var net3 = new Lampa.Reguest();
                                net3.timeout(8000);
                                net3["native"](modProxyEnc2t(host + '/', enc3), function (res3) {
                                    var json3 = typeof res3 === 'string' ? Lampa.Arrays.decodeJson(res3, {}) : res3;
                                    var html3 = ((json3 && json3.body) || '').replace(/\n/g, '');
                                    if (html3.match(/<span>MIRROR<\/span>.*<button type="submit" onclick="\$\.cookie(\([^)]*\))/)) {
                                        Storage.set(KEY_REZKA_COOKIE, '');
                                        return finishErr('Неподдерживаемое зеркало HDrezka');
                                    }
                                    applySetCookie(json3 && json3.headers && json3.headers['set-cookie'], values, parsed.sid);
                                    finishOk();
                                }, function () {
                                    finishOk();
                                }, false, { dataType: 'text', headers: headers3, returnHeaders: isAndroid });
                                return;
                            }
                        }
                        finishOk();
                    }, function () {
                        finishOk();
                    }, false, { dataType: 'text', headers: headers2, returnHeaders: isAndroid });
                }, function () {
                    finishErr('HDrezka: ошибка соединения с зеркалом');
                }, post, { headers: headers, returnHeaders: isAndroid });
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_MIRROR_FILMIX, placeholder: 'Нажмите, чтобы ввести', type: 'input', values: '', default: 'http://' + 'filmixapp.cyou' },
            field: { name: 'Зеркало Filmix', description: 'API-домен Filmix: filmixapp.cyou, filmixapp.vip или fxapp.biz. Сайт filmix.gg — не API, вписывать его не нужно' }
        });

        // --- Настройки Filmix ---
        var filmixTokenParam = {};
        // Токен хранится и заполняется автоматически
        var filmixPingTimer = null;
        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: 'cdn_filmix_add_device', type: 'button' },
            field: { name: 'Добавить устройство на Filmix', description: 'Получить код для ввода на filmix.gg/consoles' },
            onChange: function () {
                var userCode = '';
                var userToken = '';
                var isAndroid = typeof Lampa !== 'undefined' && Lampa.Platform && Lampa.Platform.is('android');
                var headers = isAndroid ? { 'User-Agent': FILMIX_UA } : {};
                var fxDevEnc = 'param/User-Agent=' + encodeURIComponent(FILMIX_UA) + '/';
                var modal = $('<div><div class="broadcast__text">Введите код на странице ' + FILMIX_SITE_HOST + '/consoles в вашем аккаунте!</div><div class="broadcast__device selector" style="text-align: center">Ожидаем код...</div><br><div class="broadcast__scan"><div></div></div></div>');

                Lampa.Modal.open({
                    title: 'Filmix',
                    html: modal,
                    onBack: function () {
                        clearInterval(filmixPingTimer);
                        Lampa.Modal.close();
                        Lampa.Controller.toggle('settings_component');
                    },
                    onSelect: function () {
                        if (userCode && Lampa.Utils && Lampa.Utils.copyTextToClipboard) {
                            Lampa.Utils.copyTextToClipboard(userCode, function () { Noty.show('Код скопирован'); }, function () { });
                        }
                    }
                });

                var devId = filmixState.devId;
                var tokenRetryDone = false;

                function settingsFxGet(suffix, ok, err, tout) {
                    var hosts = getFilmixHosts();
                    var netH = new Lampa.Reguest();
                    netH.timeout(tout || 8000);
                    var hi = 0;
                    function next() {
                        if (hi >= hosts.length) return err && err({ status: 0 });
                        netH["native"](hosts[hi++] + suffix, ok, next, false, { headers: { 'User-Agent': FILMIX_UA } });
                    }
                    next();
                }

                function startFilmixPing(codeToken) {
                    filmixPingTimer = setInterval(function () {
                        var netCheck = new Lampa.Reguest();
                        netCheck.timeout(8000);
                        settingsFxGet('/api/v2/user_profile' + filmixQueryParams(devId, codeToken), function (rawProf) {
                            var prof = rawProf;
                            if (typeof prof === 'string') {
                                try { prof = JSON.parse(prof); } catch (e) { prof = null; }
                            }
                            if (prof && prof.user_data && prof.user_data.login) {
                                clearInterval(filmixPingTimer);
                                Storage.set(KEY_FILMIX_TOKEN, codeToken);
                                filmixState.checked = false;
                                Lampa.Modal.close();
                                Noty.show('Filmix авторизован: ' + prof.user_data.login);
                                if (Lampa.Params && filmixTokenParam.length) Lampa.Params.update(filmixTokenParam, [], null);
                                Lampa.Controller.toggle('settings_component');
                            }
                        }, function () { }, 8000);
                    }, 5000);
                }

                function handleTokenResponse(rawFound, allowFallback) {
                    var found = rawFound;
                    if (typeof found === 'string') {
                        try { found = JSON.parse(found); } catch (e) { found = null; }
                    }
                    if (found && found.status == 'ok' && found.user_code) {
                        userToken = found.code;
                        userCode = found.user_code;
                        modal.find('.selector').text(userCode);
                        startFilmixPing(userToken);
                    } else if (found && (found.status || found.message)) {
                        // Сервер ответил ошибкой — показываем её и один раз пробуем со свежим device_id
                        console.warn('[CDN] filmix token_request:', JSON.stringify(found));
                        modal.find('.selector').text('Ответ API: ' + (found.message || found.status));
                        if (!tokenRetryDone) {
                            tokenRetryDone = true;
                            filmixState.devId = randomHex(16);
                            Storage.set(KEY_FILMIX_DEVID, filmixState.devId);
                            settingsFxGet('/api/v2/token_request' + filmixQueryParams(filmixState.devId, ''), function (raw2) {
                                handleTokenResponse(raw2, false);
                            }, function (a) {
                                modal.find('.selector').text('Ошибка сети (' + (a && a.status ? a.status : 'нет ответа') + ')');
                            }, 10000);
                        }
                        modal.find('.broadcast__scan').remove();
                    } else {
                        // Ответ есть, но без status/message — показываем, что вернул API
                        console.warn('[CDN] filmix token_request: неожиданный ответ', rawFound);
                        modal.find('.selector').text('Ответ API: ' + String(rawFound).substring(0, 120));
                        modal.find('.broadcast__scan').remove();
                        if (!tokenRetryDone) {
                            tokenRetryDone = true;
                            filmixState.devId = randomHex(16);
                            Storage.set(KEY_FILMIX_DEVID, filmixState.devId);
                            settingsFxGet('/api/v2/token_request' + filmixQueryParams(filmixState.devId, ''), function (raw2) {
                                handleTokenResponse(raw2, false);
                            }, function (a) {
                                modal.find('.selector').text('Ошибка сети (' + (a && a.status ? a.status : 'нет ответа') + ')');
                            }, 10000);
                        }
                    }
                }

                settingsFxGet('/api/v2/token_request' + filmixQueryParams(devId, ''), function (rawFound) {
                    handleTokenResponse(rawFound, false);
                }, function (a) {
                    modal.find('.selector').text('Ошибка сети (' + (a && a.status ? a.status : 'нет ответа') + ')');
                    modal.find('.broadcast__scan').remove();
                }, 10000);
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

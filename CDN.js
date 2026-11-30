(function () {
    'use strict';

    if (window.lordfilm_online_loaded) return;
    window.lordfilm_online_loaded = true;

    var Storage = Lampa.Storage;
    var Noty = Lampa.Noty;

    var KEY_BTN = 'lordfilm_button';        // кнопка на карточке
    var KEY_QUALITY = 'lordfilm_quality';   // предпочитаемое качество
    var KEY_LAST = 'lordfilm_last';         // последние просмотренные серии
    var KEY_SOURCE = 'lordfilm_source';     // выбранный источник (lordfilm / anixart)

    var PLAPI = 'https://' + 'plapi.' + 'cdnvideohub.com' + '/api/v1';
    var PUB_LORDFILM = 157;                 // publisher id LordFilm
    var PUB_ANIXART = 1103;                 // publisher id Anixart
    var PUB = PUB_LORDFILM;
    var MIRROR = 'https://' + 'lordfilm-baza.info';
    var ANIXART_MIRROR = 'https://' + 'anixart.site';

    function ensureTemplates() {
        if (!Lampa.Template.get('lordfilm_mod_item', {}, true)) {
            Lampa.Template.add('lordfilm_mod_item',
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
        }
    }

    // Приоритеты озвучек — таблица из оригинального плеера LordFilm
    var VOICE_WEIGHTS = {
        'dragon money studio': 16,
        'voice studio': 15,
        'cvh production': 14,
        'soundmasters': 13,
        'alexfilm': 12,
        'дубляж': 10,
        'red head sound': 9,
        'lostfilm': 8,
        'hdrezka': 7,
        'tvshows': 6,
        'anistar': -1,
        'субтитры': -2
    };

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

    function yearOf(card) {
        var d = card.release_date || card.first_air_date || '';
        var y = parseInt((d + '').slice(0, 4), 10);
        return isNaN(y) ? 0 : y;
    }

    function isSerialCard(card) {
        return Boolean(card.name || card.number_of_seasons || card.first_air_date);
    }

    function fileHash() {
        var s = Array.prototype.join.call(arguments, ':');
        return Lampa.Utils.hash(s);
    }

    /** GET JSON через Lampa.Reguest */
    function getJson(url, call, error) {
        var net = new Lampa.Reguest();
        net.timeout(20000);
        net.silent(url, function (data) {
            call(data);
        }, function (a, c) {
            if (error) error((a && a.status ? a.status : '') + ' ' + (c || ''));
        }, false, { dataType: 'json' });
        return net;
    }

    /** GET текст (HTML) через Lampa.Reguest */
    function getText(url, call, error, post_data) {
        var net = new Lampa.Reguest();
        net.timeout(20000);
        net.silent(url, function (data) {
            call(data);
        }, function (a, c) {
            if (error) error((a && a.status ? a.status : '') + ' ' + (c || ''));
        }, post_data || false, { dataType: 'text' });
        return net;
    }

    /**
     * each с ограничением параллельности (ES5, без Promise).
     * worker(item, done) обязан вызвать done() ровно один раз.
     * done рвёт синхронную цепочку через setTimeout — иначе синхронный
     * worker (кэш Reguest) может сложить стек на длинных списках.
     */
    function eachLimit(arr, limit, worker, done) {
        var i = 0, active = 0, finished = 0;
        function next() {
            if (finished >= arr.length) return done();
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
        if (!arr.length) return done();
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

    /** sources из /player/sv/video -> карта качеств Lampa */
    function sourcesToQuality(src) {
        var q = {};
        if (!src) return q;
        if (src.mpeg2kUrl) q['4K'] = src.mpeg2kUrl;
        else if (src.mpeg4kUrl) q['4K'] = src.mpeg4kUrl;
        if (src.mpegQhdUrl) q['1440p'] = src.mpegQhdUrl;
        if (src.mpegFullHdUrl) q['1080p'] = src.mpegFullHdUrl;
        if (src.mpegHighUrl) q['720p'] = src.mpegHighUrl;
        if (src.mpegMediumUrl) q['480p'] = src.mpegMediumUrl;
        if (src.mpegLowUrl) q['360p'] = src.mpegLowUrl;
        if (src.mpegLowestUrl) q['240p'] = src.mpegLowestUrl;
        if (src.mpegTinyUrl) q['144p'] = src.mpegTinyUrl;
        if (src.hlsUrl) q['HLS'] = src.hlsUrl;
        return q;
    }

    /**
     * Выбор URL по предпочитаемому качеству.
     * pref: 'auto' | 'uhd' | '1080' | '480' | '360'
     */
    function pickQuality(qualities, pref) {
        var order =
            pref == 'uhd' ? ['4K', '1080p', '480p', '360p'] :
            pref == '1080' ? ['1080p', '480p', '4K', '360p'] :
            pref == '480' ? ['480p', '360p', '1080p'] :
            pref == '360' ? ['360p', '480p', '240p', '1080p'] :
            ['4K', '1080p', '480p', '360p', '240p', '144p', 'HLS'];
        for (var i = 0; i < order.length; i++) {
            if (qualities[order[i]]) return { name: order[i], url: qualities[order[i]] };
        }
        for (var k in qualities) {
            if (qualities[k]) return { name: k, url: qualities[k] };
        }
        return null;
    }

    /** Вес озвучки: точное совпадение, потом по префиксу */
    function voiceWeight(name) {
        var n = norm(name);
        if (!n) return 0;
        if (VOICE_WEIGHTS[n] !== undefined) return VOICE_WEIGHTS[n];
        for (var k in VOICE_WEIGHTS) {
            if (n.indexOf(k) === 0) return VOICE_WEIGHTS[k];
        }
        return 0;
    }

    /** Лучший вариант озвучки из списка (по весу оригинального плеера) */
    function bestVoice(items) {
        var best = null, bw = -Infinity;
        (items || []).forEach(function (it) {
            var w = Math.max(voiceWeight(it.voiceStudio), voiceWeight(it.voiceType));
            if (w > bw) { bw = w; best = it; }
        });
        return best;
    }

    function voiceLabel(item) {
        var parts = [];
        if (item.voiceStudio) parts.push(item.voiceStudio);
        if (item.voiceType && norm(item.voiceType) != norm(item.voiceStudio)) parts.push(item.voiceType);
        return parts.join(' / ') || item.voiceType || 'Озвучка';
    }

    /**
     * Плоский список серий -> сезоны.
     * Возвращает [{season, episodes: [{episode, variants: [...], best}]}]
     * с автоматической лучшей озвучкой на серию.
     */
    function groupSeasons(items) {
        var smap = {};
        (items || []).forEach(function (it) {
            var s = it.season || 1, e = it.episode || 1;
            if (!smap[s]) smap[s] = {};
            if (!smap[s][e]) smap[s][e] = [];
            smap[s][e].push(it);
        });
        var seasons = [];
        for (var s in smap) {
            var episodes = [];
            for (var e in smap[s]) {
                episodes.push({
                    episode: parseInt(e, 10),
                    variants: smap[s][e],
                    best: bestVoice(smap[s][e])
                });
            }
            episodes.sort(function (a, b) { return a.episode - b.episode; });
            seasons.push({ season: parseInt(s, 10), episodes: episodes });
        }
        seasons.sort(function (a, b) { return a.season - b.season; });
        return seasons;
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
            if (imdb) return call({ url: playlistUrlImdb(imdb, activePub), idKey: 'imdb:' + imdb });

            if (card.source == 'tmdb' && card.id && Lampa.TMDB && Lampa.TMDB.external_imdb_id) {
                try {
                    Lampa.TMDB.external_imdb_id({
                        type: isSerialCard(card) ? 'tv' : 'movie',
                        id: card.id
                    }, function (id) {
                        id = String(id || '').replace(/^tt0*/, '');
                        if (id) return call({ url: playlistUrlImdb(id, activePub), idKey: 'imdb:' + id });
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

            function pushTitle(t) {
                if (!t || typeof t !== 'string') return;
                var clean = t.trim();
                var n = norm(clean);
                if (!n) return;
                if (want.indexOf(n) === -1) want.push(n);
                if (!attempts.some(function (a) { return norm(a) === n; })) {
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
                        pushTitle(t.title);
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
                        pushTitle(meta.title);
                        pushTitle(meta.name);
                        pushTitle(meta.original_title);
                        pushTitle(meta.original_name);
                        var alt = (meta.alternative_titles && (meta.alternative_titles.titles || meta.alternative_titles.results)) || [];
                        alt.forEach(function (t) {
                            if (t && (t.iso_3166_1 === 'RU' || t.iso_3166_1 === 'US' || t.iso_3166_1 === 'JP')) {
                                pushTitle(t.title);
                            }
                        });
                    }
                    startSearch();
                }, function () {
                    startSearch();
                });
                if (networks) networks.push(netTmdb);
                return;
            }

            startSearch();

            function tryQuery(i) {
                if (i >= attempts.length) return error && error('не найдено на ' + activeMirror);
                var net = getText(activeMirror + '/index.php?do=search', function (html) {
                    var links = extractPageLinks(html);
                    tryPages(links, 0, function (titleId, pub, aggr) {
                        call({
                            url: playlistUrlAggr(titleId, aggr || (isAnix ? 'mali' : 'kp'), pub || activePub),
                            idKey: (aggr || (isAnix ? 'mali' : 'kp')) + ':' + titleId
                        });
                    }, function () {
                        tryQuery(i + 1);
                    });
                }, function () {
                    tryQuery(i + 1);
                }, 'do=search&subaction=search&story=' + encodeURIComponent(attempts[i]));
                if (networks) networks.push(net);
            }

            function extractPageLinks(html) {
                var out = [], re = /href="((?:https?:\/\/[^"]+)?\/\d+-[^"#?]+\.html)"/gi, m;
                while ((m = re.exec(html)) && out.length < 6) {
                    var u = m[1];
                    if (u.charAt(0) == '/') u = activeMirror + u;
                    if (out.indexOf(u) == -1) out.push(u);
                }
                return out;
            }

            function tryPages(links, i, ok, fail) {
                if (i >= links.length) return fail();
                var net = getText(links[i], function (page) {
                    var titleId = (/data-title-id="\s*(\d+)\s*"/.exec(page) || [])[1];
                    var pub = (/data-publisher-id="\s*(\d+)\s*"/.exec(page) || [])[1];
                    var aggr = (/data-aggregator="\s*([a-z0-9_-]+)\s*"/i.exec(page) || [])[1];
                    var og = (/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(page) || [])[1];
                    var h1 = (/<h1[^>]*>([^<]+)<\/h1>/i.exec(page) || [])[1];
                    var pageTitle = norm(decodeEntities(og || h1 || ''));

                    if (titleId) {
                        var matched = !pageTitle || !want.length || want.some(function (w) {
                            return pageTitle.indexOf(w) !== -1 || w.indexOf(pageTitle) !== -1;
                        });
                        if (matched) return ok(titleId, pub, aggr);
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
        var self = this;
        object = object || {};
        if (!object.search) object.search = (object.movie && (object.movie.title || object.movie.name)) || '';
        if (!object.search_one) object.search_one = object.search;
        if (!object.search_two) object.search_two = (object.movie && (object.movie.original_title || object.movie.original_name)) || object.search;

        var explorer = new Lampa.Explorer(object);
        var scroll = new Lampa.Scroll({ mask: true, over: true });
        var filter = new Lampa.Filter(object);
        var initialized = false;
        var destroyed = false;
        var last;
        var networks = [];

        var SOURCES = [
            { name: 'lordfilm', title: 'LordFilm' },
            { name: 'anixart', title: 'Anixart' }
        ];

        var currentSource = Storage.get(KEY_SOURCE, 'lordfilm');
        if (!SOURCES.some(function (s) { return s.name === currentSource; })) currentSource = 'lordfilm';

        var choice = { season: 0, voice: 0, voice_name: '' };
        var extract = { isSerial: false, titleName: '', items: [], seasons: [], voices: [] };
        var idKey = '';

        ensureTemplates();
        scroll.body().addClass('torrent-list');
        scroll.minus(explorer.render().find('.explorer__files-head'));

        function sourceTitle(name) {
            var found = SOURCES.filter(function (s) { return s.name === name; })[0];
            return found ? found.title : 'LordFilm';
        }

        function closeFilter() {
            if ($('body').hasClass('selectbox--open')) Lampa.Select.close();
        }

        function resetView() {
            last = filter.render().find('.selector').eq(0)[0];
            scroll.render().find('.empty').remove();
            scroll.clear();
            scroll.reset();
        }

        function setLoader(status) {
            try {
                if (self.activity && self.activity.loader) self.activity.loader(status);
            } catch (e) { }
        }

        function showEmpty(msg) {
            resetView();
            var empty = Lampa.Template.get('list_empty');
            if (msg) empty.find('.empty__descr').text(msg);
            scroll.append(empty);
            setLoader(false);
            Lampa.Controller.toggle('content');
        }

        function updateFilterUI() {
            var select = [];
            var chosen = [];

            select.push({
                title: Lampa.Lang.translate('torrent_parser_reset') || 'Сбросить фильтр',
                reset: true
            });

            var srcItems = SOURCES.map(function (s, i) {
                return { title: s.title, selected: s.name === currentSource, index: i };
            });
            select.push({
                title: 'Источник',
                subtitle: sourceTitle(currentSource),
                items: srcItems,
                stype: 'source'
            });

            if (extract.voices.length) {
                var vItems = extract.voices.map(function (v, i) {
                    return { title: v, selected: i === choice.voice, index: i };
                });
                select.push({
                    title: Lampa.Lang.translate('torrent_parser_voice') || 'Озвучка',
                    subtitle: extract.voices[choice.voice],
                    items: vItems,
                    stype: 'voice'
                });
                if (extract.voices.length > 1) {
                    chosen.push((Lampa.Lang.translate('torrent_parser_voice') || 'Озвучка') + ': ' + extract.voices[choice.voice]);
                }
            }

            if (extract.seasons.length) {
                var sItems = extract.seasons.map(function (s, i) {
                    return { title: 'Сезон ' + s, selected: i === choice.season, index: i };
                });
                select.push({
                    title: Lampa.Lang.translate('torrent_serial_season') || 'Сезон',
                    subtitle: 'Сезон ' + extract.seasons[choice.season],
                    items: sItems,
                    stype: 'season'
                });
                if (extract.seasons.length > 1) {
                    chosen.push((Lampa.Lang.translate('torrent_serial_season') || 'Сезон') + ': Сезон ' + extract.seasons[choice.season]);
                }
            }

            filter.set('filter', select);
            filter.set('sort', SOURCES.map(function (s) {
                return { source: s.name, title: s.title, selected: s.name === currentSource };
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
                titleName: data.titleName || object.movie.title || object.movie.name || '',
                items: items,
                seasons: seasons,
                voices: voices
            };
        }

        function filteredItems() {
            if (!extract.isSerial) {
                return extract.items.map(function (it) {
                    return {
                        title: voiceLabel(it),
                        quality: '4K / 1080p',
                        info: ' / ' + sourceTitle(currentSource),
                        vkId: it.vkId,
                        raw: it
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
                    title: 'S' + activeSeason + ' / Серия ' + ep,
                    quality: '4K / 1080p',
                    info: ' / ' + activeVoice,
                    season: activeSeason,
                    episode: ep,
                    vkId: it.vkId,
                    raw: it
                };
            });
        }

        function playEntry(entry, allEntries) {
            if (entry.loading) return;
            entry.loading = true;
            setLoader(true);

            var net = getJson(videoUrl(entry.vkId), function (data) {
                entry.loading = false;
                if (destroyed) return;
                setLoader(false);

                var qualities = sourcesToQuality(data && data.sources);
                var pick = pickQuality(qualities, Storage.get(KEY_QUALITY, 'auto'));
                if (!pick) {
                    Noty.show(sourceTitle(currentSource) + ': нет играбельного качества');
                    return;
                }

                if (object.movie && object.movie.id) {
                    try { Lampa.Favorite.add('history', object.movie, 100); } catch (e) { }
                }

                var first = {
                    title: entry.season ? entry.title : extract.titleName + ' / ' + entry.title,
                    url: pick.url,
                    quality: qualities,
                    timeline: entry.timeline,
                    season: entry.season,
                    episode: entry.episode,
                    card: object.movie,
                    source: sourceTitle(currentSource)
                };

                Lampa.Player.play(first);

                if (entry.season && allEntries.length > 1) {
                    var playlist = allEntries.map(function (el) {
                        if (el === entry) return first;
                        var cell = {
                            title: el.title,
                            timeline: el.timeline,
                            season: el.season,
                            episode: el.episode,
                            url: function (call) {
                                getJson(videoUrl(el.vkId), function (d) {
                                    var q = sourcesToQuality(d && d.sources);
                                    var p = pickQuality(q, Storage.get(KEY_QUALITY, 'auto'));
                                    cell.url = p ? p.url : '';
                                    cell.quality = q;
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
            }, function () {
                entry.loading = false;
                if (destroyed) return;
                setLoader(false);
                Noty.show(sourceTitle(currentSource) + ': не удалось получить поток');
            });

networks.push(net);
}
function renderList() {
resetView();
updateFilterUI();
var entries = filteredItems();
if (!entries.length) return showEmpty('По выбранному фильтру нет серий.');
var viewed = Lampa.Storage.cache('online_view', 5000, []);
entries.forEach(function (entry) {
var hash = fileHash(currentSource, idKey, entry.vkId);
var view = Lampa.Timeline.view(hash);
entry.timeline = view;
var item = Lampa.Template.get('lordfilm_mod_item', entry);
item.append(Lampa.Timeline.render(view));
if (Lampa.Timeline.details) {
item.find('.online__quality').append(Lampa.Timeline.details(view, ' / '));
}
                if (viewed.indexOf(hash) !== -1) {
                    item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
                }
                item.on('hover:enter', function () {
                    if (viewed.indexOf(hash) === -1) {
                        viewed.push(hash);
                        item.append('<div class="torrent-item__viewed">' + Lampa.Template.get('icon_star', {}, true) + '</div>');
                        Lampa.Storage.set('online_view', viewed);
                    }
                    playEntry(entry, entries);

}).on('hover:focus', function (e) {
last = e.target;
scroll.update($(e.target), true);
});
scroll.append(item);
});
last = scroll.render().find('.selector').eq(0)[0];
Lampa.Controller.toggle('content');
}
function changeSource(newSource) {
currentSource = newSource;
Storage.set(KEY_SOURCE, currentSource);
choice = { season: 0, voice: 0, voice_name: '' };
closeFilter();
run();
}
        function run() {
            setLoader(true);
            resetView();
            extract = { isSerial: false, titleName: '', items: [], seasons: [], voices: [] };
            updateFilterUI();

            var searchMovie = object.clarification
                ? Object.assign({}, object.movie, {
                    title: object.search,
                    name: object.search,
                    original_title: '',
                    original_name: '',
                    imdb_id: '',
                    alternative_titles: null
                })
                : object.movie;

            resolvePlaylist(searchMovie, currentSource, function (target) {
                idKey = target.idKey;
                var net = getJson(target.url, function (data) {
                    if (destroyed) return;
                    setLoader(false);
                    if (!data || !(data.items instanceof Array) || !data.items.length) {
                        return showEmpty('На ' + sourceTitle(currentSource) + ' ничего не найдено.');
                    }
                    buildExtract(data);
                    renderList();
                }, function () {
                    if (destroyed) return;
                    showEmpty('API ' + sourceTitle(currentSource) + ' не ответил.');
                });
                networks.push(net);
            }, function (err) {
                if (destroyed) return;
                showEmpty(sourceTitle(currentSource) + ': ' + (err || 'не найдено'));
            }, networks);
        }

        this.create = function () {
            filter.onSearch = function (value) {
                Lampa.Activity.replace({
                    url: '',
                    title: 'LordFilm',
                    component: 'lordfilm_online',
                    movie: object.movie,
                    search: value,
                    search_one: value,
                    search_two: value,
                    clarification: true,
                    page: 1
                });
            };

            filter.onBack = function () { self.start(); };
            filter.onSelect = function (type, a, b) {
                if (type === 'filter') {
                    if (a.reset) {
                        choice = { season: 0, voice: 0, voice_name: '' };
                        if (extract.items.length) {
                            buildExtract({ isSerial: extract.isSerial, titleName: extract.titleName, items: extract.items });
                            renderList();
                        }
                        closeFilter();
                    } else if (a.stype === 'source') {
                        changeSource(SOURCES[b.index].name);
                    } else if (a.stype === 'voice') {
                        choice.voice = b.index;
                        choice.voice_name = extract.voices[b.index];
                        closeFilter();
                        renderList();
                    } else if (a.stype === 'season') {
                        choice.season = b.index;
                        buildExtract({ isSerial: extract.isSerial, titleName: extract.titleName, items: extract.items });
                        closeFilter();
                        renderList();
                    }
                } else if (type === 'sort') {
                    changeSource(a.source);
                }
            };

            updateFilterUI();
            if (filter.render().find('.filter--sort span').length) {
                filter.render().find('.filter--sort span').text(Lampa.Lang.translate('online_mod_balanser') || 'Источник');
            }
            explorer.appendHead(filter.render());
            explorer.appendFiles(scroll.render());

            return this.render();
        };

        this.start = function () {
            if (Lampa.Activity.active().activity !== this.activity) return;

            if (!initialized) {
                initialized = true;
                run();
            }

            Lampa.Background.immediately(Lampa.Utils.cardImgBackground(object.movie));
            Lampa.Controller.add('content', {
                toggle: function () {
                    Lampa.Controller.collectionSet(scroll.render(), explorer.render());
                    Lampa.Controller.collectionFocus(last || false, scroll.render());
                },
                up: function () {
                    if (navigator_can('up')) navigator_move('up');
                    else Lampa.Controller.toggle('head');
                },
                down: function () { navigator_move('down'); },
                right: function () {
                    if (navigator_can('right')) navigator_move('right');
                    else filter.show(Lampa.Lang.translate('title_filter') || 'Фильтр', 'filter');
                },
                left: function () {
                    if (navigator_can('left')) navigator_move('left');
                    else Lampa.Controller.toggle('menu');
                },
                back: this.back
            });
            Lampa.Controller.toggle('content');
        };
		
function navigator_can(dir) {
try { return typeof Navigator !== 'undefined' && Navigator.canmove(dir); } catch (e) { return false; }
}
function navigator_move(dir) {
try { if (typeof Navigator !== 'undefined') Navigator.move(dir); } catch (e) { }
}
this.back = function () { Lampa.Activity.backward(); };
this.pause = function () { };
this.stop = function () { };
this.render = function (js) { return explorer.render(js); };
this.destroy = function () {
destroyed = true;
networks.forEach(function (n) { try { n.clear(); } catch (e) { } });
explorer.destroy();
scroll.destroy();
networks = null;
};
}

    // ------------------------------------------------------------------
    // Кнопка на карточке фильма
    // ------------------------------------------------------------------

    var BUTTON_HTML =
        '<div class="full-start__button selector view--online lordfilm--button" data-subtitle="кино с LordFilm">' +
        '  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm1 2v12h14V6H5zm4 2.5 6 3.5-6 3.5v-7z"/></svg>' +
        '  <span>LordFilm</span>' +
        '</div>';

    function openLordFilm(movie) {
        var title = movie.title || movie.name || '';
        Lampa.Component.add('lordfilm_online', component);
        Lampa.Activity.push({
            url: '',
            title: 'LordFilm',
            component: 'lordfilm_online',
            movie: movie,
            search: title,
            search_one: title,
            search_two: movie.original_title || movie.original_name || title,
            page: 1
        });
    }

    function addButton(e) {
        if (!flagOn(KEY_BTN, true)) return;
        var body = e.body;
        if (!body || !body.length) return;
        if (body.find('.lordfilm--button').length) return;

        var btn = $(BUTTON_HTML);
        btn.on('hover:enter', function () {
            openLordFilm(e.data.movie);
        });

        // после кнопки «Онлайн» (free-online), иначе после торрентов, иначе в контейнер
        var freebtn = body.find('.free-online--button');
        var torrent = body.find('.view--torrent');
        var container = body.find('.buttons--container');
        if (freebtn.length) freebtn.after(btn);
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
            name: 'LordFilm',
            icon: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1zm5 4.5 6 3.5-6 3.5v-7z"/></svg>'
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: { name: KEY_BTN, type: 'trigger', default: true },
            field: {
                name: 'Кнопка «LordFilm» на карточке',
                description: 'Показывать кнопку рядом с торрентами'
            }
        });

        Lampa.SettingsApi.addParam({
            component: 'lordfilm',
            param: {
                name: KEY_QUALITY, type: 'select', default: 'auto',
                values: {
                    'auto': 'Авто (лучшее)',
                    'uhd': '4K/UHD',
                    '1080': '1080p',
                    '480': '480p',
                    '360': '360p'
                }
            },
            field: {
                name: 'Предпочитаемое качество',
                description: '4K есть не у всех фильмов; если выбранного нет — берётся ближайшее'
            }
        });
    }

    // ------------------------------------------------------------------
    // Запуск
    // ------------------------------------------------------------------

    function init() {
        Lampa.Component.add('lordfilm_online', component);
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
        yearOf: yearOf,
        isSerialCard: isSerialCard,
        flagOn: flagOn,
        voiceWeight: voiceWeight,
        bestVoice: bestVoice,
        voiceLabel: voiceLabel,
        sourcesToQuality: sourcesToQuality,
        pickQuality: pickQuality,
        groupSeasons: groupSeasons,
        playlistUrlImdb: playlistUrlImdb,
        playlistUrlKp: playlistUrlKp,
        videoUrl: videoUrl,
        eachLimit: eachLimit,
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

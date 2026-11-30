    if (kpId) {
        var pathsWithKp = ['kp/' + encodeURIComponent(kpId)];
        if (imdb) pathsWithKp.push('imdb/' + encodeURIComponent(imdb));
        return tryEmbed(pathsWithKp, 0, 0);
    }

    var kpNet = new Lampa.Reguest();
    kpNet.timeout(8000);
    var z = 0;
    var kpQueryUrl = imdb
        ? (KP_PROXY + KP_UNOFFICIAL_API + '/api/v2.2/films?imdbId=' + encodeURIComponent(imdb))
        : (KP_PROXY + KP_UNOFFICIAL_API + '/api/v2.1/films/search-by-keyword?keyword=' + encodeURIComponent(title));

    kpNet.silent(kpQueryUrl, function (json) {
        if (destroyed) return;
        var list = (json && (json.items || json.films)) || [];
        var first = list[z];
        var foundKp = first && (first.kinopoiskId || first.filmId);
        var paths = [];
        if (foundKp) {
            searchMovie.kinopoisk_id = foundKp;
            paths.push('kp/' + encodeURIComponent(foundKp));
        }
        if (imdb) paths.push('imdb/' + encodeURIComponent(imdb));
        if (paths.length) return tryEmbed(paths, 0, 0);
        empty('По запросу (' + title + ') в Collaps нет результатов.');
    }, function () {
        if (destroyed) return;
        if (imdb) return tryEmbed(['imdb/' + encodeURIComponent(imdb)], 0, 0);
        empty('Не удалось определить ID для Collaps.');
    }, false, {
        headers: { 'X-API-KEY': KP_KEYS[z] }
    });
    networks.push(kpNet);

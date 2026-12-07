(function () {
    const SITE_STATS_CONFIG = {
        apiBase: 'https://api.luotian.cyou/api/stats',
        skipHitOnLocalhost: true,
        timeoutMs: 5000
    };

    const isLocalHost = () => {
        const h = window.location.hostname;
        return h === 'localhost' || h === '127.0.0.1' || h === '::1';
    };

    const normalizePath = (pathname) => {
        let p = pathname || '/';
        try {
            p = decodeURIComponent(p);
        } catch (e) {}
        if (!p.startsWith('/')) p = '/' + p;
        p = p.replace(/\/{2,}/g, '/');
        if (p.endsWith('/index.html')) {
            p = p.slice(0, -'index.html'.length);
        }
        if (p !== '/' && !p.endsWith('.html') && !p.endsWith('/')) {
            p += '/';
        }
        return p;
    };

    const formatNum = (val) => {
        if (typeof val !== 'number' || Number.isNaN(val)) return '--';
        return val.toLocaleString('zh-CN');
    };

    const ensureAsideWebinfoRows = () => {
        const webinfo = document.querySelector('#aside-content .card-webinfo .webinfo');
        if (!webinfo) return;
        if (document.getElementById('lt-site-uv') && document.getElementById('lt-site-pv')) return;

        const createRow = (label, id, statKey) => {
            const item = document.createElement('div');
            item.className = 'webinfo-item lt-webinfo-injected';
            item.innerHTML =
                `<div class="item-name">${label} :</div>` +
                `<div class="item-count" id="${id}" data-lt-stat="${statKey}"><i class="fa-solid fa-spinner fa-spin"></i></div>`;
            return item;
        };

        const uvRow = createRow('本站访客数', 'lt-site-uv', 'site_uv');
        const pvRow = createRow('本站总访问量', 'lt-site-pv', 'site_pv');

        const lastPushEl = document.getElementById('last-push-date');
        const lastPushItem = lastPushEl ? lastPushEl.closest('.webinfo-item') : null;
        if (lastPushItem && lastPushItem.parentNode === webinfo) {
            webinfo.insertBefore(uvRow, lastPushItem);
            webinfo.insertBefore(pvRow, lastPushItem);
        } else {
            webinfo.appendChild(uvRow);
            webinfo.appendChild(pvRow);
        }
    };

    const ensurePostMetaPv = () => {
        const secondLine = document.querySelector('#post-info #post-meta .meta-secondline');
        if (!secondLine) return;
        if (document.getElementById('lt-page-pv')) return;

        const sep = document.createElement('span');
        sep.className = 'post-meta-separator lt-meta-injected';
        sep.textContent = '|';

        const wrap = document.createElement('span');
        wrap.className = 'post-meta-pv-cv lt-meta-injected';
        wrap.innerHTML =
            '<i class="far fa-eye fa-fw post-meta-icon"></i>' +
            '<span class="post-meta-label">阅读量:</span>' +
            '<span id="lt-page-pv" data-lt-stat="page_pv"><i class="fa-solid fa-spinner fa-spin"></i></span>';

        secondLine.appendChild(sep);
        secondLine.appendChild(wrap);
    };

    const renderStats = (data) => {
        if (!data) return;
        window.__LUOTIAN_STATS__ = data;

        const map = {
            site_pv: data.site_pv,
            site_uv: data.site_uv,
            page_pv: data.page_pv,
            tool_uses: data.tool_uses,
            today_pv: data.today_pv,
            today_uv: data.today_uv
        };

        document.querySelectorAll('[data-lt-stat]').forEach((el) => {
            const key = el.getAttribute('data-lt-stat');
            if (Object.prototype.hasOwnProperty.call(map, key)) {
                el.textContent = formatNum(map[key]);
            }
        });

        window.dispatchEvent(new CustomEvent('luotian:stats-updated', { detail: data }));
    };

    const renderFallback = () => {
        document.querySelectorAll('[data-lt-stat]').forEach((el) => {
            if (el.querySelector('.fa-spinner') || !el.textContent.trim()) {
                el.textContent = '--';
            }
        });
    };

    const fetchWithTimeout = async (url, options = {}) => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), SITE_STATS_CONFIG.timeoutMs);
        try {
            const res = await fetch(url, { ...options, signal: controller.signal, mode: 'cors' });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            return await res.json();
        } finally {
            clearTimeout(timer);
        }
    };

    let lastRequestedKey = '';
    let lastRequestedAt = 0;

    const trackPageView = async () => {
        ensureAsideWebinfoRows();
        ensurePostMetaPv();

        const path = normalizePath(window.location.pathname);
        const now = Date.now();
        if (path === lastRequestedKey && now - lastRequestedAt < 1500) {
            if (window.__LUOTIAN_STATS__) renderStats(window.__LUOTIAN_STATS__);
            return;
        }
        lastRequestedKey = path;
        lastRequestedAt = now;

        try {
            let data;
            if (SITE_STATS_CONFIG.skipHitOnLocalhost && isLocalHost()) {
                data = await fetchWithTimeout(
                    `${SITE_STATS_CONFIG.apiBase}/query?path=${encodeURIComponent(path)}`,
                    { method: 'GET' }
                );
            } else {
                data = await fetchWithTimeout(`${SITE_STATS_CONFIG.apiBase}/hit`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        path,
                        title: document.title || '',
                        event_type: 'pageview'
                    })
                });
            }
            renderStats(data);
        } catch (err) {
            renderFallback();
        }
    };

    const reportToolUse = async (customPath) => {
        if (SITE_STATS_CONFIG.skipHitOnLocalhost && isLocalHost()) return;
        const path = normalizePath(customPath || window.location.pathname);
        try {
            const data = await fetchWithTimeout(`${SITE_STATS_CONFIG.apiBase}/hit`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    path,
                    title: document.title || '',
                    event_type: 'tool_use'
                })
            });
            renderStats(data);
        } catch (err) {
        }
    };

    window.LuoTianStats = {
        refresh: trackPageView,
        reportToolUse,
        renderStats
    };

    document.addEventListener('DOMContentLoaded', trackPageView);
    document.addEventListener('pjax:complete', trackPageView);
    if (document.readyState === 'interactive' || document.readyState === 'complete') {
        trackPageView();
    }
})();

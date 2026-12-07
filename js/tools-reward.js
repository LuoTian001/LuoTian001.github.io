(function () {
    const TOOL_REWARD_CONFIG = {
        wechatQR: '/img/core/QRs/wx.webp',
        alipayQR: '/img/core/QRs/zfb.webp',
        afdianUrl: '',
        afdianLabel: '爱发电',
        afdianModalBtnText: '⚡ 前往爱发电支持博主',
        // 在当前工具页连续成功处理满 3 次后触发非阻塞轻提示
        triggerThreshold: 3,
        // 轻提示自动消失时间
        toastDurationMs: 12000
    };

    // 当前页面的局部状态
    let pageSuccessCount = 0;
    let toastShownOnPage = false;
    let activeObservers = [];
    let toastTimer = null;
    let lastBase64ClickTs = 0;

    const getCleanPath = () => {
        let p = window.location.pathname || '/';
        if (p.endsWith('/index.html')) p = p.slice(0, -'index.html'.length);
        if (!p.endsWith('/')) p += '/';
        return p.toLowerCase();
    };

    const isToolsArea = () => /^\/tools\//.test(getCleanPath());
    const isSubToolPage = () => /^\/tools\/[^/]+\/$/.test(getCleanPath());
    const hasValidAfdian = () =>
        Boolean(TOOL_REWARD_CONFIG.afdianUrl && TOOL_REWARD_CONFIG.afdianUrl.trim());

    const ensureModal = () => {
        let backdrop = document.getElementById('lt-reward-backdrop');
        if (backdrop) return backdrop;

        backdrop = document.createElement('div');
        backdrop.id = 'lt-reward-backdrop';
        backdrop.className = 'lt-reward-backdrop';
        backdrop.setAttribute('role', 'dialog');
        backdrop.setAttribute('aria-modal', 'true');
        backdrop.setAttribute('aria-label', '支持博主');

        const afdianSection = hasValidAfdian()
            ? `<div class="lt-modal-afdian-wrap">
                   <a class="lt-btn-afdian lt-modal-afdian-btn" href="${TOOL_REWARD_CONFIG.afdianUrl}" target="_blank" rel="noopener noreferrer">
                       ${TOOL_REWARD_CONFIG.afdianModalBtnText}
                   </a>
               </div>`
            : '';

        backdrop.innerHTML = `
            <div class="lt-reward-modal">
                <button type="button" class="lt-reward-close" id="lt-reward-close-btn" aria-label="关闭">&times;</button>
                <h3 class="lt-reward-title">☕ 感谢支持洛天的小窝</h3>
                <p class="lt-reward-subtitle">所有在线工具均无广告免费开放，运行于个人自费服务器。<br>如果工具帮到了你，欢迎请博主喝杯奶茶支持网站的运行~</p>
                <div class="lt-reward-qrs">
                    <div class="lt-qr-card">
                        <img src="${TOOL_REWARD_CONFIG.wechatQR}" alt="微信赞赏码" class="no-lightbox" loading="lazy">
                        <span class="lt-qr-label wechat">微信赞赏</span>
                    </div>
                    <div class="lt-qr-card">
                        <img src="${TOOL_REWARD_CONFIG.alipayQR}" alt="支付宝赞赏码" class="no-lightbox" loading="lazy">
                        <span class="lt-qr-label alipay">支付宝赞赏</span>
                    </div>
                </div>
                ${afdianSection}
                <p class="lt-reward-note">每一份心意都将用于服务器与域名维护费用 (o゜▽゜)o☆</p>
            </div>
        `;

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
        });

        backdrop.querySelector('#lt-reward-close-btn').addEventListener('click', closeModal);

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && backdrop.classList.contains('lt-open')) {
                closeModal();
            }
        });

        document.body.appendChild(backdrop);
        return backdrop;
    };

    const openModal = () => {
        hideToast();
        const backdrop = ensureModal();
        requestAnimationFrame(() => backdrop.classList.add('lt-open'));
    };

    const closeModal = () => {
        const backdrop = document.getElementById('lt-reward-backdrop');
        if (backdrop) backdrop.classList.remove('lt-open');
    };

    const hideToast = () => {
        if (toastTimer) {
            clearTimeout(toastTimer);
            toastTimer = null;
        }
        const existing = document.getElementById('lt-reward-toast');
        if (!existing) return;
        existing.classList.remove('lt-show');
        setTimeout(() => {
            if (existing.parentNode) existing.parentNode.removeChild(existing);
        }, 300);
    };

    const showGentleToast = () => {
        hideToast();

        const toast = document.createElement('div');
        toast.id = 'lt-reward-toast';
        toast.className = 'lt-reward-toast';
        toast.setAttribute('role', 'status');
        toast.setAttribute('aria-live', 'polite');

        toast.innerHTML = `
            <div class="lt-toast-icon">☕</div>
            <div class="lt-toast-body">
                <p class="lt-toast-msg">本工具已使用 ${TOOL_REWARD_CONFIG.triggerThreshold} 次啦！如果觉得顺手，欢迎请博主喝杯奶茶支持网站运营喵~</p>
                <div class="lt-toast-actions">
                    <button type="button" class="lt-toast-cta" id="lt-toast-open-btn">打赏支持</button>
                    <button type="button" class="lt-toast-dismiss" id="lt-toast-later-btn">下次一定</button>
                </div>
            </div>
            <button type="button" class="lt-toast-close" id="lt-toast-close-btn" aria-label="关闭提示">&times;</button>
        `;

        toast.querySelector('#lt-toast-open-btn').addEventListener('click', openModal);
        toast.querySelector('#lt-toast-later-btn').addEventListener('click', hideToast);
        toast.querySelector('#lt-toast-close-btn').addEventListener('click', hideToast);

        const startAutoHide = () => {
            if (toastTimer) clearTimeout(toastTimer);
            toastTimer = setTimeout(hideToast, TOOL_REWARD_CONFIG.toastDurationMs);
        };
        toast.addEventListener('mouseenter', () => {
            if (toastTimer) {
                clearTimeout(toastTimer);
                toastTimer = null;
            }
        });
        toast.addEventListener('mouseleave', startAutoHide);

        document.body.appendChild(toast);
        requestAnimationFrame(() => toast.classList.add('lt-show'));
        startAutoHide();
    };

    const mountSupportBar = () => {
        const container = document.getElementById('article-container');
        if (!container) return;
        if (document.getElementById('lt-tool-support-bar')) return;

        const bar = document.createElement('div');
        bar.id = 'lt-tool-support-bar';
        bar.className = 'lt-tool-support-bar';

        const subTool = isSubToolPage();
        const statsHtml = subTool
            ? `<div class="lt-tool-support-stats">
                   <span class="lt-stat-chip">本页浏览：<span class="lt-stat-val" data-lt-stat="page_pv">--</span></span>
                   <span class="lt-stat-chip">累计服务：<span class="lt-stat-val" data-lt-stat="tool_uses">--</span></span>
               </div>`
            : `<div class="lt-tool-support-stats">
                   <span class="lt-stat-chip">工具箱访问：<span class="lt-stat-val" data-lt-stat="page_pv">--</span></span>
               </div>`;

        const afdianBtnHtml = hasValidAfdian()
            ? `<a class="lt-btn-afdian" href="${TOOL_REWARD_CONFIG.afdianUrl}" target="_blank" rel="noopener noreferrer">⚡ ${TOOL_REWARD_CONFIG.afdianLabel}</a>`
            : '';

        bar.innerHTML = `
            <div class="lt-tool-support-info">
                <p class="lt-tool-support-text">本工具完全免费，若对您有帮助，欢迎请博主喝杯咖啡 ☕</p>
                ${statsHtml}
            </div>
            <div class="lt-tool-support-actions">
                <button type="button" class="lt-btn-reward" id="lt-open-reward-btn">☕ 打赏支持</button>
                ${afdianBtnHtml}
            </div>
        `;

        bar.querySelector('#lt-open-reward-btn').addEventListener('click', openModal);
        container.appendChild(bar);

        if (window.__LUOTIAN_STATS__ && window.LuoTianStats) {
            window.LuoTianStats.renderStats(window.__LUOTIAN_STATS__);
        }
    };

    const recordToolSuccess = () => {
        if (!isSubToolPage()) return;

        pageSuccessCount += 1;

        if (window.LuoTianStats && typeof window.LuoTianStats.reportToolUse === 'function') {
            window.LuoTianStats.reportToolUse();
        }

        if (pageSuccessCount >= TOOL_REWARD_CONFIG.triggerThreshold && !toastShownOnPage) {
            toastShownOnPage = true;
            setTimeout(() => {
                if (isSubToolPage()) {
                    showGentleToast();
                }
            }, 450);
        }
    };

    const installFetchHook = () => {
        if (window.__LUOTIAN_FETCH_HOOKED__ || typeof window.fetch !== 'function') return;
        window.__LUOTIAN_FETCH_HOOKED__ = true;

        const nativeFetch = window.fetch.bind(window);
        window.fetch = async function (...args) {
            const response = await nativeFetch(...args);
            try {
                if (!isSubToolPage() || !response || !response.ok) return response;

                const req = args[0];
                const init = args[1] || {};
                const url = typeof req === 'string' ? req : (req && req.url) || '';
                const method = (init.method || (req && req.method) || 'GET').toUpperCase();

                if (method !== 'POST') return response;

                if (/\/api\/ocrlatex\/?(\?.*)?$/i.test(url)) {
                    response.clone().json().then((d) => {
                        if (d && !d.error && d.result && d.result.latex) recordToolSuccess();
                    }).catch(() => {});
                } else if (/\/api\/translate\/?(\?.*)?$/i.test(url)) {
                    response.clone().json().then((d) => {
                        if (d && d.data && Array.isArray(d.data.translations)) recordToolSuccess();
                    }).catch(() => {});
                } else if (/\/api\/style\/imgprocess\/?(\?.*)?$/i.test(url)) {
                    recordToolSuccess();
                } else if (/\/api\/videojiexi\/?(\?.*)?$/i.test(url)) {
                    recordToolSuccess();
                } else if (/\/api\/qrcode\/generate\/?(\?.*)?$/i.test(url)) {
                    recordToolSuccess();
                } else if (/\/api\/qrcode\/parse\/?(\?.*)?$/i.test(url)) {
                    response.clone().json().then((d) => {
                        if (d && d.success) recordToolSuccess();
                    }).catch(() => {});
                }
            } catch (e) {
            }
            return response;
        };
    };

    const attachDomToolObservers = () => {
        const path = getCleanPath();

        // 九宫格切图
        if (path === '/tools/splitter/') {
            const grid = document.getElementById('sp-grid-container');
            if (grid) {
                let debounceTimer = null;
                const observer = new MutationObserver((mutations) => {
                    const addedImg = mutations.some((m) =>
                        Array.from(m.addedNodes).some(
                            (n) => n.nodeType === 1 && n.classList && n.classList.contains('grid-item')
                        )
                    );
                    if (addedImg) {
                        clearTimeout(debounceTimer);
                        debounceTimer = setTimeout(() => recordToolSuccess(), 250);
                    }
                });
                observer.observe(grid, { childList: true });
                activeObservers.push(observer);
            }
        }

        // Base64 编解码
        if (path === '/tools/base64/') {
            const processBtn = document.getElementById('process-btn');
            const actionBtn = document.getElementById('action-btn');
            if (processBtn && actionBtn) {
                const onProcessClick = () => {
                    lastBase64ClickTs = Date.now();
                };
                processBtn.addEventListener('click', onProcessClick, true);

                let debounceTimer = null;
                const observer = new MutationObserver(() => {
                    const withinWindow = Date.now() - lastBase64ClickTs < 2000;
                    const visible = actionBtn.style.display && actionBtn.style.display !== 'none';
                    if (withinWindow && visible) {
                        clearTimeout(debounceTimer);
                        debounceTimer = setTimeout(() => {
                            lastBase64ClickTs = 0;
                            recordToolSuccess();
                        }, 180);
                    }
                });
                observer.observe(actionBtn, { attributes: true, attributeFilter: ['style', 'class'] });
                activeObservers.push({
                    disconnect() {
                        observer.disconnect();
                        processBtn.removeEventListener('click', onProcessClick, true);
                    }
                });
            }
        }
    };

    const cleanup = () => {
        activeObservers.forEach((obs) => {
            try {
                obs.disconnect();
            } catch (e) {}
        });
        activeObservers = [];
        pageSuccessCount = 0;
        toastShownOnPage = false;
        hideToast();
    };

    const init = () => {
        cleanup();
        if (!isToolsArea()) return;
        installFetchHook();
        mountSupportBar();
        if (isSubToolPage()) {
            attachDomToolObservers();
        }
    };

    // 预留标准自定义事件
    window.addEventListener('luotian:tool-success', recordToolSuccess);

    // 暴露调试与扩展 API
    window.LuoTianToolReward = {
        openModal,
        closeModal,
        recordSuccess: recordToolSuccess
    };

    document.addEventListener('DOMContentLoaded', init);
    document.addEventListener('pjax:complete', init);
    document.addEventListener('pjax:send', cleanup);
    if (document.readyState === 'interactive' || document.readyState === 'complete') {
        init();
    }
})();

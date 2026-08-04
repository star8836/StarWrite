'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

declare global {
  interface Navigator {
    standalone?: boolean;
  }
}

const DISMISS_KEY = 'starwrite-pwa-install-dismissed-at';
const DISMISS_DAYS = 7;

function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
}

export default function PwaManager() {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIosGuide, setShowIosGuide] = useState(false);
  const [visible, setVisible] = useState(false);

  const isIos = useMemo(() => typeof navigator !== 'undefined' && /iphone|ipad|ipod/i.test(navigator.userAgent), []);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') {
      // 开发环境的 webpack chunk 会持续变化，旧 Service Worker 缓存会造成
      // 页面能显示但 React 无法水合，表现为登录入口消失且所有按钮失效。
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.getRegistrations()
          .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
          .catch(() => {});
      }
      if ('caches' in window) {
        caches.keys()
          .then(keys => Promise.all(keys.filter(key => key.startsWith('starwrite-shell-')).map(key => caches.delete(key))))
          .catch(() => {});
      }
      return;
    }
    // Service Worker 只在 HTTPS 或 localhost 等安全上下文注册；普通局域网 HTTP 无法启用 PWA。
    if ('serviceWorker' in navigator && window.isSecureContext) {
      const register = () => navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch(() => {});
      if (document.readyState === 'complete') register();
      else window.addEventListener('load', register, { once: true });
    }

    if (isStandalone()) return;

    const dismissedAt = Number(window.localStorage.getItem(DISMISS_KEY) || 0);
    const isRecentlyDismissed = Date.now() - dismissedAt < DISMISS_DAYS * 24 * 60 * 60 * 1000;
    if (isRecentlyDismissed) return;

    // Chromium 将原生安装提示交给页面保存，用户点击项目按钮时再调用 prompt()。
    const onBeforeInstall = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
      setVisible(true);
    };
    const onInstalled = () => {
      setInstallPrompt(null);
      setVisible(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);

    let iosTimer = 0;
    // iOS 没有 beforeinstallprompt，只能提示用户通过“分享 -> 添加到主屏幕”安装。
    if (isIos && window.isSecureContext) {
      iosTimer = window.setTimeout(() => {
        setShowIosGuide(true);
        setVisible(true);
      }, 1400);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.clearTimeout(iosTimer);
    };
  }, [isIos]);

  const dismiss = () => {
    window.localStorage.setItem(DISMISS_KEY, String(Date.now()));
    setVisible(false);
  };

  const install = async () => {
    if (!installPrompt) return;
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setVisible(false);
    setInstallPrompt(null);
  };

  if (!visible || isStandalone()) return null;

  return (
    <aside className="pwa-install-card" aria-live="polite">
      <span className="pwa-install-icon" aria-hidden="true">★</span>
      <div className="pwa-install-copy">
        <strong>把 StarWrite 安装到桌面</strong>
        <span>{showIosGuide && !installPrompt ? '点击浏览器分享按钮，再选择“添加到主屏幕”' : '独立窗口打开，不再显示浏览器地址栏'}</span>
      </div>
      {installPrompt ? (
        <button type="button" className="pwa-install-action" onClick={install}><Download size={15} />安装</button>
      ) : (
        <span className="pwa-ios-share" aria-hidden="true"><Share2 size={17} /></span>
      )}
      <button type="button" className="pwa-install-close" onClick={dismiss} aria-label="暂不安装"><X size={15} /></button>
    </aside>
  );
}

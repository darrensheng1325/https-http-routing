/**
 * Proxy Integration Helper
 * Automatically detects if proxy is needed and provides transparent WebSocket replacement
 */

(function() {
    'use strict';

    // Check if we need to use the proxy
    function needsProxy() {
        // If we're on HTTPS and trying to connect to HTTP, we need the proxy
        return location.protocol === 'https:' && 
               (location.hostname !== 'localhost' && location.hostname !== '127.0.0.1');
    }

    // Check if SharedWorker is supported
    function isSharedWorkerSupported() {
        return typeof SharedWorker !== 'undefined';
    }

    // Initialize proxy if needed
    function initProxy() {
        if (!needsProxy()) {
            console.log('Proxy not needed - using direct WebSocket connection');
            return false;
        }

        if (!isSharedWorkerSupported()) {
            console.warn('SharedWorker not supported - cannot use proxy');
            return false;
        }

        // Replace WebSocket with WebSocketProxy globally
        if (typeof WebSocketProxy !== 'undefined') {
            // Store original WebSocket for fallback
            window.OriginalWebSocket = window.WebSocket;
            window.WebSocket = WebSocketProxy;
            console.log('WebSocket proxy activated for HTTPS -> HTTP connection');
            return true;
        } else {
            console.error('WebSocketProxy not available');
            return false;
        }
    }

    // Auto-detect server URL helper
    function getServerWebSocketUrl(port = null) {
        const protocol = needsProxy() ? 'ws:' : (location.protocol === 'https:' ? 'wss:' : 'ws:');
        const hostname = location.hostname;
        const serverPort = port || (location.port || (location.protocol === 'https:' ? 443 : 80));
        
        return `${protocol}//${hostname}:${serverPort}`;
    }

    // Fallback function to revert to original WebSocket
    function fallbackToOriginal() {
        if (window.OriginalWebSocket) {
            window.WebSocket = window.OriginalWebSocket;
            console.log('Reverted to original WebSocket');
        }
    }

    // Enhanced connection helper with automatic retry
    function createProxyConnection(url, protocols, options = {}) {
        const {
            maxRetries = 3,
            retryDelay = 1000,
            onRetry = null,
            fallbackToHttp = true
        } = options;

        return new Promise((resolve, reject) => {
            let attempts = 0;

            function attemptConnection() {
                attempts++;
                
                const ws = new WebSocket(url, protocols);
                let resolved = false;

                const timeout = setTimeout(() => {
                    if (!resolved && ws.readyState === WebSocket.CONNECTING) {
                        ws.close();
                        retryOrFail();
                    }
                }, 10000); // 10 second timeout

                ws.onopen = () => {
                    resolved = true;
                    clearTimeout(timeout);
                    resolve(ws);
                };

                ws.onerror = ws.onclose = () => {
                    clearTimeout(timeout);
                    if (!resolved) {
                        retryOrFail();
                    }
                };

                function retryOrFail() {
                    if (attempts < maxRetries) {
                        console.log(`Connection attempt ${attempts} failed, retrying in ${retryDelay}ms...`);
                        if (onRetry) onRetry(attempts);
                        
                        setTimeout(() => {
                            // Try fallback to HTTP if we're on attempt 2+ and fallback is enabled
                            if (attempts >= 2 && fallbackToHttp && url.startsWith('wss:')) {
                                url = url.replace('wss:', 'ws:');
                                console.log('Falling back to HTTP WebSocket:', url);
                            }
                            attemptConnection();
                        }, retryDelay * attempts);
                    } else {
                        reject(new Error(`Failed to connect after ${maxRetries} attempts`));
                    }
                }
            }

            attemptConnection();
        });
    }

    // Export utilities
    window.ProxyUtils = {
        needsProxy,
        isSharedWorkerSupported,
        initProxy,
        getServerWebSocketUrl,
        fallbackToOriginal,
        createProxyConnection
    };

    // Auto-initialize if on HTTPS
    if (needsProxy() && isSharedWorkerSupported()) {
        // Wait for WebSocketProxy to be loaded
        if (typeof WebSocketProxy === 'undefined') {
            document.addEventListener('DOMContentLoaded', () => {
                setTimeout(initProxy, 100);
            });
        } else {
            initProxy();
        }
    }

})();
/**
 * WebSocket Proxy Client
 * Provides a WebSocket-like interface that communicates through a shared worker
 */

class WebSocketProxy extends EventTarget {
    constructor(url, protocols) {
        super();
        
        this.url = url;
        this.protocols = protocols;
        this.readyState = WebSocket.CONNECTING;
        this.connectionId = Math.random().toString(36).substr(2, 9);
        
        // WebSocket-like properties
        this.CONNECTING = 0;
        this.OPEN = 1;
        this.CLOSING = 2;
        this.CLOSED = 3;
        
        this.bufferedAmount = 0;
        this.extensions = '';
        this.protocol = '';
        
        // Event handlers (WebSocket API compatibility)
        this.onopen = null;
        this.onclose = null;
        this.onmessage = null;
        this.onerror = null;
        
        this.initWorker();
    }

    static get CONNECTING() { return 0; }
    static get OPEN() { return 1; }
    static get CLOSING() { return 2; }
    static get CLOSED() { return 3; }

    initWorker() {
        try {
            // Try to get the worker, create if it doesn't exist
            this.worker = new SharedWorker('./proxy-worker.js');
            this.port = this.worker.port;
            
            this.port.onmessage = (event) => {
                this.handleWorkerMessage(event.data);
            };

            this.port.onmessageerror = (error) => {
                console.error('Proxy port message error:', error);
                this.triggerError(new Error('Communication error with proxy worker'));
            };

            // Start the port and initiate connection
            this.port.start();
            this.connect();

        } catch (error) {
            console.error('Failed to create shared worker:', error);
            this.triggerError(error);
        }
    }

    connect() {
        this.port.postMessage({
            type: 'connect',
            connectionId: this.connectionId,
            data: { url: this.url, protocols: this.protocols }
        });
    }

    handleWorkerMessage(data) {
        const { type, connectionId } = data;
        
        // Only handle messages for this connection
        if (connectionId !== this.connectionId) {
            return;
        }

        switch (type) {
            case 'open':
                this.readyState = WebSocket.OPEN;
                this.triggerOpen();
                break;
                
            case 'message':
                this.triggerMessage(data.data);
                break;
                
            case 'close':
                this.readyState = WebSocket.CLOSED;
                this.triggerClose(data.code, data.reason);
                break;
                
            case 'error':
                this.triggerError(new Error(data.error));
                break;
        }
    }

    send(data) {
        if (this.readyState !== WebSocket.OPEN) {
            throw new Error('WebSocket is not open');
        }

        // Handle different data types
        let message = data;
        if (data instanceof ArrayBuffer) {
            message = data;
        } else if (data instanceof Uint8Array) {
            message = data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
        } else if (typeof data === 'string') {
            message = data;
        } else {
            message = String(data);
        }

        this.port.postMessage({
            type: 'send',
            connectionId: this.connectionId,
            data: { message }
        });
    }

    close(code = 1000, reason = '') {
        if (this.readyState === WebSocket.CLOSING || this.readyState === WebSocket.CLOSED) {
            return;
        }
        
        this.readyState = WebSocket.CLOSING;
        
        this.port.postMessage({
            type: 'close',
            connectionId: this.connectionId,
            data: { code, reason }
        });
    }

    // Event trigger methods (maintaining WebSocket API compatibility)
    triggerOpen() {
        const event = new Event('open');
        this.dispatchEvent(event);
        if (this.onopen) {
            this.onopen(event);
        }
    }

    triggerMessage(data) {
        const event = new MessageEvent('message', { data });
        this.dispatchEvent(event);
        if (this.onmessage) {
            this.onmessage(event);
        }
    }

    triggerClose(code, reason) {
        const event = new CloseEvent('close', { code, reason });
        this.dispatchEvent(event);
        if (this.onclose) {
            this.onclose(event);
        }
    }

    triggerError(error) {
        const event = new Event('error');
        event.error = error;
        this.dispatchEvent(event);
        if (this.onerror) {
            this.onerror(event);
        }
    }

    // Cleanup when page unloads
    disconnect() {
        if (this.port) {
            this.port.postMessage({
                type: 'disconnect',
                connectionId: this.connectionId
            });
        }
    }
}

// Auto-cleanup on page unload
if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', () => {
        // This will be handled by the shared worker cleanup
    });
}

// Export for use in modules or assign to global scope
if (typeof module !== 'undefined' && module.exports) {
    module.exports = WebSocketProxy;
} else if (typeof window !== 'undefined') {
    window.WebSocketProxy = WebSocketProxy;
}
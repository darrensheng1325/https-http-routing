/**
 * Shared Worker Proxy for HTTPS to HTTP WebSocket connections
 * This worker acts as a proxy to allow HTTPS clients to connect to HTTP servers
 */

class WebSocketProxy {
    constructor() {
        this.connections = new Map();
        this.nextConnectionId = 0;
        this.ports = new Set();
    }

    handleConnection(port) {
        this.ports.add(port);
        
        port.onmessage = (event) => {
            const { type, connectionId, data } = event.data;
            
            switch (type) {
                case 'connect':
                    this.createConnection(connectionId, data.url, port);
                    break;
                case 'send':
                    this.sendMessage(connectionId, data.message);
                    break;
                case 'close':
                    this.closeConnection(connectionId);
                    break;
                case 'disconnect':
                    this.handlePortDisconnect(port);
                    break;
            }
        };

        port.onmessageerror = (error) => {
            console.error('Worker port message error:', error);
        };

        port.start();
    }

    createConnection(connectionId, url, port) {
        try {
            const ws = new WebSocket(url);
            
            ws.onopen = () => {
                port.postMessage({
                    type: 'open',
                    connectionId
                });
            };

            ws.onmessage = (event) => {
                // Handle both binary and text messages
                if (event.data instanceof ArrayBuffer) {
                    port.postMessage({
                        type: 'message',
                        connectionId,
                        data: event.data
                    }, [event.data.slice()]);
                } else if (event.data instanceof Blob) {
                    // Convert Blob to ArrayBuffer
                    event.data.arrayBuffer().then(buffer => {
                        port.postMessage({
                            type: 'message',
                            connectionId,
                            data: buffer
                        }, [buffer]);
                    });
                } else {
                    // Text message
                    port.postMessage({
                        type: 'message',
                        connectionId,
                        data: event.data
                    });
                }
            };

            ws.onclose = (event) => {
                port.postMessage({
                    type: 'close',
                    connectionId,
                    code: event.code,
                    reason: event.reason
                });
                this.connections.delete(connectionId);
            };

            ws.onerror = (event) => {
                port.postMessage({
                    type: 'error',
                    connectionId,
                    error: 'WebSocket connection error'
                });
            };

            this.connections.set(connectionId, { ws, port });

        } catch (error) {
            port.postMessage({
                type: 'error',
                connectionId,
                error: error.message
            });
        }
    }

    sendMessage(connectionId, message) {
        const connection = this.connections.get(connectionId);
        if (connection && connection.ws.readyState === WebSocket.OPEN) {
            connection.ws.send(message);
        }
    }

    closeConnection(connectionId) {
        const connection = this.connections.get(connectionId);
        if (connection) {
            connection.ws.close();
            this.connections.delete(connectionId);
        }
    }

    handlePortDisconnect(port) {
        this.ports.delete(port);
        
        // Close connections associated with this port
        for (const [connectionId, connection] of this.connections) {
            if (connection.port === port) {
                connection.ws.close();
                this.connections.delete(connectionId);
            }
        }
    }
}

// Global proxy instance
const proxy = new WebSocketProxy();

// Handle new connections from different browser contexts
self.onconnect = (event) => {
    const port = event.ports[0];
    proxy.handleConnection(port);
};
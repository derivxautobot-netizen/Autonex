export const APP_ID = process.env.NEXT_PUBLIC_DERIV_APP_ID || "1089";
export const WS_URL = `wss://ws.derivws.com/websockets/v3?app_id=${APP_ID}`;
export const loginUrl = () => `https://oauth.deriv.com/oauth2/authorize?app_id=${APP_ID}&l=EN`;

export class DerivSocket {
  constructor(onMessage) { this.id = 0; this.pending = new Map(); this.onMessage = onMessage; this.ws = null; }
  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(WS_URL);
      this.ws.onopen = () => resolve();
      this.ws.onerror = () => reject(new Error("Could not reach Deriv"));
      this.ws.onclose = () => this.onMessage({ msg_type: "closed" });
      this.ws.onmessage = (e) => {
        const m = JSON.parse(e.data);
        const p = this.pending.get(m.req_id);
        if (p) { this.pending.delete(m.req_id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m); }
        this.onMessage(m);
      };
    });
  }
  send(req) {
    const req_id = ++this.id;
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error("Not connected"));
      this.pending.set(req_id, { resolve, reject });
      this.ws.send(JSON.stringify({ ...req, req_id }));
    });
  }
  close() { try { this.ws && this.ws.close(); } catch {} }
}

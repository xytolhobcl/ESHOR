/* ESCHER — ligação P2P entre dois browsers (PeerJS / WebRTC).
 * O anfitrião guarda o estado oficial; o convidado envia ações e recebe o estado. */
(function (root) {
  const PREFIX = 'escher-6f15-';
  const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

  function randomCode() {
    let s = '';
    for (let i = 0; i < 5; i++) s += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    return s;
  }

  const Net = {
    peer: null,
    conn: null,
    role: null,
    code: null,
    handlers: { data() {}, status() {}, error() {} },

    available() { return typeof root.Peer === 'function'; },

    on(h) { Object.assign(this.handlers, h); },

    connected() { return !!(this.conn && this.conn.open); },

    send(msg) {
      if (this.connected()) this.conn.send(msg);
    },

    close() {
      try { if (this.conn) this.conn.close(); } catch (e) { /* ignorar */ }
      try { if (this.peer) this.peer.destroy(); } catch (e) { /* ignorar */ }
      this.peer = this.conn = this.role = this.code = null;
    },

    _wire(conn) {
      this.conn = conn;
      conn.on('open', () => this.handlers.status('open'));
      conn.on('data', (d) => this.handlers.data(d));
      conn.on('close', () => { if (this.conn === conn) this.handlers.status('closed'); });
      conn.on('error', (e) => this.handlers.error('Erro na ligação: ' + (e.message || e.type || e)));
    },

    _peerCommon(peer) {
      peer.on('disconnected', () => {
        this.handlers.status('signal-lost');
        setTimeout(() => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); }, 1500);
      });
    },

    host(code, onReady) {
      if (!this.available()) return this.handlers.error('Não foi possível carregar o PeerJS (sem internet?).');
      this.close();
      this.role = 'host';
      this.code = code || randomCode();
      const peer = (this.peer = new root.Peer(PREFIX + this.code));
      this._peerCommon(peer);
      peer.on('open', () => onReady && onReady(this.code));
      peer.on('connection', (conn) => {
        if (this.conn && this.conn.open) { conn.on('open', () => { conn.send({ t: 'full' }); setTimeout(() => conn.close(), 300); }); return; }
        this._wire(conn);
      });
      peer.on('error', (e) => {
        if (e.type === 'unavailable-id') this.handlers.error('Esse código de sala já está em uso. Tenta novamente.');
        else this.handlers.error('Erro de rede: ' + (e.type || e.message));
      });
    },

    join(code) {
      if (!this.available()) return this.handlers.error('Não foi possível carregar o PeerJS (sem internet?).');
      this.close();
      this.role = 'guest';
      this.code = code.toUpperCase().trim();
      const peer = (this.peer = new root.Peer());
      this._peerCommon(peer);
      peer.on('open', () => this._wire(peer.connect(PREFIX + this.code, { reliable: true })));
      peer.on('error', (e) => {
        if (e.type === 'peer-unavailable') this.handlers.error('Sala ' + this.code + ' não encontrada. Confirma o código e se o anfitrião ainda está ligado.');
        else this.handlers.error('Erro de rede: ' + (e.type || e.message));
      });
    },

    rejoin() { if (this.role === 'guest' && this.code) this.join(this.code); },
  };

  root.Net = Net;
})(window);

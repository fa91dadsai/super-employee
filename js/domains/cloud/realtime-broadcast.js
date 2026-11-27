// foh-opening/js/domains/cloud/realtime-broadcast.js
// Supabase Realtime (Phoenix) client: post-login only, user-JWT authorized, tenant+branch topic, clean teardown.
(function (FOH) {
  'use strict';

  const WS_BASE = 'wss://jncnbwwhjmouxptqfjaz.supabase.co/realtime/v1/websocket';
  const ANON_KEY = 'sb_publishable_82pr7lscQZiCiyxUT_TTEA_J9IhKuz1';
  const HEARTBEAT_MS = 25000;
  const RECONNECT_MS = 5000;

  let ws = null;
  let wsConnected = false;
  let heartbeatInterval = 0;
  let reconnectTimeout = 0;
  let msgRef = 0;
  let joinedTopic = '';
  let stopped = true;

  const nextRef = () => String(++msgRef);

  function getSession() {
    return FOH.sessionAuth ? FOH.sessionAuth.getSession() : null;
  }

  // No global/unauthenticated fallback topic: without an actor there is no channel at all.
  function getRealtimeTopic(sess = getSession()) {
    if (!sess || !sess.accessToken || !sess.tenantId || !sess.branchId) return '';
    return 'realtime:foh-opening:' + sess.tenantId + ':' + sess.branchId;
  }

  function setIndicator(status) {
    const el = typeof document !== 'undefined' ? document.getElementById('cloudRealtimeIndicator') : null;
    if (!el) return;
    const ar = FOH.i18n ? FOH.i18n.lang === 'ar' : true;
    const labels = {
      online: [ar ? '⚡ متصل لحظياً' : '⚡ Live Cloud', ar ? 'متصل لحظياً بالسحابة' : 'Connected live to staff devices'],
      connecting: [ar ? '⏳ جاري الاتصال...' : '⏳ Connecting...', ar ? 'جاري الاتصال بالسحابة...' : 'Connecting to cloud...'],
      offline: [ar ? '📡 وضع أوفلاين' : '📡 Offline Mode', ar ? 'يعمل دون إنترنت وسيتم المزامنة تلقائياً' : 'Working offline; auto-reconnects'],
    };
    const [label, title] = labels[status] || labels.offline;
    el.className = 'realtime-status-pill ' + status;
    const dot = document.createElement('span');
    dot.className = 'realtime-dot';
    el.replaceChildren(dot, document.createTextNode(' ' + label));
    el.title = title;
  }

  function send(frame) {
    if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(frame));
  }

  function handleSocketOpen() {
    const sess = getSession();
    joinedTopic = getRealtimeTopic(sess);
    if (!joinedTopic) {
      disconnect();
      return;
    }
    wsConnected = true;
    setIndicator('online');
    send({
      topic: joinedTopic,
      event: 'phx_join',
      payload: { config: { broadcast: { self: false }, private: true }, access_token: sess.accessToken },
      ref: nextRef(),
    });
    if (FOH.cloudOutbox && typeof FOH.cloudOutbox.flush === 'function') FOH.cloudOutbox.flush();
    clearInterval(heartbeatInterval);
    heartbeatInterval = setInterval(() => send({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: nextRef() }), HEARTBEAT_MS);
  }

  function handleMessage(event) {
    let msg = null;
    try {
      msg = JSON.parse(event.data);
    } catch (err) {
      /* Malformed websocket frame: ignore */
      return;
    }
    if (!msg || msg.event !== 'broadcast' || !msg.payload || !msg.payload.payload) return;
    // Frames for any other topic (stale join after a branch switch, spoofed relay) are dropped.
    if (!joinedTopic || msg.topic !== joinedTopic || msg.topic !== getRealtimeTopic()) return;
    if (FOH.realtimeHandlers && typeof FOH.realtimeHandlers.handleIncomingBroadcast === 'function') {
      FOH.realtimeHandlers.handleIncomingBroadcast(msg.payload.payload, { topic: msg.topic, event: msg.payload.event });
    }
  }

  function setupWebSocketHandlers(socket) {
    socket.onopen = handleSocketOpen;
    socket.onmessage = handleMessage;
    socket.onerror = () => {
      wsConnected = false;
      setIndicator('offline');
    };
    socket.onclose = () => {
      wsConnected = false;
      joinedTopic = '';
      clearInterval(heartbeatInterval);
      setIndicator('offline');
      if (!stopped) scheduleReconnect();
    };
  }

  function connect() {
    if (!getRealtimeTopic() || typeof WebSocket === 'undefined') return;
    stopped = false;
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;
    setIndicator('connecting');
    try {
      ws = new WebSocket(WS_BASE + '?apikey=' + encodeURIComponent(ANON_KEY) + '&vsn=1.0.0');
    } catch (err) {
      /* Socket construction failed (offline / blocked): retry later */
      wsConnected = false;
      setIndicator('offline');
      scheduleReconnect();
      return;
    }
    setupWebSocketHandlers(ws);
  }

  function scheduleReconnect() {
    clearTimeout(reconnectTimeout);
    reconnectTimeout = setTimeout(() => {
      if (!wsConnected && !stopped) connect();
    }, RECONNECT_MS);
  }

  function disconnect() {
    stopped = true;
    clearTimeout(reconnectTimeout);
    clearInterval(heartbeatInterval);
    if (ws && joinedTopic) send({ topic: joinedTopic, event: 'phx_leave', payload: {}, ref: nextRef() });
    if (ws) {
      try {
        ws.close();
      } catch (err) {
        /* Socket already closed */
      }
    }
    ws = null;
    wsConnected = false;
    joinedTopic = '';
    setIndicator('offline');
  }

  function broadcast(eventType, payloadData) {
    const sess = getSession();
    const topic = getRealtimeTopic(sess);
    if (!topic) return;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      connect();
      return;
    }
    send({
      topic,
      event: 'broadcast',
      payload: {
        type: 'broadcast',
        event: eventType,
        payload: Object.assign({}, payloadData, {
          type: eventType,
          _tenantId: sess.tenantId,
          _branchId: sess.branchId,
          _senderUserId: sess.userId || null,
          _sentAt: Date.now(),
        }),
      },
      ref: nextRef(),
    });
  }

  FOH.realtime = FOH.cloudRealtime = {
    connect,
    disconnect,
    broadcast,
    getRealtimeTopic,
    isConnected: () => wsConnected,
    updateRealtimeIndicator: setIndicator,
  };

  if (typeof document !== 'undefined' && document.addEventListener) {
    document.addEventListener('DOMContentLoaded', connect);
  }
})(window.FOH = window.FOH || {});

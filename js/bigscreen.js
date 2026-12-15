/**
 * ScoreBoard AI — Big Screen LED / Projector Scoreboard + Live Audio Commentary
 * Syncs across:
 *   1. Same-Wi-Fi devices via Server-Sent Events (/api/stream/<matchId>) + /api/matches/<matchId>
 *   2. Same-browser tabs via BroadcastChannel + localStorage storage events
 */
(function () {
  'use strict';

  var remoteMatch = null;
  var remoteState = null;
  var sseConnected = false;

  // Audio Commentary State (persisted preferences)
  var PREF_KEY = 'scoreboard_ai_bigscreen_audio';
  var audioUnlocked = false;
  var lastAnnouncedSeq = null; // Initialized on first seen state so refresh never replays old balls
  var lastAnimatedSeq = null;
  var availableVoices = [];

  var audioPrefs = (function loadPrefs() {
    var defaults = {
      enabled: true,
      muted: false,
      volume: 1.0,
      rate: 1.05,
      lang: 'en', // 'en' | 'ur'
      voiceURI: '',
    };
    try {
      var raw = localStorage.getItem(PREF_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        return Object.assign({}, defaults, parsed);
      }
    } catch (e) {}
    return defaults;
  })();

  function saveAudioPrefs() {
    try {
      localStorage.setItem(PREF_KEY, JSON.stringify(audioPrefs));
    } catch (e) {}
  }

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function getTargetMatchId() {
    var path = window.location.pathname || '';
    if (path.indexOf('/screen/') === 0) {
      var fromPath = decodeURIComponent(path.slice('/screen/'.length)).replace(/\/+$/, '').trim();
      if (fromPath) return fromPath;
    }
    var params = new URLSearchParams(window.location.search);
    return params.get('matchId') || '';
  }

  function isHttpOrigin() {
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function refreshVoices() {
    if (typeof window.speechSynthesis === 'undefined') {
      availableVoices = [];
      return;
    }
    availableVoices = window.speechSynthesis.getVoices() || [];
  }

  function hasUrduVoice() {
    return availableVoices.some(function (v) {
      return v.lang && v.lang.toLowerCase().indexOf('ur') === 0;
    });
  }

  function pickVoice() {
    if (availableVoices.length === 0) return null;
    if (audioPrefs.voiceURI) {
      var exact = availableVoices.filter(function (v) { return v.voiceURI === audioPrefs.voiceURI; })[0];
      if (exact) return exact;
    }
    if (audioPrefs.lang === 'ur') {
      var ur = availableVoices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf('ur') === 0; })[0];
      if (ur) return ur;
    }
    var en = availableVoices.filter(function (v) { return v.lang && v.lang.toLowerCase().indexOf('en') === 0; })[0];
    return en || availableVoices[0];
  }

  function getBallDisplayCallout(ev) {
    if (!ev) return { badge: 'READY', cssClass: '', text: 'Waiting for delivery...' };
    if (ev.isHatTrick) return { badge: 'HAT-TRICK!', cssClass: 'wicket', text: 'Hat-trick! Three wickets in three balls!' };
    if (ev.isWicket) return { badge: 'WICKET!', cssClass: 'wicket', text: 'OUT! What a breakthrough! Wicket!' };
    if (ev.isSix || (ev.type === 'runs' && ev.runs === 6)) return { badge: 'SIX!', cssClass: 'boundary', text: 'SIX! Massive hit!' };
    if (ev.isFour || (ev.type === 'runs' && ev.runs === 4)) return { badge: 'FOUR!', cssClass: 'boundary', text: 'FOUR! Beautiful shot!' };
    if (ev.type === 'wide') return { badge: 'WIDE!', cssClass: '', text: 'Wide ball!' };
    if (ev.type === 'noBall') return { badge: 'NO BALL!', cssClass: '', text: 'No ball!' };
    if (ev.type === 'bye') return { badge: 'BYE!', cssClass: '', text: 'Bye runs!' };
    if (ev.type === 'legBye') return { badge: 'LEG BYE!', cssClass: '', text: 'Leg bye!' };
    if (ev.type === 'runs') {
      if (ev.runs === 0) return { badge: 'DOT BALL', cssClass: '', text: 'Dot ball!' };
      if (ev.runs === 1) return { badge: 'SINGLE!', cssClass: '', text: 'Single! One run.' };
      if (ev.runs === 2) return { badge: 'TWO RUNS!', cssClass: '', text: 'Two runs!' };
      if (ev.runs === 3) return { badge: 'THREE RUNS!', cssClass: '', text: 'Three runs!' };
      if (ev.runs === 5) return { badge: 'FIVE RUNS!', cssClass: '', text: 'Five runs!' };
      return { badge: ev.runs + ' RUNS!', cssClass: '', text: ev.runs + ' runs!' };
    }
    return { badge: ev.ballLabel || 'BALL', cssClass: '', text: ev.ballLabel || 'Delivery recorded.' };
  }

  function buildSpeechScript(ev) {
    if (!ev) return '';
    var useUrdu = audioPrefs.lang === 'ur' && hasUrduVoice();
    var parts = [];

    if (useUrdu) {
      if (ev.isHatTrick) parts.push('Hat-trick! Teen balls par teen wickets!');
      else if (ev.isWicket) parts.push('Out! Zabardast wicket!');
      else if (ev.isSix || (ev.type === 'runs' && ev.runs === 6)) parts.push('Chakka! Shandaar hit!');
      else if (ev.isFour || (ev.type === 'runs' && ev.runs === 4)) parts.push('Chauka! Khubsurat shot!');
      else if (ev.type === 'wide') parts.push('Wide ball!');
      else if (ev.type === 'noBall') parts.push('No ball!');
      else if (ev.type === 'bye') parts.push('Bye runs!');
      else if (ev.type === 'legBye') parts.push('Leg bye!');
      else if (ev.type === 'runs') {
        if (ev.runs === 0) parts.push('Dot ball!');
        else if (ev.runs === 1) parts.push('Ek run!');
        else if (ev.runs === 2) parts.push('Do runs!');
        else if (ev.runs === 3) parts.push('Teen runs!');
        else parts.push(ev.runs + ' runs!');
      }
      if (ev.isMaiden) parts.push('Maiden over!');
      if (ev.inningsCompleted) parts.push('Innings mukammal!');
      if (ev.matchCompleted) parts.push('Match jeet liya! ' + (ev.winnerTeam || ''));
    } else {
      if (ev.isHatTrick) parts.push('Hat-trick!');
      else if (ev.isWicket) parts.push('OUT! What a breakthrough! Wicket!');
      else if (ev.isSix || (ev.type === 'runs' && ev.runs === 6)) parts.push('SIX! Massive hit!');
      else if (ev.isFour || (ev.type === 'runs' && ev.runs === 4)) parts.push('FOUR! Beautiful shot!');
      else if (ev.type === 'wide') parts.push('Wide ball!');
      else if (ev.type === 'noBall') parts.push('No ball!');
      else if (ev.type === 'bye') parts.push('Bye runs!');
      else if (ev.type === 'legBye') parts.push('Leg bye!');
      else if (ev.type === 'runs') {
        if (ev.runs === 0) parts.push('Dot ball!');
        else if (ev.runs === 1) parts.push('Single! Single!');
        else if (ev.runs === 2) parts.push('Two runs!');
        else if (ev.runs === 3) parts.push('Three runs!');
        else if (ev.runs === 5) parts.push('Five runs!');
        else parts.push(ev.runs + ' runs!');
      }
      if (ev.isMaiden) parts.push('Maiden over!');
      if (ev.inningsCompleted) parts.push('Innings completed!');
      if (ev.matchCompleted) parts.push('Match won! ' + (ev.resultText || ''));
    }

    return parts.join(' ');
  }

  function speakCommentary(ev) {
    if (!audioUnlocked || !audioPrefs.enabled || audioPrefs.muted) return;
    if (typeof window.speechSynthesis === 'undefined' || typeof SpeechSynthesisUtterance === 'undefined') return;
    var text = buildSpeechScript(ev);
    if (!text) return;

    try {
      window.speechSynthesis.cancel();
      var utter = new SpeechSynthesisUtterance(text);
      var voice = pickVoice();
      if (voice) utter.voice = voice;
      utter.lang = (audioPrefs.lang === 'ur' && hasUrduVoice()) ? 'ur-PK' : 'en-US';
      utter.volume = Math.max(0, Math.min(1, Number(audioPrefs.volume) || 1));
      utter.rate = Math.max(0.6, Math.min(1.6, Number(audioPrefs.rate) || 1));
      window.speechSynthesis.speak(utter);
    } catch (e) {}
  }

  function maybeAnnounceNewEvent(state) {
    if (!state) return;
    var seq = Number(state.deliverySeq || 0);

    // First time seeing state: record baseline so refresh/open never replays old balls
    if (lastAnnouncedSeq === null) {
      lastAnnouncedSeq = seq;
      lastAnimatedSeq = seq;
      return;
    }

    // Undo or identical state: never announce
    if (seq <= lastAnnouncedSeq) {
      lastAnnouncedSeq = seq;
      return;
    }

    lastAnnouncedSeq = seq;
    if (state.lastEvent) {
      speakCommentary(state.lastEvent);
    }
  }

  function renderBigScreen() {
    var root = document.getElementById('bigscreen-root');
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!root || !Storage || !Engine) return;

    refreshVoices();

    var matchId = getTargetMatchId() || Storage.getActiveMatchId();
    var match = (matchId ? Storage.getMatchById(matchId) : null) || remoteMatch;
    var state = (matchId ? Storage.getScoringState(matchId) : null) || remoteState;

    if (remoteMatch && remoteState) {
      if (!state || Number(remoteState.deliverySeq || 0) >= Number(state.deliverySeq || 0)) {
        match = remoteMatch;
        state = remoteState;
      }
    }

    var homeHref = window.location.pathname.indexOf('/screen/') === 0 ? '/' : 'index.html';

    if (!match || !state) {
      root.innerHTML =
        '<div class="bs-empty">' +
        '  <div class="app-logo" style="justify-content:center; margin-bottom:18px;">ScoreBoard AI</div>' +
        '  <h1>Waiting for Live Match Data</h1>' +
        '  <p class="section-description" style="margin:10px auto 20px;">Start scoring a match in ScoreBoard AI to display the live ground scoreboard and commentary here.</p>' +
        '  <div style="display:flex; gap:12px; justify-content:center; flex-wrap:wrap;">' +
        '    <button type="button" id="bs-refresh" class="btn btn-secondary">Refresh Display</button>' +
        '    <a href="' + homeHref + '" class="btn btn-primary">Return to Application</a>' +
        '  </div>' +
        '</div>';

      var refBtn = document.getElementById('bs-refresh');
      if (refBtn) refBtn.addEventListener('click', function () {
        fetchRemoteSnapshot(matchId);
        renderBigScreen();
      });
      return;
    }

    maybeAnnounceNewEvent(state);

    var bpo = Engine.getBallsPerOver(state);
    var summary = Engine.getLiveSummary(state);
    var inn = state.innings[state.currentInningsIndex];
    var strikerObj = summary.striker || { name: inn.striker || '-', runs: 0, balls: 0 };
    var nonStrikerObj = summary.nonStriker || { name: inn.nonStriker || '-', runs: 0, balls: 0 };
    var bowlerObj = summary.bowler || { name: inn.currentBowler || '-', balls: 0, runs: 0, wickets: 0 };

    var recentHtml = summary.recentBalls.length > 0
      ? summary.recentBalls.map(function (b) {
          var cls = b.indexOf('W') === 0 && b !== 'WD' ? 'sc-ball-chip wicket big' : (b === '4' || b === '6') ? 'sc-ball-chip boundary big' : 'sc-ball-chip big';
          return '<span class="' + cls + '">' + escapeHtml(b) + '</span>';
        }).join('')
      : '<span style="color:var(--text-muted);">Waiting for first delivery...</span>';

    var statusClass = state.status === 'COMPLETED' ? 'bs-status completed' : state.status === 'INNINGS BREAK' ? 'bs-status break' : 'bs-status live';

    var targetBlock = '';
    if (state.status === 'COMPLETED') {
      targetBlock = '<div class="bs-result-banner">' + escapeHtml(state.resultText) + '</div>';
    } else if (state.status === 'INNINGS BREAK') {
      targetBlock = '<div class="bs-result-banner">INNINGS BREAK · TARGET: ' + state.target + ' RUNS</div>';
    } else if (state.currentInningsIndex === 1 && summary.runsRequired != null) {
      targetBlock =
        '<div class="bs-chase-grid">' +
        '  <div class="bs-metric"><span>TARGET</span><strong>' + summary.target + '</strong></div>' +
        '  <div class="bs-metric"><span>RUNS REQ</span><strong>' + summary.runsRequired + '</strong></div>' +
        '  <div class="bs-metric"><span>BALLS LEFT</span><strong>' + summary.ballsRemaining + '</strong></div>' +
        '  <div class="bs-metric"><span>RRR</span><strong>' + summary.rrr + '</strong></div>' +
        '  <div class="bs-metric"><span>WKTS LEFT</span><strong>' + summary.wicketsRemaining + '</strong></div>' +
        '</div>';
    } else {
      targetBlock =
        '<div class="bs-chase-grid">' +
        '  <div class="bs-metric"><span>CRR</span><strong>' + summary.crr + '</strong></div>' +
        '  <div class="bs-metric"><span>PROJECTED</span><strong>' + summary.projectedScore + '</strong></div>' +
        '  <div class="bs-metric"><span>BALLS LEFT</span><strong>' + summary.ballsRemaining + '</strong></div>' +
        '  <div class="bs-metric"><span>WKTS LEFT</span><strong>' + summary.wicketsRemaining + '</strong></div>' +
        '  <div class="bs-metric"><span>EXTRAS</span><strong>' + summary.totalExtras + '</strong></div>' +
        '</div>';
    }

    // Commentary Callout & Feed
    var latestComm = inn.commentary && inn.commentary[0] ? inn.commentary[0] : null;
    var prevComm = inn.commentary && inn.commentary[1] ? inn.commentary[1] : null;
    var callout = getBallDisplayCallout(state.lastEvent);
    var shouldPop = Boolean(state.lastEvent && state.deliverySeq !== lastAnimatedSeq);
    if (shouldPop) lastAnimatedSeq = state.deliverySeq;

    var currentOverFeed = (inn.currentOverDeliveries || []).slice().reverse().map(function (d) {
      return '<div class="bs-comm-item"><strong>' + escapeHtml(d.overBall) + '</strong> <span class="sc-ball-chip">' + escapeHtml(d.label) + '</span> <span>' + escapeHtml(d.text) + '</span></div>';
    }).join('');

    var ttsSupported = typeof window.speechSynthesis !== 'undefined';
    var urduAvailable = hasUrduVoice();
    var voiceOpts = availableVoices.length > 0
      ? '<option value="">Auto (' + (audioPrefs.lang === 'ur' && urduAvailable ? 'Urdu' : 'English') + ')</option>' +
        availableVoices.map(function (v) {
          var sel = audioPrefs.voiceURI === v.voiceURI ? ' selected' : '';
          return '<option value="' + escapeHtml(v.voiceURI) + '"' + sel + '>' + escapeHtml(v.name + ' (' + v.lang + ')') + '</option>';
        }).join('')
      : '<option value="">Default System Voice</option>';

    var isFullscreen = Boolean(document.fullscreenElement);

    root.innerHTML =
      '<header class="bs-topbar">' +
      '  <div style="display:flex; align-items:center; gap:14px; flex-wrap:wrap;">' +
      '    <span class="app-logo">ScoreBoard AI</span>' +
      '    <span class="' + statusClass + '">' + escapeHtml(state.status) + '</span>' +
      (sseConnected ? '<span class="demo-badge">WI-FI LIVE</span>' : '') +
      (audioPrefs.muted || !audioPrefs.enabled
        ? '<span class="demo-badge" style="background:rgba(239,68,68,0.14); border-color:rgba(239,68,68,0.4); color:#fca5a5;">AUDIO MUTED</span>'
        : audioUnlocked
        ? '<span class="demo-badge">COMMENTARY LIVE</span>'
        : '') +
      '  </div>' +
      '  <div class="bs-controls">' +
      (!audioUnlocked && ttsSupported
        ? '<button type="button" id="bs-enable-audio" class="btn btn-primary">Enable Live Commentary</button>'
        : '') +
      '    <button type="button" id="bs-mute-toggle" class="btn btn-secondary">' + (audioPrefs.muted ? 'Unmute Audio' : 'Mute Audio') + '</button>' +
      '    <button type="button" id="bs-fullscreen" class="btn btn-secondary">' + (isFullscreen ? 'Exit Fullscreen' : 'Fullscreen') + '</button>' +
      '    <button type="button" id="bs-refresh" class="btn btn-secondary">Refresh</button>' +
      '    <a href="' + homeHref + '" class="btn btn-secondary">Return to App</a>' +
      '  </div>' +
      '</header>' +

      '<main class="bs-main">' +
      '  <div class="bs-match-title">' + escapeHtml(match.teamA.name) + ' <span style="color:var(--text-muted);">VS</span> ' + escapeHtml(match.teamB.name) + ' · <span style="color:var(--text-secondary);">' + escapeHtml(match.title) + '</span></div>' +

      '  <div class="bs-hero-score">' +
      '    <div class="bs-batting-team">' + escapeHtml(summary.battingTeam) + '</div>' +
      '    <div class="bs-digits">' + summary.runs + '<span class="bs-slash">/</span>' + summary.wickets + '</div>' +
      '    <div class="bs-overs-big">OVERS ' + summary.oversText + ' <span style="color:var(--text-muted);">/ ' + summary.oversLimit + '</span> &nbsp;·&nbsp; CRR <span style="color:var(--accent-emerald);">' + summary.crr + '</span></div>' +
      '  </div>' +

      targetBlock +

      // Live Ball-by-Ball Commentary Callout Panel
      '  <section class="bs-commentary-panel" aria-label="Live Commentary">' +
      '    <div class="bs-callout-box ' + callout.cssClass + (shouldPop ? ' bs-pop' : '') + '">' +
      '      <span class="bs-callout-label">LATEST BALL</span>' +
      '      <strong class="bs-callout-title">' + escapeHtml(callout.badge) + '</strong>' +
      '      <span class="bs-callout-sub">' + escapeHtml(latestComm ? latestComm.text : callout.text) + '</span>' +
      (prevComm ? '<div class="bs-prev-ball">Previous Ball (' + escapeHtml(prevComm.over) + '): <strong>' + escapeHtml(prevComm.ballLabel) + '</strong> — ' + escapeHtml(prevComm.text) + '</div>' : '') +
      '    </div>' +
      '    <div class="bs-over-comm-box">' +
      '      <div style="font-size:12px; font-weight:700; color:var(--accent-emerald); margin-bottom:8px;">CURRENT OVER COMMENTARY (OVER ' + (Math.floor(inn.legalBalls / bpo) + 1) + ')</div>' +
      '      <div class="bs-comm-feed">' + (currentOverFeed || '<span style="color:var(--text-muted); font-size:13px;">Waiting for deliveries in this over...</span>') + '</div>' +
      '    </div>' +
      '  </section>' +

      '  <div class="bs-players-row">' +
      '    <div class="bs-player-card"><span>STRIKER *</span><strong>' + escapeHtml(strikerObj.name) + '</strong><small>' + strikerObj.runs + ' (' + strikerObj.balls + ')</small></div>' +
      '    <div class="bs-player-card"><span>NON-STRIKER</span><strong>' + escapeHtml(nonStrikerObj.name) + '</strong><small>' + nonStrikerObj.runs + ' (' + nonStrikerObj.balls + ')</small></div>' +
      '    <div class="bs-player-card"><span>BOWLER</span><strong>' + escapeHtml(bowlerObj.name) + '</strong><small>' + Engine.formatOvers(bowlerObj.balls, bpo) + ' - ' + bowlerObj.runs + ' - ' + bowlerObj.wickets + '</small></div>' +
      '  </div>' +

      '  <div class="bs-recent-bar"><span style="font-weight:700; color:var(--text-secondary); letter-spacing:0.06em;">LAST 6 BALLS</span> ' + recentHtml + '</div>' +

      // Audio Commentary Controls Panel
      '  <section class="bs-audio-panel" aria-label="Commentary Audio Controls">' +
      '    <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:12px;">' +
      '      <strong style="font-size:14px;">Live Audio Commentary Controls</strong>' +
      (!ttsSupported
        ? '<span style="font-size:12px; color:#fca5a5;">Browser Text-to-Speech is not supported on this device. Visual commentary remains active.</span>'
        : audioPrefs.lang === 'ur' && !urduAvailable
        ? '<span style="font-size:12px; color:#fde68a;">Urdu voice is unavailable on this device/browser — using English voice automatically.</span>'
        : '<span style="font-size:12px; color:var(--text-secondary);">' + (audioUnlocked ? 'Audio commentary active' : 'Click "Enable Live Commentary" above to start voice announcements') + '</span>') +
      '    </div>' +
      '    <div class="bs-audio-grid">' +
      '      <label class="bs-audio-ctrl"><span>Commentary</span><select id="bs-audio-onoff" class="cm-select"><option value="on"' + (audioPrefs.enabled ? ' selected' : '') + '>ON</option><option value="off"' + (!audioPrefs.enabled ? ' selected' : '') + '>OFF</option></select></label>' +
      '      <label class="bs-audio-ctrl"><span>Language</span><select id="bs-audio-lang" class="cm-select"><option value="en"' + (audioPrefs.lang === 'en' ? ' selected' : '') + '>English</option><option value="ur"' + (audioPrefs.lang === 'ur' ? ' selected' : '') + '>Urdu (اردو)</option></select></label>' +
      '      <label class="bs-audio-ctrl"><span>Voice</span><select id="bs-audio-voice" class="cm-select">' + voiceOpts + '</select></label>' +
      '      <label class="bs-audio-ctrl"><span>Volume (' + Math.round(audioPrefs.volume * 100) + '%)</span><input type="range" id="bs-audio-vol" min="0" max="1" step="0.1" value="' + audioPrefs.volume + '" /></label>' +
      '      <label class="bs-audio-ctrl"><span>Speed (' + Number(audioPrefs.rate).toFixed(2) + 'x)</span><input type="range" id="bs-audio-rate" min="0.7" max="1.5" step="0.05" value="' + audioPrefs.rate + '" /></label>' +
      '    </div>' +
      '  </section>' +
      '</main>';

    var unlockBtn = document.getElementById('bs-enable-audio');
    if (unlockBtn) {
      unlockBtn.addEventListener('click', function () {
        audioUnlocked = true;
        audioPrefs.enabled = true;
        audioPrefs.muted = false;
        saveAudioPrefs();
        if (typeof window.speechSynthesis !== 'undefined' && typeof SpeechSynthesisUtterance !== 'undefined') {
          try {
            var u = new SpeechSynthesisUtterance('Live commentary enabled.');
            u.volume = audioPrefs.volume;
            window.speechSynthesis.speak(u);
          } catch (e) {}
        }
        renderBigScreen();
      });
    }

    document.getElementById('bs-mute-toggle').addEventListener('click', function () {
      audioPrefs.muted = !audioPrefs.muted;
      if (audioPrefs.muted && typeof window.speechSynthesis !== 'undefined') {
        window.speechSynthesis.cancel();
      } else {
        audioUnlocked = true;
      }
      saveAudioPrefs();
      renderBigScreen();
    });

    document.getElementById('bs-audio-onoff').addEventListener('change', function (e) {
      audioPrefs.enabled = e.target.value === 'on';
      if (!audioPrefs.enabled && typeof window.speechSynthesis !== 'undefined') {
        window.speechSynthesis.cancel();
      }
      saveAudioPrefs();
      renderBigScreen();
    });

    document.getElementById('bs-audio-lang').addEventListener('change', function (e) {
      audioPrefs.lang = e.target.value;
      audioPrefs.voiceURI = '';
      saveAudioPrefs();
      renderBigScreen();
    });

    document.getElementById('bs-audio-voice').addEventListener('change', function (e) {
      audioPrefs.voiceURI = e.target.value;
      saveAudioPrefs();
    });

    document.getElementById('bs-audio-vol').addEventListener('input', function (e) {
      audioPrefs.volume = parseFloat(e.target.value);
      saveAudioPrefs();
    });

    document.getElementById('bs-audio-rate').addEventListener('input', function (e) {
      audioPrefs.rate = parseFloat(e.target.value);
      saveAudioPrefs();
    });

    document.getElementById('bs-refresh').addEventListener('click', function () {
      fetchRemoteSnapshot(matchId);
      renderBigScreen();
    });

    document.getElementById('bs-fullscreen').addEventListener('click', function () {
      if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen().catch(function () {});
      } else {
        document.exitFullscreen().catch(function () {});
      }
    });
  }

  function fetchRemoteSnapshot(matchId) {
    if (!matchId || !isHttpOrigin() || typeof fetch === 'undefined') return;
    fetch('/api/matches/' + encodeURIComponent(matchId))
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (data) {
        if (data && data.match && data.scoring) {
          remoteMatch = data.match;
          remoteState = data.scoring;
          renderBigScreen();
        }
      })
      .catch(function () {});
  }

  function connectLiveStream(matchId) {
    if (!matchId || !isHttpOrigin() || typeof EventSource === 'undefined') return;
    try {
      var es = new EventSource('/api/stream/' + encodeURIComponent(matchId));
      es.addEventListener('open', function () {
        sseConnected = true;
      });
      es.addEventListener('score', function (ev) {
        try {
          var payload = JSON.parse(ev.data);
          if (payload && payload.match && payload.scoring) {
            remoteMatch = payload.match;
            remoteState = payload.scoring;
            sseConnected = true;
            renderBigScreen();
          }
        } catch (e) {}
      });
      es.addEventListener('error', function () {
        sseConnected = false;
      });
    } catch (e) {}
  }

  function init() {
    var Storage = window.ScoreBoardStorage;
    var matchId = getTargetMatchId() || (Storage ? Storage.getActiveMatchId() : '');

    if (typeof window.speechSynthesis !== 'undefined' && window.speechSynthesis.onvoiceschanged !== undefined) {
      window.speechSynthesis.onvoiceschanged = function () {
        refreshVoices();
      };
    }

    renderBigScreen();
    if (matchId) {
      fetchRemoteSnapshot(matchId);
      connectLiveStream(matchId);
    }

    window.addEventListener('storage', function () {
      renderBigScreen();
    });

    if (typeof BroadcastChannel !== 'undefined') {
      try {
        var ch = new BroadcastChannel('scoreboard_ai_live');
        ch.addEventListener('message', function () {
          renderBigScreen();
        });
      } catch (e) {}
    }

    document.addEventListener('fullscreenchange', renderBigScreen);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/**
 * ScoreBoard AI — Main Application Controller (Local Tape Ball Cricket)
 */
(function () {
  'use strict';

  var SCORER_NAME_KEY = 'scoreboard_ai_scorer_name';
  var deferredInstallPrompt = null;

  var SECTION_CONTENT = {
    dashboard: {
      heading: 'Welcome to ScoreBoard AI',
      subtitle: 'Local Pakistani Tape Ball Cricket scoring, teams, and tournament management.',
    },
    'live-matches': {
      heading: 'Live & Saved Matches',
      subtitle: 'Resume unfinished Tape Ball matches, start scoring, or open the Big Screen display.',
    },
    'create-match': {
      heading: 'Create New Match',
      subtitle: 'Configure local Tape Ball format, overs, teams, ground rules, and toss.',
    },
    'match-ready': {
      heading: 'Match Ready',
      subtitle: 'Match details saved locally. Review squads and launch live scoring.',
    },
    'live-scoring': {
      heading: 'Live Ground Scoreboard',
      subtitle: 'Record deliveries ball by ball with automatic CRR, RRR, and scorecard updates.',
    },
    tournaments: {
      heading: 'Local Tournaments',
      subtitle: 'Organize local Tape Ball leagues, knockout cups, fixtures, and NRR standings.',
    },
    teams: {
      heading: 'Local Teams',
      subtitle: 'Create and manage your local Tape Ball cricket teams and squads.',
    },
    players: {
      heading: 'Players Directory',
      subtitle: 'Manage local players, roles, and match-derived career statistics.',
    },
    statistics: {
      heading: 'Statistics & Leaderboards',
      subtitle: 'Match-derived top run scorers, wicket takers, and team standings across local Tape Ball games.',
    },
    settings: {
      heading: 'Settings & Data Backup',
      subtitle: 'Customize scorer profile, export/restore backups, and install ScoreBoard AI on mobile.',
    },
  };

  var SAMPLE_NOTIFICATIONS = [
    { id: 'n1', title: 'Local Tape Ball Mode', detail: 'Configured for Pakistani Tape Ball & ground cricket.' },
    { id: 'n2', title: 'Big Screen Ready', detail: 'Open Big Screen Scoreboard from any live match or share via Wi-Fi.' },
  ];

  var state = {
    activeSection: 'dashboard',
    searchQuery: '',
    activeMatch: null,
  };

  function byId(id) {
    return document.getElementById(id);
  }

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function getScorerName() {
    try {
      return localStorage.getItem(SCORER_NAME_KEY) || 'Guest Scorer';
    } catch (e) {
      return 'Guest Scorer';
    }
  }

  function setScorerName(name) {
    var clean = String(name || '').trim() || 'Guest Scorer';
    try {
      localStorage.setItem(SCORER_NAME_KEY, clean);
    } catch (e) {}
    var btn = byId('btn-profile-menu');
    if (btn) btn.textContent = clean;
  }

  function showToast(message) {
    var existing = byId('app-toast');
    if (existing) existing.remove();
    var toast = document.createElement('div');
    toast.id = 'app-toast';
    toast.className = 'toast-notice';
    toast.setAttribute('role', 'status');
    toast.textContent = message;
    document.body.appendChild(toast);
    window.setTimeout(function () {
      if (toast.parentNode) toast.remove();
    }, 3200);
  }

  function isHttpOrigin() {
    return window.location.protocol === 'http:' || window.location.protocol === 'https:';
  }

  function openBigScreenForMatch(matchId) {
    var url = isHttpOrigin()
      ? '/screen/' + encodeURIComponent(matchId)
      : 'bigscreen.html?matchId=' + encodeURIComponent(matchId);
    window.open(url, '_blank');
  }

  function renderStats() {
    var Storage = window.ScoreBoardStorage;
    if (!Storage) return;

    var matches = Storage.getMatches();
    var liveCount = matches.filter(function (m) {
      var sc = Storage.getScoringState(m.id);
      return !sc || sc.status !== 'COMPLETED';
    }).length;
    var tournamentsCount = Storage.getTournaments().length;
    var teamsCount = Storage.getTeams().length;

    var setVal = function (id, val) {
      var el = byId(id);
      if (el) el.textContent = String(val);
    };
    setVal('value-total-matches', matches.length);
    setVal('value-live-matches', liveCount);
    setVal('value-total-tournaments', tournamentsCount);
    setVal('value-registered-teams', teamsCount);
  }

  function renderMatchCardsInto(containerId, matches, emptyText) {
    var container = byId(containerId);
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !Storage || !Engine) return;

    var q = state.searchQuery.trim().toLowerCase();
    var filtered = !q
      ? matches
      : matches.filter(function (m) {
          return (
            m.title.toLowerCase().indexOf(q) !== -1 ||
            m.venue.toLowerCase().indexOf(q) !== -1 ||
            m.teamA.name.toLowerCase().indexOf(q) !== -1 ||
            m.teamB.name.toLowerCase().indexOf(q) !== -1
          );
        });

    if (filtered.length === 0) {
      container.innerHTML =
        '<div style="text-align:center;">' +
        '<p class="placeholder-text">' +
        (q ? 'No matches found for "' + escapeHtml(state.searchQuery) + '".' : escapeHtml(emptyText)) +
        '</p>' +
        (q
          ? '<button type="button" class="btn btn-secondary js-clear-search" style="margin-top:12px;">Clear Search</button>'
          : '<button type="button" class="btn btn-primary js-empty-create" style="margin-top:12px;">Create New Match</button>') +
        '</div>';

      var clearBtn = container.querySelector('.js-clear-search');
      if (clearBtn) {
        clearBtn.addEventListener('click', function () {
          state.searchQuery = '';
          var si = byId('search-input');
          if (si) si.value = '';
          renderDashboardMatches();
        });
      }
      var createBtn = container.querySelector('.js-empty-create');
      if (createBtn) {
        createBtn.addEventListener('click', function () {
          setActiveSection('create-match');
        });
      }
      return;
    }

    var html = filtered.map(function (m) {
      var sc = Storage.getScoringState(m.id);
      var summary = sc ? Engine.getLiveSummary(sc) : null;
      var statusText = sc ? sc.status : 'READY';
      var isDone = statusText === 'COMPLETED';
      var scoreLine = summary
        ? summary.battingTeam + ': ' + summary.runs + '/' + summary.wickets + ' (' + summary.oversText + ' ov)'
        : m.tossResult;

      return (
        '<article class="demo-match-card">' +
        '  <div class="demo-match-top">' +
        '    <span>' + escapeHtml(m.title) + ' · ' + escapeHtml(m.venue) + '</span>' +
        '    <span class="demo-badge ' + (isDone ? 'completed' : '') + '">' + escapeHtml(statusText) + ' · ' + escapeHtml(m.format) + '</span>' +
        '  </div>' +
        '  <div class="demo-team-row"><span>' + escapeHtml(m.teamA.name) + ' vs ' + escapeHtml(m.teamB.name) + '</span></div>' +
        '  <div class="demo-match-note">' + escapeHtml(isDone && sc.resultText ? sc.resultText : scoreLine) + '</div>' +
        '  <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:4px;">' +
        (isDone
          ? '    <button type="button" class="btn btn-primary js-full-scorecard" data-mid="' + escapeHtml(m.id) + '" style="padding:7px 12px; font-size:12.5px;">View Scorecard</button>'
          : '    <button type="button" class="btn btn-primary js-score-match" data-mid="' + escapeHtml(m.id) + '" style="padding:7px 12px; font-size:12.5px;">' + (sc ? 'Resume Scoring' : 'Start Scoring') + '</button>') +
        '    <button type="button" class="btn btn-secondary js-bigscreen-match" data-mid="' + escapeHtml(m.id) + '" style="padding:7px 12px; font-size:12.5px;">Big Screen</button>' +
        '  </div>' +
        '</article>'
      );
    }).join('');

    container.innerHTML = '<div class="demo-matches-grid">' + html + '</div>';

    container.querySelectorAll('.js-score-match').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mid = btn.getAttribute('data-mid');
        var found = Storage.getMatchById(mid);
        if (found) setActiveSection('live-scoring', found);
      });
    });

    container.querySelectorAll('.js-full-scorecard').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var mid = btn.getAttribute('data-mid');
        var found = Storage.getMatchById(mid);
        var dyn = ensureDynamicSectionContainer();
        if (found && dyn && window.ScoreBoardMatchHistory) {
          setActiveSection('live-matches');
          window.ScoreBoardMatchHistory.renderFullScorecard(dyn, found, {
            onBack: function () { setActiveSection('live-matches'); },
            onContinueScoring: function (m) { setActiveSection('live-scoring', m); },
          });
        }
      });
    });

    container.querySelectorAll('.js-bigscreen-match').forEach(function (btn) {
      btn.addEventListener('click', function () {
        openBigScreenForMatch(btn.getAttribute('data-mid'));
      });
    });
  }

  function renderDashboardMatches() {
    var Storage = window.ScoreBoardStorage;
    if (!Storage) return;

    var allMatches = Storage.getMatches();
    var liveOrReady = allMatches.filter(function (m) {
      var sc = Storage.getScoringState(m.id);
      return !sc || sc.status !== 'COMPLETED';
    });
    var completed = allMatches.filter(function (m) {
      var sc = Storage.getScoringState(m.id);
      return sc && sc.status === 'COMPLETED';
    });

    renderMatchCardsInto(
      'live-matches-container',
      liveOrReady,
      'No active Tape Ball matches yet. Click "Create New Match" to start.'
    );
    renderMatchCardsInto(
      'recent-matches-container',
      completed,
      'No completed matches recorded yet.'
    );
  }

  function renderSettingsPage(container) {
    var Storage = window.ScoreBoardStorage;
    if (!container || !Storage) return;

    var currentScorer = getScorerName();
    var matches = Storage.getMatches();
    var teams = Storage.getTeams();
    var players = Storage.getPlayers();
    var tournaments = Storage.getTournaments();

    container.innerHTML =
      '<div class="cm-stack section-fade-in" style="max-width:860px;">' +
      '  <div class="cm-card">' +
      '    <div class="cm-card-header"><h2 class="cm-card-title">Scorer Profile</h2></div>' +
      '    <div style="display:flex; gap:12px; flex-wrap:wrap; align-items:flex-end;">' +
      '      <div class="cm-field" style="flex:1; min-width:220px;">' +
      '        <label class="cm-label" for="set-scorer-name">Scorer Display Name</label>' +
      '        <input type="text" id="set-scorer-name" class="cm-input" value="' + escapeHtml(currentScorer) + '" placeholder="e.g. Bilal Scorer" />' +
      '      </div>' +
      '      <button type="button" id="set-save-name" class="btn btn-primary">Save Name</button>' +
      '    </div>' +
      '  </div>' +

      '  <div class="cm-card">' +
      '    <div class="cm-card-header"><h2 class="cm-card-title">Mobile App (PWA) &amp; Wi-Fi Live Sync</h2></div>' +
      '    <p class="section-description" style="margin-bottom:14px;">Install ScoreBoard AI on your Android phone for full-screen offline scoring, or run <code>node server.js</code> to share Big Screen links over local Wi-Fi.</p>' +
      '    <div style="display:flex; gap:10px; flex-wrap:wrap;">' +
      (deferredInstallPrompt
        ? '<button type="button" id="set-install-pwa" class="btn btn-primary">Install Mobile App</button>'
        : '<span class="demo-badge">To install on Android: Open in Chrome &rarr; Menu &rarr; Add to Home Screen</span>') +
      '    </div>' +
      '  </div>' +

      '  <div class="cm-card">' +
      '    <div class="cm-card-header"><h2 class="cm-card-title">Data Backup &amp; Restore</h2><span class="demo-badge">' + matches.length + ' Matches · ' + teams.length + ' Teams · ' + players.length + ' Players · ' + tournaments.length + ' Tournaments</span></div>' +
      '    <p class="section-description" style="margin-bottom:14px;">Export all your local Tape Ball data to a JSON file, or restore a backup on another device.</p>' +
      '    <div style="display:flex; gap:10px; flex-wrap:wrap; align-items:center;">' +
      '      <button type="button" id="set-export-json" class="btn btn-primary">Export Backup (.json)</button>' +
      '      <label class="btn btn-secondary" style="cursor:pointer;">Import Backup (.json)<input type="file" id="set-import-json" accept=".json,application/json" class="visually-hidden" /></label>' +
      '      <button type="button" id="set-clear-all" class="btn btn-secondary" style="color:#fca5a5;">Reset All Data</button>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    container.querySelector('#set-save-name').addEventListener('click', function () {
      var val = container.querySelector('#set-scorer-name').value;
      setScorerName(val);
      showToast('Scorer name updated!');
    });

    var installBtn = container.querySelector('#set-install-pwa');
    if (installBtn && deferredInstallPrompt) {
      installBtn.addEventListener('click', function () {
        deferredInstallPrompt.prompt();
        deferredInstallPrompt.userChoice.then(function () {
          deferredInstallPrompt = null;
          renderSettingsPage(container);
        });
      });
    }

    container.querySelector('#set-export-json').addEventListener('click', function () {
      var scoringStates = {};
      matches.forEach(function (m) {
        var sc = Storage.getScoringState(m.id);
        if (sc) scoringStates[m.id] = sc;
      });
      var backup = {
        app: 'ScoreBoard AI',
        exportedAt: new Date().toISOString(),
        teams: Storage.getTeams(),
        players: Storage.getPlayers(),
        matches: Storage.getMatches(),
        tournaments: Storage.getTournaments(),
        scoringStates: scoringStates,
      };
      var blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'ScoreBoardAI_Backup_' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      showToast('Backup exported!');
    });

    container.querySelector('#set-import-json').addEventListener('change', function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var data = JSON.parse(String(reader.result || '{}'));
          if (Array.isArray(data.teams)) Storage.saveTeams(data.teams);
          if (Array.isArray(data.players)) Storage.savePlayers(data.players);
          if (Array.isArray(data.matches)) Storage.saveMatches(data.matches);
          if (Array.isArray(data.tournaments)) Storage.saveTournaments(data.tournaments);
          if (data.scoringStates && typeof data.scoringStates === 'object') {
            Object.keys(data.scoringStates).forEach(function (mid) {
              Storage.saveScoringState(mid, data.scoringStates[mid]);
            });
          }
          showToast('Backup restored successfully!');
          renderStats();
          renderSettingsPage(container);
        } catch (err) {
          window.alert('Invalid backup JSON file.');
        }
      };
      reader.readAsText(file);
    });

    container.querySelector('#set-clear-all').addEventListener('click', function () {
      if (!window.confirm('Delete ALL local teams, players, matches, and tournaments? This cannot be undone.')) return;
      var allM = Storage.getMatches();
      allM.forEach(function (m) { Storage.deleteMatch(m.id); });
      Storage.saveTeams([]);
      Storage.savePlayers([]);
      Storage.saveTournaments([]);
      renderStats();
      showToast('All local data cleared.');
      renderSettingsPage(container);
    });
  }

  function ensureQuickActionsBar() {
    if (byId('quick-actions-section')) return;
    var createSection = byId('create-match-section');
    if (!createSection || !createSection.parentNode) return;

    var bar = document.createElement('section');
    bar.id = 'quick-actions-section';
    bar.className = 'dashboard-section quick-actions-bar';
    bar.setAttribute('aria-label', 'Quick Dashboard Actions');

    var actions = [
      { id: 'btn-view-all-matches', label: 'Live & Saved Matches', target: 'live-matches' },
      { id: 'btn-view-tournaments', label: 'Tournaments', target: 'tournaments' },
      { id: 'btn-add-team', label: 'Manage Teams', target: 'teams' },
      { id: 'btn-add-player', label: 'Manage Players', target: 'players' },
      { id: 'btn-view-stats', label: 'Leaderboards', target: 'statistics' },
    ];

    actions.forEach(function (act) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.id = act.id;
      btn.className = 'btn btn-secondary';
      btn.textContent = act.label;
      btn.addEventListener('click', function () {
        setActiveSection(act.target);
      });
      bar.appendChild(btn);
    });

    createSection.parentNode.insertBefore(bar, createSection.nextSibling);
  }

  function ensureDynamicSectionContainer() {
    var existing = byId('dynamic-section-view');
    if (existing) return existing;
    var main = byId('main-content');
    if (!main) return null;
    var container = document.createElement('section');
    container.id = 'dynamic-section-view';
    container.className = 'dashboard-section is-hidden';
    main.appendChild(container);
    return container;
  }

  function setActiveSection(sectionId, matchObj, sectionOpts) {
    var Storage = window.ScoreBoardStorage;
    if (!SECTION_CONTENT[sectionId]) sectionId = 'dashboard';
    state.activeSection = sectionId;
    window.location.hash = sectionId;

    if (matchObj && Storage) {
      state.activeMatch = matchObj;
      Storage.setActiveMatchId(matchObj.id);
    }

    var navLinks = document.querySelectorAll('#nav-list .nav-link');
    navLinks.forEach(function (link) {
      var target = link.getAttribute('data-section');
      var isMatchActive =
        target === sectionId ||
        ((sectionId === 'live-scoring' || sectionId === 'match-ready') && target === 'live-matches');
      if (isMatchActive) {
        link.classList.add('active');
        link.setAttribute('aria-current', 'page');
      } else {
        link.classList.remove('active');
        link.removeAttribute('aria-current');
      }
    });

    var meta = SECTION_CONTENT[sectionId];
    var headingEl = byId('welcome-heading');
    var subtitleEl = byId('welcome-subtitle');
    if (headingEl) headingEl.textContent = meta.heading;
    if (subtitleEl) subtitleEl.textContent = meta.subtitle;

    var dashboardIds = [
      'create-match-section',
      'quick-actions-section',
      'stats-overview-section',
      'live-matches-section',
      'recent-matches-section',
    ];
    var isDashboard = sectionId === 'dashboard';

    dashboardIds.forEach(function (id) {
      var el = byId(id);
      if (!el) return;
      if (isDashboard) {
        el.classList.remove('is-hidden');
        el.classList.add('section-fade-in');
      } else {
        el.classList.add('is-hidden');
      }
    });

    if (isDashboard) {
      renderStats();
      renderDashboardMatches();
    }

    var dynamicContainer = ensureDynamicSectionContainer();
    if (dynamicContainer) {
      if (isDashboard) {
        dynamicContainer.classList.add('is-hidden');
        dynamicContainer.innerHTML = '';
      } else if (sectionId === 'create-match' && window.ScoreBoardCreateMatch) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardCreateMatch.renderCreateMatch(dynamicContainer, {
          onGoDashboard: function () { setActiveSection('dashboard'); },
          onMatchCreated: function (newMatch) {
            showToast('Match "' + newMatch.title + '" started!');
            setActiveSection('live-scoring', newMatch);
          },
        });
      } else if (sectionId === 'live-scoring' && window.ScoreBoardScoringUI) {
        var scoreMatch =
          matchObj ||
          state.activeMatch ||
          (Storage && Storage.getActiveMatchId() ? Storage.getMatchById(Storage.getActiveMatchId()) : null);
        dynamicContainer.classList.remove('is-hidden');
        if (scoreMatch) {
          window.ScoreBoardScoringUI.renderScoringConsole(dynamicContainer, scoreMatch, {
            onGoDashboard: function () { setActiveSection('dashboard'); },
            onOpenTournament: function (tid, step) {
              setActiveSection('tournaments', null, { initialTournamentId: tid, initialStep: step });
            },
          });
        } else {
          setActiveSection('live-matches');
        }
      } else if (sectionId === 'live-matches' && window.ScoreBoardMatchHistory) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardMatchHistory.renderMatchHistoryPage(dynamicContainer, {
          onOpenMatchScorer: function (m) { setActiveSection('live-scoring', m); },
        });
      } else if (sectionId === 'teams' && window.ScoreBoardTeamsPlayers) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardTeamsPlayers.renderTeamsPage(dynamicContainer);
      } else if (sectionId === 'players' && window.ScoreBoardTeamsPlayers) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardTeamsPlayers.renderPlayersPage(dynamicContainer);
      } else if (sectionId === 'tournaments' && window.ScoreBoardTournaments) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardTournaments.renderTournamentsPage(dynamicContainer, {
          initialTournamentId: sectionOpts && sectionOpts.initialTournamentId,
          initialStep: sectionOpts && sectionOpts.initialStep,
          onOpenMatchScorer: function (m) { setActiveSection('live-scoring', m); },
        });
      } else if (sectionId === 'statistics' && window.ScoreBoardStatistics) {
        dynamicContainer.classList.remove('is-hidden');
        window.ScoreBoardStatistics.renderStatisticsPage(dynamicContainer);
      } else if (sectionId === 'settings') {
        dynamicContainer.classList.remove('is-hidden');
        renderSettingsPage(dynamicContainer);
      }
    }

    closeMobileSidebar();
  }

  function isMobileViewport() {
    return window.innerWidth <= 900;
  }

  function closeMobileSidebar() {
    var sidebar = byId('app-sidebar');
    var toggleBtn = byId('mobile-menu-toggle');
    if (!sidebar) return;
    if (isMobileViewport()) {
      sidebar.classList.add('mobile-collapsed');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
    } else {
      sidebar.classList.remove('mobile-collapsed');
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
    }
  }

  function setupMobileNavigation() {
    var sidebar = byId('app-sidebar');
    var toggleBtn = byId('mobile-menu-toggle');
    if (!sidebar || !toggleBtn) return;
    closeMobileSidebar();
    toggleBtn.addEventListener('click', function () {
      var isCollapsed = sidebar.classList.toggle('mobile-collapsed');
      toggleBtn.setAttribute('aria-expanded', isCollapsed ? 'false' : 'true');
    });
    window.addEventListener('resize', closeMobileSidebar);
  }

  function setupHeaderMenus() {
    var area = byId('user-profile-area');
    if (!area) return;

    area.classList.add('js-enhanced');
    area.innerHTML =
      '<div class="header-control-wrap">' +
      '  <button type="button" id="btn-notifications" class="icon-trigger-btn" aria-label="Notifications" aria-expanded="false">' +
      '    <span aria-hidden="true">&#128276;</span><span id="notif-dot" class="notif-dot"></span>' +
      '  </button>' +
      '  <div id="notifications-dropdown" class="header-dropdown is-hidden" role="dialog" aria-label="Notifications"></div>' +
      '</div>' +
      '<div class="header-control-wrap">' +
      '  <button type="button" id="btn-profile-menu" class="user-name" aria-label="Profile Menu" aria-expanded="false">' + escapeHtml(getScorerName()) + '</button>' +
      '  <div id="profile-dropdown" class="header-dropdown is-hidden" role="menu" aria-label="Profile Menu"></div>' +
      '</div>';

    var notifBtn = byId('btn-notifications');
    var notifMenu = byId('notifications-dropdown');
    var profileBtn = byId('btn-profile-menu');
    var profileMenu = byId('profile-dropdown');

    notifMenu.innerHTML =
      '<div class="dropdown-header"><span>Notifications</span><button type="button" id="btn-mark-read" class="dropdown-link-btn">Mark all read</button></div>' +
      '<div class="dropdown-list">' +
      SAMPLE_NOTIFICATIONS.map(function (n) {
        return '<div class="dropdown-item"><strong>' + escapeHtml(n.title) + '</strong><span class="dropdown-item-sub">' + escapeHtml(n.detail) + '</span></div>';
      }).join('') +
      '</div>';

    byId('btn-mark-read').addEventListener('click', function () {
      var dot = byId('notif-dot');
      if (dot) dot.classList.add('is-hidden');
      showToast('All notifications marked as read.');
    });

    profileMenu.innerHTML =
      '<div class="dropdown-header"><span>Account</span></div>' +
      '<div class="dropdown-list">' +
      '  <button type="button" class="dropdown-item" data-profile-action="settings" role="menuitem">Settings &amp; Backup</button>' +
      '  <button type="button" class="dropdown-item" data-profile-action="statistics" role="menuitem">Leaderboards</button>' +
      '</div>';

    profileMenu.querySelectorAll('[data-profile-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var action = btn.getAttribute('data-profile-action');
        closeDropdowns();
        setActiveSection(action);
      });
    });

    function closeDropdowns() {
      notifMenu.classList.add('is-hidden');
      profileMenu.classList.add('is-hidden');
      notifBtn.setAttribute('aria-expanded', 'false');
      profileBtn.setAttribute('aria-expanded', 'false');
    }

    notifBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = notifMenu.classList.contains('is-hidden');
      closeDropdowns();
      if (open) { notifMenu.classList.remove('is-hidden'); notifBtn.setAttribute('aria-expanded', 'true'); }
    });

    profileBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      var open = profileMenu.classList.contains('is-hidden');
      closeDropdowns();
      if (open) { profileMenu.classList.remove('is-hidden'); profileBtn.setAttribute('aria-expanded', 'true'); }
    });

    document.addEventListener('click', function (e) {
      if (!area.contains(e.target)) closeDropdowns();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeDropdowns(); closeMobileSidebar(); }
    });
  }

  function setupNavigationAndButtons() {
    document.querySelectorAll('#nav-list .nav-link').forEach(function (link) {
      link.addEventListener('click', function (e) {
        e.preventDefault();
        setActiveSection(link.getAttribute('data-section') || 'dashboard');
      });
    });

    var logo = byId('app-logo');
    if (logo) logo.addEventListener('click', function (e) { e.preventDefault(); setActiveSection('dashboard'); });

    var createBtn = byId('btn-create-match');
    if (createBtn) createBtn.addEventListener('click', function () { setActiveSection('create-match'); });
  }

  function setupSearch() {
    var searchInput = byId('search-input');
    if (!searchInput) return;
    searchInput.addEventListener('input', function () {
      state.searchQuery = searchInput.value || '';
      if (state.activeSection !== 'dashboard' && state.searchQuery.trim().length > 0) {
        setActiveSection('dashboard');
      }
      renderDashboardMatches();
    });
  }

  function setupPwaSupport() {
    if ('serviceWorker' in navigator && isHttpOrigin()) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      deferredInstallPrompt = e;
    });
  }

  function init() {
    ensureQuickActionsBar();
    renderStats();
    renderDashboardMatches();
    setupNavigationAndButtons();
    setupSearch();
    setupMobileNavigation();
    setupHeaderMenus();
    setupPwaSupport();

    var initialHash = (window.location.hash || '').replace('#', '');
    if (initialHash && initialHash !== 'dashboard') {
      setActiveSection(initialHash);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

/**
 * ScoreBoard AI — Simple 4-Step Local Tape Ball Tournament System
 * Step 1: Enter Tournament Name
 * Step 2: Add Teams and Players (Team Name + up to 11 Player Names)
 * Step 3: Select Two Teams to Play
 * Step 4: Start Match -> Opens Live Scoring immediately
 */
(function () {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function renderTournamentsPage(container, callbacks) {
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !Storage || !Engine) return;

    var selectedTournamentId = (callbacks && callbacks.initialTournamentId) || null;
    var wizardStep = (callbacks && callbacks.initialStep) || 0; // 0 = list, 1..4 = tournament wizard

    function renderTournamentWizard() {
      var tour = Storage.getTournaments().filter(function (t) { return t.id === selectedTournamentId; })[0];
      if (!tour && wizardStep > 1) {
        wizardStep = 1;
      }

      var allTeams = Storage.getTeams();
      var regTeams = tour
        ? (tour.teamIds || []).map(function (tid) {
            return allTeams.filter(function (t) { return t.id === tid; })[0];
          }).filter(Boolean)
        : [];

      var stepBar =
        '<div class="wizard-steps">' +
        [
          { n: 1, label: '1. Tournament Name' },
          { n: 2, label: '2. Add Teams & Players' },
          { n: 3, label: '3. Select Matchup' },
          { n: 4, label: '4. Standings & Matches' },
        ].map(function (s) {
          var cls = s.n === wizardStep ? 'wizard-step active' : 'wizard-step';
          return '<button type="button" class="' + cls + '" data-tw-step="' + s.n + '">' + s.label + '</button>';
        }).join('') +
        '</div>';

      var bodyHtml = '';

      if (wizardStep === 1) {
        bodyHtml =
          '<div class="cm-card">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 1: Enter Tournament Name</h2></div>' +
          '  <div class="cm-form-grid">' +
          '    <div class="cm-field full"><label class="cm-label" for="st-name">Tournament Name *</label><input type="text" id="st-name" class="cm-input" value="' + escapeHtml(tour ? tour.name : '') + '" placeholder="e.g. Sunday Tape Ball Cup" /></div>' +
          '    <div class="cm-field"><label class="cm-label" for="st-overs">Default Overs per Match</label><input type="number" id="st-overs" class="cm-input" min="1" max="50" value="' + escapeHtml(tour ? tour.oversPerMatch : 8) + '" /></div>' +
          '  </div>' +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="st-back-list" class="btn btn-secondary">All Tournaments</button>' +
          '    <button type="button" id="st-save-step1" class="btn btn-primary">Next: Add Teams &amp; Players &rarr;</button>' +
          '  </div>' +
          '</div>';
      } else if (wizardStep === 2) {
        var teamCards = regTeams.length > 0
          ? regTeams.map(function (t) {
              return (
                '<div class="cm-player-row">' +
                '  <span><strong>' + escapeHtml(t.name) + '</strong> (' + (t.players || []).length + ' players)</span>' +
                '  <button type="button" class="cm-remove-btn js-tw-rem-team" data-tid="' + escapeHtml(t.id) + '">&times;</button>' +
                '</div>'
              );
            }).join('')
          : '<p class="placeholder-text">No teams added yet. Add Team A, Team B, Team C, Team D, etc. below.</p>';

        var existingOpts = '<option value="">-- Optional: Import existing saved team --</option>' +
          allTeams.filter(function (t) { return (tour.teamIds || []).indexOf(t.id) === -1; })
            .map(function (t) { return '<option value="' + escapeHtml(t.id) + '">' + escapeHtml(t.name) + '</option>'; })
            .join('');

        var playerInputsHtml = '';
        for (var pIdx = 1; pIdx <= 11; pIdx++) {
          playerInputsHtml +=
            '<input type="text" class="cm-input js-tw-player-slot" placeholder="Player ' + pIdx + (pIdx <= 2 ? ' *' : ' (optional)') + '" style="height:36px;" />';
        }

        bodyHtml =
          '<div class="cm-card cm-stack">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 2: Add Teams &amp; Players (' + escapeHtml(tour.name) + ')</h2></div>' +
          '  <div class="cm-player-list">' + teamCards + '</div>' +
          (allTeams.length > 0
            ? '<div style="display:flex; gap:10px; flex-wrap:wrap;"><select id="st-import-team" class="cm-select" style="flex:1;">' + existingOpts + '</select><button type="button" id="st-import-btn" class="btn btn-secondary">Add Existing Team</button></div>'
            : '') +
          '  <div class="cm-team-box">' +
          '    <div class="cm-team-box-title"><span>Add New Team to Tournament</span><button type="button" id="st-fill-players" class="dropdown-link-btn">+ Fill Demo Names</button></div>' +
          '    <div class="cm-field"><label class="cm-label" for="st-new-team-name">Team Name *</label><input type="text" id="st-new-team-name" class="cm-input" placeholder="e.g. Team C / North Stars" /></div>' +
          '    <div class="cm-label">Player Names (up to 11, fewer allowed)</div>' +
          '    <div class="cm-form-grid" style="gap:8px;">' + playerInputsHtml + '</div>' +
          '    <button type="button" id="st-add-new-team" class="btn btn-primary" style="margin-top:6px;">+ Add Team to Tournament</button>' +
          '  </div>' +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="st-prev-2" class="btn btn-secondary">&larr; Back</button>' +
          '    <button type="button" id="st-next-2" class="btn btn-primary">Next: Select Two Teams to Play &rarr;</button>' +
          '  </div>' +
          '</div>';
      } else if (wizardStep === 3) {
        var opts = regTeams.map(function (t) {
          return '<option value="' + escapeHtml(t.id) + '">' + escapeHtml(t.name) + ' (' + (t.players || []).length + ' players)</option>';
        }).join('');

        bodyHtml =
          '<div class="cm-card">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 3: Select Two Teams to Play</h2></div>' +
          (regTeams.length < 2
            ? '<p class="placeholder-text">Please add at least 2 teams in Step 2 first.</p>'
            : '<div class="cm-form-grid">' +
              '  <div class="cm-field"><label class="cm-label" for="st-match-a">Team A</label><select id="st-match-a" class="cm-select">' + opts + '</select></div>' +
              '  <div class="cm-field"><label class="cm-label" for="st-match-b">Team B</label><select id="st-match-b" class="cm-select">' + opts + '</select></div>' +
              '  <div class="cm-field"><label class="cm-label" for="st-match-ov">Overs</label><input type="number" id="st-match-ov" class="cm-input" min="1" max="50" value="' + tour.oversPerMatch + '" /></div>' +
              '  <div class="cm-field"><label class="cm-label" for="st-toss-win">Toss Won By</label><select id="st-toss-win" class="cm-select"><option value="A">Team A</option><option value="B">Team B</option></select></div>' +
              '  <div class="cm-field full"><label class="cm-label" for="st-toss-dec">Decision</label><select id="st-toss-dec" class="cm-select"><option value="Bat First">Batting First</option><option value="Bowl First">Bowling First</option></select></div>' +
              '</div>') +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="st-prev-3" class="btn btn-secondary">&larr; Back to Teams</button>' +
          (regTeams.length >= 2
            ? '<button type="button" id="st-start-match" class="btn btn-primary">Step 4: Start Match &amp; Open Scorer</button>'
            : '') +
          '  </div>' +
          '</div>';
      } else {
        // Step 4: Standings & Matches
        var pointsTable = Storage.computeTournamentPointsTable(tour);
        var ptRows = pointsTable.length > 0
          ? pointsTable.map(function (r, idx) {
              var nrrStr = (r.nrr >= 0 ? '+' : '') + r.nrr.toFixed(3);
              return (
                '<tr>' +
                '<td><strong>' + (idx + 1) + '</strong></td>' +
                '<td><strong>' + escapeHtml(r.teamName) + '</strong></td>' +
                '<td>' + r.played + '</td>' +
                '<td>' + r.won + '</td>' +
                '<td>' + r.lost + '</td>' +
                '<td>' + r.tied + '</td>' +
                '<td><strong>' + r.points + '</strong></td>' +
                '<td style="color:' + (r.nrr >= 0 ? 'var(--accent-emerald)' : '#fca5a5') + '; font-weight:700;">' + nrrStr + '</td>' +
                '</tr>'
              );
            }).join('')
          : '<tr><td colspan="8" class="placeholder-text">No matches played yet.</td></tr>';

        var tMatches = Storage.getMatches().filter(function (m) { return m.tournamentId === tour.id; });
        var mRows = tMatches.length > 0
          ? tMatches.map(function (m) {
              var sc = Storage.getScoringState(m.id);
              var status = sc ? sc.status : 'READY';
              var note = sc && sc.resultText ? sc.resultText : m.tossResult;
              return (
                '<div class="cm-player-row" style="padding:12px;">' +
                '  <div><strong>' + escapeHtml(m.teamA.name) + ' vs ' + escapeHtml(m.teamB.name) + '</strong>' +
                '  <div style="font-size:12px; color:var(--text-secondary);">' + escapeHtml(status) + ' · ' + escapeHtml(note) + '</div></div>' +
                '  <button type="button" class="btn btn-primary js-st-open-match" data-mid="' + escapeHtml(m.id) + '" style="padding:6px 12px; font-size:12px;">' + (status === 'COMPLETED' ? 'View' : 'Score') + '</button>' +
                '</div>'
              );
            }).join('')
          : '<p class="placeholder-text">No tournament matches started yet.</p>';

        bodyHtml =
          '<div class="cm-stack">' +
          '  <div class="cm-card table-card">' +
          '    <div style="padding:16px 18px; border-bottom:1px solid var(--border-subtle); display:flex; justify-content:space-between; align-items:center;">' +
          '      <h3 class="cm-card-title">' + escapeHtml(tour.name) + ' — Points Table</h3>' +
          '      <button type="button" id="st-new-match-btn" class="btn btn-primary" style="padding:7px 14px; font-size:12.5px;">+ New Tournament Match</button>' +
          '    </div>' +
          '    <div class="table-responsive"><table class="sc-table"><thead><tr><th>Pos</th><th>Team</th><th>P</th><th>W</th><th>L</th><th>T</th><th>Pts</th><th>NRR</th></tr></thead><tbody>' + ptRows + '</tbody></table></div>' +
          '  </div>' +
          '  <div class="cm-card">' +
          '    <h3 class="cm-card-title" style="margin-bottom:12px;">Tournament Matches</h3>' +
          '    <div class="cm-player-list">' + mRows + '</div>' +
          '  </div>' +
          '</div>';
      }

      container.innerHTML =
        '<div class="cm-stack section-fade-in" style="max-width:960px;">' +
        stepBar +
        bodyHtml +
        '</div>';

      container.querySelectorAll('[data-tw-step]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var target = parseInt(btn.getAttribute('data-tw-step'), 10);
          if (!tour && target > 1) {
            window.alert('Please enter and save the Tournament Name in Step 1 first.');
            return;
          }
          wizardStep = target;
          draw();
        });
      });

      if (wizardStep === 1) {
        container.querySelector('#st-back-list').addEventListener('click', function () {
          wizardStep = 0;
          selectedTournamentId = null;
          draw();
        });
        container.querySelector('#st-save-step1').addEventListener('click', function () {
          var name = container.querySelector('#st-name').value.trim();
          var overs = parseInt(container.querySelector('#st-overs').value, 10) || 8;
          if (!name) {
            window.alert('Please enter a Tournament Name.');
            return;
          }
          var saved = Storage.upsertTournament({
            id: tour ? tour.id : Storage.genId('TOUR'),
            name: name,
            format: 'League',
            oversPerMatch: overs,
            venue: 'Local Ground',
            pointsWin: 2,
            pointsTie: 1,
            pointsNR: 1,
            teamIds: tour ? tour.teamIds || [] : [],
            fixtures: tour ? tour.fixtures || [] : [],
            createdAt: tour ? tour.createdAt : new Date().toISOString(),
          });
          selectedTournamentId = saved.id;
          wizardStep = 2;
          draw();
        });
      } else if (wizardStep === 2) {
        var impBtn = container.querySelector('#st-import-btn');
        if (impBtn) {
          impBtn.addEventListener('click', function () {
            var tid = container.querySelector('#st-import-team').value;
            if (!tid) return;
            tour.teamIds = tour.teamIds || [];
            if (tour.teamIds.indexOf(tid) === -1) {
              tour.teamIds.push(tid);
              Storage.upsertTournament(tour);
              draw();
            }
          });
        }

        container.querySelector('#st-fill-players').addEventListener('click', function () {
          var tName = container.querySelector('#st-new-team-name').value.trim() || 'Player';
          var prefix = tName.split(' ')[0];
          container.querySelectorAll('.js-tw-player-slot').forEach(function (inp, idx) {
            if (!inp.value.trim()) inp.value = prefix + ' ' + (idx + 1);
          });
        });

        container.querySelector('#st-add-new-team').addEventListener('click', function () {
          var tName = container.querySelector('#st-new-team-name').value.trim();
          if (!tName) {
            window.alert('Please enter a Team Name.');
            return;
          }
          var players = [];
          container.querySelectorAll('.js-tw-player-slot').forEach(function (inp) {
            var val = inp.value.trim();
            if (val) players.push(val);
          });
          if (players.length < 2) {
            window.alert('Please enter at least 2 player names for ' + tName + '.');
            return;
          }
          var savedTeam = Storage.upsertTeam({
            name: tName,
            initials: Storage.computeInitials(tName),
            players: players,
            captain: players[0],
          });
          tour.teamIds = tour.teamIds || [];
          if (tour.teamIds.indexOf(savedTeam.id) === -1) {
            tour.teamIds.push(savedTeam.id);
            Storage.upsertTournament(tour);
          }
          draw();
        });

        container.querySelectorAll('.js-tw-rem-team').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var tid = btn.getAttribute('data-tid');
            tour.teamIds = (tour.teamIds || []).filter(function (x) { return x !== tid; });
            Storage.upsertTournament(tour);
            draw();
          });
        });

        container.querySelector('#st-prev-2').addEventListener('click', function () { wizardStep = 1; draw(); });
        container.querySelector('#st-next-2').addEventListener('click', function () { wizardStep = 3; draw(); });
      } else if (wizardStep === 3) {
        var selB = container.querySelector('#st-match-b');
        if (selB && selB.options.length > 1) selB.selectedIndex = 1;
        container.querySelector('#st-prev-3').addEventListener('click', function () { wizardStep = 2; draw(); });

        var startBtn = container.querySelector('#st-start-match');
        if (startBtn) {
          startBtn.addEventListener('click', function () {
            var idA = container.querySelector('#st-match-a').value;
            var idB = container.querySelector('#st-match-b').value;
            if (!idA || !idB || idA === idB) {
              window.alert('Please select two different teams.');
              return;
            }
            var tA = allTeams.filter(function (t) { return t.id === idA; })[0];
            var tB = allTeams.filter(function (t) { return t.id === idB; })[0];
            var overs = parseInt(container.querySelector('#st-match-ov').value, 10) || tour.oversPerMatch || 8;
            var tossSide = container.querySelector('#st-toss-win').value;
            var tossDec = container.querySelector('#st-toss-dec').value;
            var tossWinName = tossSide === 'A' ? tA.name : tB.name;

            var matchObj = Storage.upsertMatch({
              id: Storage.genId('MATCH'),
              tournamentId: tour.id,
              title: tour.name + ' · ' + tA.initials + ' vs ' + tB.initials,
              format: overs + ' Overs',
              overs: overs,
              playersPerTeam: Math.max((tA.players || []).length, (tB.players || []).length, 2),
              date: new Date().toISOString().slice(0, 10),
              venue: tour.venue || 'Local Ground',
              teamA: {
                id: tA.id,
                name: tA.name,
                initials: tA.initials,
                players: tA.players && tA.players.length >= 2 ? tA.players : ['Player A1', 'Player A2'],
              },
              teamB: {
                id: tB.id,
                name: tB.name,
                initials: tB.initials,
                players: tB.players && tB.players.length >= 2 ? tB.players : ['Player B1', 'Player B2'],
              },
              tossWinner: tossWinName,
              tossDecision: tossDec,
              tossResult: tossWinName + ' won the toss and elected to ' + (tossDec === 'Bat First' ? 'bat first.' : 'bowl first.'),
              status: 'LIVE',
              createdAt: new Date().toISOString(),
            });

            var initState = Engine.createInitialMatchState(matchObj, { deferSelection: true });
            Storage.saveScoringState(matchObj.id, initState);
            Storage.setActiveMatchId(matchObj.id);

            if (callbacks && callbacks.onOpenMatchScorer) {
              callbacks.onOpenMatchScorer(matchObj);
            }
          });
        }
      } else {
        var newMatchBtn = container.querySelector('#st-new-match-btn');
        if (newMatchBtn) {
          newMatchBtn.addEventListener('click', function () { wizardStep = 3; draw(); });
        }
        container.querySelectorAll('.js-st-open-match').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var mid = btn.getAttribute('data-mid');
            var m = Storage.getMatchById(mid);
            if (m && callbacks && callbacks.onOpenMatchScorer) {
              callbacks.onOpenMatchScorer(m);
            }
          });
        });
      }
    }

    function draw() {
      if (wizardStep > 0) {
        renderTournamentWizard();
        return;
      }

      var tournaments = Storage.getTournaments();
      var cardsHtml = tournaments.length > 0
        ? tournaments.map(function (t) {
            return (
              '<article class="cm-card tp-card">' +
              '  <div>' +
              '    <span class="demo-badge">' + (t.oversPerMatch || 8) + ' Overs</span>' +
              '    <h3 class="cm-card-title" style="margin-top:8px;">' + escapeHtml(t.name) + '</h3>' +
              '    <div style="font-size:12.5px; color:var(--text-secondary); margin-top:4px;">' + (t.teamIds || []).length + ' Teams Registered</div>' +
              '  </div>' +
              '  <div style="display:flex; gap:8px;">' +
              '    <button type="button" class="btn btn-primary js-open-tr" data-id="' + escapeHtml(t.id) + '" style="flex:1; padding:8px 12px; font-size:13px;">Open Tournament</button>' +
              '    <button type="button" class="btn btn-secondary js-del-tr" data-id="' + escapeHtml(t.id) + '" style="padding:8px 12px; font-size:13px; color:#fca5a5;">Delete</button>' +
              '  </div>' +
              '</article>'
            );
          }).join('')
        : '<div class="cm-card" style="text-align:center; grid-column:1/-1;"><p class="placeholder-text">No tournaments yet. Click "+ Create Tournament" to start a local Tape Ball tournament.</p></div>';

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">' +
        '    <p class="section-description">Simple local Tape Ball tournaments: enter a name, add teams &amp; players, pick two teams, and start scoring.</p>' +
        '    <button type="button" id="st-create-btn" class="btn btn-primary">+ Create Tournament</button>' +
        '  </div>' +
        '  <div class="tp-grid">' + cardsHtml + '</div>' +
        '</div>';

      container.querySelector('#st-create-btn').addEventListener('click', function () {
        selectedTournamentId = null;
        wizardStep = 1;
        draw();
      });

      container.querySelectorAll('.js-open-tr').forEach(function (btn) {
        btn.addEventListener('click', function () {
          selectedTournamentId = btn.getAttribute('data-id');
          wizardStep = 4;
          draw();
        });
      });

      container.querySelectorAll('.js-del-tr').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          if (window.confirm('Delete this tournament?')) {
            Storage.deleteTournament(id);
            draw();
          }
        });
      });
    }

    draw();
  }

  window.ScoreBoardTournaments = {
    renderTournamentsPage: renderTournamentsPage,
  };
})();

/**
 * ScoreBoard AI — Live Tape Ball Scoring Console & Ground Scoreboard
 * Enforces explicit player selection (Opening Players, Next Batter after Wicket,
 * Next Bowler after Every Over), strict over-by-over separation, and undo safety.
 */
(function () {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function renderScoringConsole(container, match, callbacks) {
    var Engine = window.ScoreBoardEngine;
    var Storage = window.ScoreBoardStorage;
    if (!container || !match || !Engine || !Storage) return;

    Storage.setActiveMatchId(match.id);
    var state = Storage.getScoringState(match.id);
    if (!state) {
      state = Engine.createInitialMatchState(match, { deferSelection: true });
    }
    Storage.saveScoringState(match.id, state);

    var activeTab = 'overs';
    var autoModalShownForKey = '';

    function persistAndRender() {
      Storage.saveScoringState(match.id, state);
      match.status = state.status;
      if (state.resultText) match.resultText = state.resultText;
      Storage.upsertMatch(match);
      render();
    }

    function getTeamPlayers(teamName) {
      if (match.teamA.name === teamName) return match.teamA.players || [];
      if (match.teamB.name === teamName) return match.teamB.players || [];
      return [];
    }

    function getEligibleNextBatters(inn) {
      var squad = getTeamPlayers(inn.battingTeam);
      return squad.filter(function (name) {
        if (name === inn.striker || name === inn.nonStriker) return false;
        var b = inn.batters[name];
        return !b || (!b.out && !b.retired);
      });
    }

    function getLastCompletedBowler(inn) {
      if (!inn.overSummaries || inn.overSummaries.length === 0) return '';
      return inn.overSummaries[inn.overSummaries.length - 1].bowlerName || '';
    }

    function openModal(html, onMount) {
      closeModal();
      var backdrop = document.createElement('div');
      backdrop.id = 'sc-modal-backdrop';
      backdrop.className = 'sc-modal-backdrop';
      backdrop.innerHTML = '<div class="sc-modal-card" role="dialog" aria-modal="true">' + html + '</div>';
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) closeModal();
      });
      document.body.appendChild(backdrop);
      if (onMount) onMount(backdrop);
    }

    function closeModal() {
      var existing = document.getElementById('sc-modal-backdrop');
      if (existing) existing.remove();
    }

    function openExtrasModal(extraType, title) {
      if (!Engine.canScoreDelivery(state)) return;
      var runsOptions = extraType === 'penalty' ? [5, 1, 2, 3, 4] : [0, 1, 2, 3, 4];
      var btnsHtml = runsOptions
        .map(function (r) {
          return (
            '<button type="button" class="btn btn-secondary sc-extra-opt" data-runs="' +
            r +
            '">+' +
            r +
            ' Run' +
            (r === 1 ? '' : 's') +
            '</button>'
          );
        })
        .join('');

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:8px;">' +
          escapeHtml(title) +
          '</h3>' +
          '<p class="section-description" style="margin-bottom:14px;">Select additional runs scored on this delivery:</p>' +
          '<div style="display:flex; flex-wrap:wrap; gap:10px; margin-bottom:16px;">' +
          btnsHtml +
          '</div>' +
          '<button type="button" id="sc-modal-close" class="btn btn-secondary" style="width:100%;">Cancel</button>',
        function (modal) {
          modal.querySelectorAll('.sc-extra-opt').forEach(function (btn) {
            btn.addEventListener('click', function () {
              var r = parseInt(btn.getAttribute('data-runs'), 10) || 0;
              state = Engine.recordDelivery(state, { type: extraType, runs: r });
              closeModal();
              persistAndRender();
            });
          });
          modal.querySelector('#sc-modal-close').addEventListener('click', closeModal);
        }
      );
    }

    function openWicketModal(defaultType) {
      if (!Engine.canScoreDelivery(state)) return;
      var inn = state.innings[state.currentInningsIndex];

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:14px;">Record Wicket</h3>' +
          '<div class="cm-form-grid">' +
          '  <div class="cm-field full">' +
          '    <label class="cm-label" for="wk-type">Dismissal Type</label>' +
          '    <select id="wk-type" class="cm-select">' +
          '      <option value="Bowled"' + (defaultType === 'Bowled' ? ' selected' : '') + '>Bowled</option>' +
          '      <option value="Caught"' + (defaultType === 'Caught' ? ' selected' : '') + '>Caught</option>' +
          '      <option value="LBW">LBW</option>' +
          '      <option value="Run Out"' + (defaultType === 'Run Out' ? ' selected' : '') + '>Run Out</option>' +
          '      <option value="Stumped">Stumped</option>' +
          '      <option value="Hit Wicket">Hit Wicket</option>' +
          '      <option value="Retired Out">Retired Out</option>' +
          '    </select>' +
          '  </div>' +
          '  <div class="cm-field">' +
          '    <label class="cm-label" for="wk-side">Dismissed Batter</label>' +
          '    <select id="wk-side" class="cm-select">' +
          '      <option value="striker">Striker (' + escapeHtml(inn.striker) + ')</option>' +
          '      <option value="nonStriker">Non-Striker (' + escapeHtml(inn.nonStriker) + ')</option>' +
          '    </select>' +
          '  </div>' +
          '  <div class="cm-field">' +
          '    <label class="cm-label" for="wk-runs">Runs Completed on Ball</label>' +
          '    <input type="number" id="wk-runs" class="cm-input" min="0" max="6" value="0" />' +
          '  </div>' +
          '</div>' +
          '<p style="font-size:12px; color:var(--text-muted); margin-top:10px;">You will be asked to select the next incoming batter after confirming.</p>' +
          '<div style="display:flex; gap:10px; margin-top:16px;">' +
          '  <button type="button" id="wk-confirm" class="btn btn-primary" style="flex:1;">Confirm Wicket</button>' +
          '  <button type="button" id="wk-cancel" class="btn btn-secondary">Cancel</button>' +
          '</div>',
        function (modal) {
          modal.querySelector('#wk-cancel').addEventListener('click', closeModal);
          modal.querySelector('#wk-confirm').addEventListener('click', function () {
            var dType = modal.querySelector('#wk-type').value;
            var dSide = modal.querySelector('#wk-side').value;
            var runs = parseInt(modal.querySelector('#wk-runs').value, 10) || 0;
            state = Engine.recordDelivery(state, {
              type: 'wicket',
              dismissalType: dType,
              dismissedSide: dSide,
              runs: runs,
            });
            closeModal();
            persistAndRender();
          });
        }
      );
    }

    function openSelectNextBatterModal() {
      var inn = state.innings[state.currentInningsIndex];
      var eligible = getEligibleNextBatters(inn);

      if (eligible.length === 0) {
        openModal(
          '<h3 class="cm-card-title" style="margin-bottom:10px;">No Eligible Batters Remaining</h3>' +
            '<p class="section-description" style="margin-bottom:16px;">All registered squad batters in <strong>' + escapeHtml(inn.battingTeam) + '</strong> are either currently batting or already dismissed.</p>' +
            '<div style="display:flex; gap:10px;">' +
            '  <button type="button" id="nb-end-inn" class="btn btn-primary" style="flex:1;">End Innings</button>' +
            '  <button type="button" id="nb-close" class="btn btn-secondary">Close</button>' +
            '</div>',
          function (modal) {
            modal.querySelector('#nb-close').addEventListener('click', closeModal);
            modal.querySelector('#nb-end-inn').addEventListener('click', function () {
              state = Engine.endInningsManually(state);
              closeModal();
              persistAndRender();
            });
          }
        );
        return;
      }

      var opts = '<option value="">-- Select Next Batter --</option>' +
        eligible.map(function (p) {
          return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>';
        }).join('');

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:8px;">Select Next Batter</h3>' +
          '<p class="section-description" style="margin-bottom:14px;">Choose the incoming batter from <strong>' + escapeHtml(inn.battingTeam) + '</strong> squad:</p>' +
          '<div class="cm-field">' +
          '  <label class="cm-label" for="nb-select">Eligible Batters (' + eligible.length + ' available)</label>' +
          '  <select id="nb-select" class="cm-select">' + opts + '</select>' +
          '</div>' +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="nb-confirm" class="btn btn-primary" style="flex:1;" disabled>Confirm Next Batter</button>' +
          '  <button type="button" id="nb-cancel" class="btn btn-secondary">Close</button>' +
          '</div>',
        function (modal) {
          var sel = modal.querySelector('#nb-select');
          var confirmBtn = modal.querySelector('#nb-confirm');
          sel.addEventListener('change', function () {
            confirmBtn.disabled = !sel.value;
          });
          modal.querySelector('#nb-cancel').addEventListener('click', closeModal);
          confirmBtn.addEventListener('click', function () {
            if (!sel.value) return;
            state = Engine.selectNextBatter(state, sel.value);
            closeModal();
            persistAndRender();
          });
        }
      );
    }

    function openRetireModal() {
      if (!Engine.canScoreDelivery(state)) return;
      var inn = state.innings[state.currentInningsIndex];
      var eligible = getEligibleNextBatters(inn);
      var incomingOptions = '<option value="">-- Select Incoming Batter --</option>' +
        eligible.map(function (p) {
          return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>';
        }).join('');

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:14px;">Retire Batter</h3>' +
          '<div class="cm-form-grid">' +
          '  <div class="cm-field full"><label class="cm-label" for="ret-side">Retiring Batter</label>' +
          '    <select id="ret-side" class="cm-select">' +
          '      <option value="striker">Striker (' + escapeHtml(inn.striker) + ')</option>' +
          '      <option value="nonStriker">Non-Striker (' + escapeHtml(inn.nonStriker) + ')</option>' +
          '    </select></div>' +
          '  <div class="cm-field full"><label class="cm-label" for="ret-inc">Incoming Batter</label>' +
          '    <select id="ret-inc" class="cm-select">' + incomingOptions + '</select></div>' +
          '</div>' +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="ret-confirm" class="btn btn-primary" style="flex:1;" disabled>Confirm Retire</button>' +
          '  <button type="button" id="ret-cancel" class="btn btn-secondary">Cancel</button>' +
          '</div>',
        function (modal) {
          var sel = modal.querySelector('#ret-inc');
          var btn = modal.querySelector('#ret-confirm');
          sel.addEventListener('change', function () {
            btn.disabled = !sel.value;
          });
          modal.querySelector('#ret-cancel').addEventListener('click', closeModal);
          btn.addEventListener('click', function () {
            if (!sel.value) return;
            state = Engine.recordDelivery(state, {
              type: 'retire',
              dismissedSide: modal.querySelector('#ret-side').value,
              incomingBatter: sel.value,
            });
            closeModal();
            persistAndRender();
          });
        }
      );
    }

    function openChangeBowlerModal(isOverEnd) {
      var inn = state.innings[state.currentInningsIndex];
      var bpo = Engine.getBallsPerOver(state);
      var bowlSquad = getTeamPlayers(inn.bowlingTeam);
      var maxOvers = state.rules.maxOversPerBowler;
      var lastBowler = isOverEnd ? getLastCompletedBowler(inn) : '';

      var eligibleCount = 0;
      var options = '<option value="">-- Select Bowler --</option>' +
        bowlSquad
          .map(function (bName) {
            var bw = inn.bowlers[bName];
            var balls = bw ? bw.balls : 0;
            var oversCompleted = Math.floor(balls / bpo);
            var hitMax = maxOvers > 0 && oversCompleted >= maxOvers;
            var isPrevOverBowler = Boolean(lastBowler && bName === lastBowler && bowlSquad.length > 1);
            var disabled = hitMax || isPrevOverBowler;
            if (!disabled) eligibleCount++;
            var reason = hitMax ? ' [Max Overs]' : isPrevOverBowler ? ' [Bowled Last Over]' : '';
            return (
              '<option value="' +
              escapeHtml(bName) +
              '"' +
              (disabled ? ' disabled' : '') +
              '>' +
              escapeHtml(bName) +
              ' (' +
              Engine.formatOvers(balls, bpo) +
              ' ov)' +
              reason +
              '</option>'
            );
          })
          .join('');

      var noBowlerWarning = eligibleCount === 0
        ? '<div class="cm-error-box" style="margin-top:10px;">No eligible bowler remains under current bowling rules (max ' + maxOvers + ' overs per bowler). You may end the innings or adjust squad rules.</div>'
        : '';

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:8px;">' + (isOverEnd ? 'Over Completed — Select Next Bowler' : 'Select Bowler') + '</h3>' +
          '<p class="section-description" style="margin-bottom:14px;">Choose the bowler from <strong>' + escapeHtml(inn.bowlingTeam) + '</strong> squad:</p>' +
          '<div class="cm-field"><label class="cm-label" for="bw-select">Bowling Squad</label>' +
          '<select id="bw-select" class="cm-select">' + options + '</select></div>' +
          noBowlerWarning +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="bw-confirm" class="btn btn-primary" style="flex:1;" disabled>Confirm Bowler</button>' +
          '  <button type="button" id="bw-cancel" class="btn btn-secondary">Close</button>' +
          '</div>',
        function (modal) {
          var sel = modal.querySelector('#bw-select');
          var confirmBtn = modal.querySelector('#bw-confirm');
          sel.addEventListener('change', function () {
            confirmBtn.disabled = !sel.value;
          });
          modal.querySelector('#bw-cancel').addEventListener('click', closeModal);
          confirmBtn.addEventListener('click', function () {
            if (!sel.value) return;
            state = Engine.changeBowler(state, sel.value);
            closeModal();
            persistAndRender();
          });
        }
      );
    }

    function openSecondInningsModal() {
      var firstInn = state.innings[0];
      var batSquad = getTeamPlayers(firstInn.bowlingTeam);
      var bowlSquad = getTeamPlayers(firstInn.battingTeam);

      var batOpts1 = '<option value="">-- Select Opening Striker --</option>' +
        batSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');
      var batOpts2 = '<option value="">-- Select Non-Striker --</option>' +
        batSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');
      var bowlOpts = '<option value="">-- Select Opening Bowler --</option>' +
        bowlSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:8px;">Start 2nd Innings · Target ' + state.target + '</h3>' +
          '<p class="section-description" style="margin-bottom:14px;">Select opening batters for <strong>' + escapeHtml(firstInn.bowlingTeam) + '</strong> and opening bowler for <strong>' + escapeHtml(firstInn.battingTeam) + '</strong>.</p>' +
          '<div class="cm-form-grid">' +
          '  <div class="cm-field"><label class="cm-label" for="i2-s1">Opening Striker</label><select id="i2-s1" class="cm-select">' + batOpts1 + '</select></div>' +
          '  <div class="cm-field"><label class="cm-label" for="i2-s2">Opening Non-Striker</label><select id="i2-s2" class="cm-select">' + batOpts2 + '</select></div>' +
          '  <div class="cm-field full"><label class="cm-label" for="i2-bw">Opening Bowler</label><select id="i2-bw" class="cm-select">' + bowlOpts + '</select></div>' +
          '</div>' +
          '<div id="i2-err" class="cm-error-box is-hidden" style="margin-top:10px;"></div>' +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="i2-confirm" class="btn btn-primary" style="flex:1;" disabled>Confirm &amp; Start 2nd Innings</button>' +
          '  <button type="button" id="i2-cancel" class="btn btn-secondary">Cancel</button>' +
          '</div>',
        function (modal) {
          var s1 = modal.querySelector('#i2-s1');
          var s2 = modal.querySelector('#i2-s2');
          var bw = modal.querySelector('#i2-bw');
          var btn = modal.querySelector('#i2-confirm');
          var errBox = modal.querySelector('#i2-err');

          function syncValidation() {
            var same = s1.value && s2.value && s1.value === s2.value;
            if (same) {
              errBox.textContent = 'Striker and Non-Striker cannot be the same player.';
              errBox.classList.remove('is-hidden');
            } else {
              errBox.classList.add('is-hidden');
            }
            btn.disabled = !(s1.value && s2.value && bw.value && !same);
          }

          s1.addEventListener('change', syncValidation);
          s2.addEventListener('change', syncValidation);
          bw.addEventListener('change', syncValidation);

          modal.querySelector('#i2-cancel').addEventListener('click', closeModal);
          btn.addEventListener('click', function () {
            if (btn.disabled) return;
            state = Engine.startSecondInnings(state, s1.value, s2.value, bw.value);
            closeModal();
            persistAndRender();
          });
        }
      );
    }

    function renderOverCard(ov, isCurrent, bpo) {
      var balls = ov.balls || [];
      var ballsHtml = balls.length > 0
        ? balls.map(function (b, idx) {
            var cls = b.label.indexOf('W') === 0 && b.label !== 'WD'
              ? 'sc-ball-chip wicket'
              : (b.label === '4' || b.label === '6')
              ? 'sc-ball-chip boundary'
              : 'sc-ball-chip';
            return (
              '<div class="over-ball-item">' +
              '  <span class="over-ball-num">Ball ' + (idx + 1) + '</span>' +
              '  <span class="' + cls + '">' + escapeHtml(b.label) + '</span>' +
              '  <span class="over-ball-desc">' + escapeHtml(b.text || (b.runs + ' runs')) + '</span>' +
              '</div>'
            );
          }).join('')
        : '<div style="font-size:12.5px; color:var(--text-muted);">No deliveries bowled in this over yet.</div>';

      return (
        '<div class="over-summary-card ' + (isCurrent ? 'current' : '') + '">' +
        '  <div class="over-summary-head">' +
        '    <div>' +
        '      <strong>Over ' + escapeHtml(ov.overNumber) + (isCurrent ? ' (Current Over)' : '') + '</strong>' +
        '      <span style="color:var(--text-secondary); margin-left:8px;">Bowler: <strong style="color:var(--text-main);">' + escapeHtml(ov.bowlerName || '-') + '</strong></span>' +
        (ov.isMaiden ? ' <span class="demo-badge">MAIDEN</span>' : '') +
        '    </div>' +
        '    <div style="font-size:13px; color:var(--text-secondary);">' +
        '      Over Total: <strong style="color:var(--accent-emerald);">' + ov.runs + ' runs</strong> · Wkts: <strong>' + ov.wickets + '</strong> · Extras: <strong>' + ov.extras + '</strong>' +
        '    </div>' +
        '  </div>' +
        '  <div class="over-balls-list">' + ballsHtml + '</div>' +
        '</div>'
      );
    }

    function renderScorecardTab(inn) {
      var bpo = Engine.getBallsPerOver(state);

      if (activeTab === 'batting') {
        var bRows = Object.keys(inn.batters).map(function (name) {
          var b = inn.batters[name];
          var isOnCrease = !b.out && (name === inn.striker || name === inn.nonStriker);
          return (
            '<tr>' +
            '<td><strong>' + escapeHtml(b.name) + (name === inn.striker ? ' *' : '') + '</strong>' +
            '<div style="font-size:11.5px; color:' + (isOnCrease ? 'var(--accent-emerald)' : 'var(--text-muted)') + ';">' + escapeHtml(b.dismissalText) + '</div></td>' +
            '<td><strong>' + b.runs + '</strong></td>' +
            '<td>' + b.balls + '</td>' +
            '<td>' + b.fours + '</td>' +
            '<td>' + b.sixes + '</td>' +
            '<td>' + Engine.calcStrikeRate(b.runs, b.balls) + '</td>' +
            '</tr>'
          );
        }).join('');
        return (
          '<div class="table-responsive"><table class="sc-table"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead>' +
          '<tbody>' + (bRows || '<tr><td colspan="6" class="placeholder-text">No batting records yet.</td></tr>') + '</tbody></table></div>'
        );
      }

      if (activeTab === 'bowling') {
        var bwRows = Object.keys(inn.bowlers).map(function (name) {
          var bw = inn.bowlers[name];
          return (
            '<tr>' +
            '<td><strong>' + escapeHtml(bw.name) + (name === inn.currentBowler ? ' *' : '') + '</strong></td>' +
            '<td>' + Engine.formatOvers(bw.balls, bpo) + '</td>' +
            '<td>' + bw.maidens + '</td>' +
            '<td>' + bw.runs + '</td>' +
            '<td><strong>' + bw.wickets + '</strong></td>' +
            '<td>' + Engine.calcEconomy(bw.runs, bw.balls, bpo) + '</td>' +
            '<td>' + (bw.wides || 0) + '</td>' +
            '<td>' + (bw.noBalls || 0) + '</td>' +
            '</tr>'
          );
        }).join('');
        return (
          '<div class="table-responsive"><table class="sc-table"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>ECON</th><th>WD</th><th>NB</th></tr></thead>' +
          '<tbody>' + (bwRows || '<tr><td colspan="8" class="placeholder-text">No bowling records yet.</td></tr>') + '</tbody></table></div>'
        );
      }

      if (activeTab === 'overs') {
        var cards = [];
        if (state.status === 'LIVE' && !inn.needsOpeningSelection) {
          cards.push(renderOverCard({
            overNumber: Math.floor(inn.legalBalls / bpo) + 1,
            bowlerName: inn.currentBowler,
            runs: inn.currentOverRuns || 0,
            wickets: inn.currentOverWickets || 0,
            extras: inn.currentOverExtras || 0,
            balls: inn.currentOverDeliveries || [],
          }, true, bpo));
        }
        var completed = (inn.overSummaries || []).slice().reverse();
        completed.forEach(function (ov) {
          cards.push(renderOverCard(ov, false, bpo));
        });
        return cards.length > 0
          ? '<div class="cm-stack" style="gap:12px;">' + cards.join('') + '</div>'
          : '<p class="placeholder-text">No overs bowled yet.</p>';
      }

      if (activeTab === 'extras') {
        var ex = inn.extras;
        var totalEx = ex.wides + ex.noBalls + ex.byes + ex.legByes + ex.penalty;
        var fowHtml = inn.fallOfWickets.length > 0
          ? inn.fallOfWickets.map(function (f) {
              return '<span class="sc-fow-pill">' + f.wicketNumber + '-' + f.score + ' (' + escapeHtml(f.batterName) + ', ' + f.over + ')</span>';
            }).join('')
          : '<span class="placeholder-text">No wickets fallen yet.</span>';

        return (
          '<div style="display:flex; flex-direction:column; gap:14px;">' +
          '<div class="sc-extras-summary">Total Extras: <strong>' + totalEx + '</strong> (Wd ' + ex.wides + ', NB ' + ex.noBalls + ', B ' + ex.byes + ', LB ' + ex.legByes + ', Pen ' + ex.penalty + ')</div>' +
          '<div><div style="font-size:13px; font-weight:700; margin-bottom:8px;">Fall of Wickets</div><div style="display:flex; flex-wrap:wrap; gap:8px;">' + fowHtml + '</div></div>' +
          '</div>'
        );
      }

      var commHtml = inn.commentary.length > 0
        ? inn.commentary.slice(0, 30).map(function (c) {
            return (
              '<div class="sc-comm-row">' +
              '<span class="sc-comm-over">' + escapeHtml(c.over) + '</span>' +
              '<span class="sc-ball-chip">' + escapeHtml(c.ballLabel) + '</span>' +
              '<span style="flex:1;">' + escapeHtml(c.text) + '</span>' +
              '<strong style="color:var(--text-secondary);">' + escapeHtml(c.score) + '</strong>' +
              '</div>'
            );
          }).join('')
        : '<p class="placeholder-text">No deliveries recorded yet.</p>';
      return '<div class="sc-comm-list">' + commHtml + '</div>';
    }

    function openShareBigScreenModal() {
      var isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
      var fallbackPath = '/screen/' + encodeURIComponent(match.id);
      var initialUrl = isHttp ? window.location.origin + fallbackPath : 'http://<YOUR-WIFI-IP>:3000' + fallbackPath;

      function renderShareContent(publicUrl, lanHint) {
        var qrHtml = window.ScoreBoardQR
          ? window.ScoreBoardQR.renderQrSvg(publicUrl, 176)
          : '';
        var waText =
          'Watch Live Scoreboard: ' +
          match.teamA.name +
          ' vs ' +
          match.teamB.name +
          '\n' +
          publicUrl;

        openModal(
          '<h3 class="cm-card-title" style="margin-bottom:8px;">Share Public Big Screen</h3>' +
            (!isHttp
              ? '<div class="cm-error-box" style="background:rgba(245,158,11,0.12); border-color:rgba(245,158,11,0.35); color:#fde68a;">' +
                '<strong>Same-Device Note:</strong> To share live on Wi-Fi across phones/TVs, run <code>node server.js</code> and open <code>http://localhost:3000</code>.' +
                '</div>'
              : '<p class="section-description" style="margin-bottom:12px;">Spectators on the same Wi-Fi see live read-only updates &amp; commentary automatically.' +
                (lanHint ? ' ' + escapeHtml(lanHint) : '') +
                '</p>') +
            '<div style="display:flex; justify-content:center; margin:14px 0;">' +
            qrHtml +
            '</div>' +
            '<div class="cm-field" style="margin-bottom:14px;">' +
            '  <label class="cm-label" for="sh-public-url">Public Read-Only Viewing Link</label>' +
            '  <input type="text" id="sh-public-url" class="cm-input" readonly value="' +
            escapeHtml(publicUrl) +
            '" />' +
            '</div>' +
            '<div style="display:flex; gap:10px; flex-wrap:wrap;">' +
            '  <button type="button" id="sh-copy-link" class="btn btn-primary" style="flex:1;">Copy Link</button>' +
            '  <a id="sh-wa-link" href="https://wa.me/?text=' +
            encodeURIComponent(waText) +
            '" target="_blank" rel="noopener" class="btn btn-secondary" style="flex:1;">WhatsApp Share</a>' +
            '</div>' +
            '<button type="button" id="sh-close" class="btn btn-secondary" style="width:100%; margin-top:10px;">Close</button>',
          function (modal) {
            modal.querySelector('#sh-close').addEventListener('click', closeModal);
            modal.querySelector('#sh-copy-link').addEventListener('click', function () {
              var inp = modal.querySelector('#sh-public-url');
              if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(inp.value).then(function () {
                  modal.querySelector('#sh-copy-link').textContent = 'Copied!';
                });
              } else {
                inp.select();
                document.execCommand('copy');
                modal.querySelector('#sh-copy-link').textContent = 'Copied!';
              }
            });
          }
        );
      }

      if (isHttp && typeof fetch !== 'undefined') {
        fetch('/api/server-info')
          .then(function (r) { return r.json(); })
          .then(function (info) {
            var host = info && info.lanIp ? info.lanIp + ':' + info.port : window.location.host;
            var wifiUrl = window.location.protocol + '//' + host + fallbackPath;
            renderShareContent(wifiUrl, 'Wi-Fi URL ready for spectators.');
          })
          .catch(function () {
            renderShareContent(initialUrl, '');
          });
      } else {
        renderShareContent(initialUrl, '');
      }
    }

    function renderOpeningSelectionCard(inn) {
      var batSquad = getTeamPlayers(inn.battingTeam);
      var bowlSquad = getTeamPlayers(inn.bowlingTeam);

      var s1Opts = '<option value="">-- Select Opening Striker --</option>' +
        batSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');
      var s2Opts = '<option value="">-- Select Opening Non-Striker --</option>' +
        batSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');
      var bwOpts = '<option value="">-- Select Opening Bowler --</option>' +
        bowlSquad.map(function (p) { return '<option value="' + escapeHtml(p) + '">' + escapeHtml(p) + '</option>'; }).join('');

      return (
        '<section class="cm-card" style="border-color:var(--accent-emerald-border);" aria-label="Opening Players Selection">' +
        '  <div class="cm-card-header">' +
        '    <h3 class="cm-card-title">Step 2 &amp; 3: Select Opening Batters &amp; Opening Bowler</h3>' +
        '    <span class="demo-badge">Innings ' + (state.currentInningsIndex + 1) + '</span>' +
        '  </div>' +
        '  <p class="section-description" style="margin-bottom:16px;">' + escapeHtml(match.tossResult || '') + ' Select players manually before recording the first delivery.</p>' +
        '  <div class="cm-form-grid">' +
        '    <div class="cm-field">' +
        '      <label class="cm-label" for="op-striker">Opening Striker (' + escapeHtml(inn.battingTeam) + ')</label>' +
        '      <select id="op-striker" class="cm-select">' + s1Opts + '</select>' +
        '    </div>' +
        '    <div class="cm-field">' +
        '      <label class="cm-label" for="op-nonstriker">Opening Non-Striker (' + escapeHtml(inn.battingTeam) + ')</label>' +
        '      <select id="op-nonstriker" class="cm-select">' + s2Opts + '</select>' +
        '    </div>' +
        '    <div class="cm-field full">' +
        '      <label class="cm-label" for="op-bowler">Opening Bowler (' + escapeHtml(inn.bowlingTeam) + ')</label>' +
        '      <select id="op-bowler" class="cm-select">' + bwOpts + '</select>' +
        '    </div>' +
        '  </div>' +
        '  <div id="op-preview" class="cm-toss-preview is-hidden"></div>' +
        '  <div id="op-err" class="cm-error-box is-hidden" style="margin-top:12px;"></div>' +
        '  <div style="margin-top:18px; display:flex; justify-content:flex-end;">' +
        '    <button type="button" id="op-confirm-btn" class="btn btn-primary" disabled>Confirm Opening Players &amp; Start Scoring</button>' +
        '  </div>' +
        '</section>'
      );
    }

    function render() {
      var inn = state.innings[state.currentInningsIndex];
      var bpo = Engine.getBallsPerOver(state);
      var summary = Engine.getLiveSummary(state);
      var needsOpening = Boolean(inn.needsOpeningSelection || !inn.striker || !inn.nonStriker || !inn.currentBowler);
      var canScore = Engine.canScoreDelivery(state);

      var recentHtml = summary.recentBalls.length > 0
        ? summary.recentBalls.map(function (b) {
            var cls = b.indexOf('W') === 0 && b !== 'WD' ? 'sc-ball-chip wicket' : (b === '4' || b === '6') ? 'sc-ball-chip boundary' : 'sc-ball-chip';
            return '<span class="' + cls + '">' + escapeHtml(b) + '</span>';
          }).join('')
        : '<span style="font-size:12.5px; color:var(--text-muted);">No balls bowled yet</span>';

      var chaseBanner = '';
      if (state.status === 'INNINGS BREAK') {
        chaseBanner =
          '<div class="sc-status-banner">' +
          '<span><strong>Innings Break</strong> · Target for ' + escapeHtml(inn.bowlingTeam) + ': <strong>' + state.target + '</strong></span>' +
          '<button type="button" id="sc-btn-start-2nd" class="btn btn-primary">Start 2nd Innings</button>' +
          '</div>';
      } else if (state.status === 'COMPLETED') {
        var mSum = Engine.getMatchSummary ? Engine.getMatchSummary(state) : null;
        var allPlayers = (match.teamA.players || []).concat(match.teamB.players || []);
        var potmOpts = '<option value="">-- Select Player of the Match --</option>' +
          allPlayers.map(function (p) {
            var sel = state.playerOfTheMatch === p ? ' selected' : '';
            return '<option value="' + escapeHtml(p) + '"' + sel + '>' + escapeHtml(p) + '</option>';
          }).join('');

        chaseBanner =
          '<div class="sc-status-banner completed" style="flex-direction:column; align-items:stretch;">' +
          '  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
          '    <div><strong>Match Completed:</strong> ' + escapeHtml(state.resultText) + '</div>' +
          '    <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">' +
          '      <label for="sc-potm" style="font-size:12.5px;">Player of the Match:</label>' +
          '      <select id="sc-potm" class="cm-select" style="width:auto; min-width:190px; height:36px;">' + potmOpts + '</select>' +
          '    </div>' +
          '  </div>' +
          (mSum
            ? '<div class="sc-chase-strip" style="margin-top:4px;">' +
              '  <span>1st Inn: <strong>' + escapeHtml(mSum.firstInningsScore) + '</strong></span>' +
              '  <span>2nd Inn: <strong>' + escapeHtml(mSum.secondInningsScore) + '</strong></span>' +
              (mSum.bestBatter ? '<span>Best Batter: <strong>' + escapeHtml(mSum.bestBatter.name) + ' (' + mSum.bestBatter.runs + '/' + mSum.bestBatter.balls + ')</strong></span>' : '') +
              (mSum.bestBowler ? '<span>Best Bowler: <strong>' + escapeHtml(mSum.bestBowler.name) + ' (' + mSum.bestBowler.wickets + '/' + mSum.bestBowler.runs + ')</strong></span>' : '') +
              '</div>'
            : '') +
          '  <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:6px;">' +
          (match.tournamentId
            ? '    <button type="button" id="sc-next-tour-match" class="btn btn-primary" style="padding:7px 14px; font-size:12.5px;">+ Start Next Tournament Match</button>' +
              '    <button type="button" id="sc-tour-standings" class="btn btn-secondary" style="padding:7px 12px; font-size:12.5px;">Tournament Points Table</button>'
            : '') +
          '    <button type="button" id="sc-download-pdf" class="btn ' + (match.tournamentId ? 'btn-secondary' : 'btn-primary') + '" style="padding:7px 12px; font-size:12.5px;">Download PDF Scorecard</button>' +
          '    <button type="button" id="sc-share-pdf" class="btn btn-secondary" style="padding:7px 12px; font-size:12.5px;">Share PDF (WhatsApp / Bluetooth)</button>' +
          '  </div>' +
          '</div>';
      } else if (state.currentInningsIndex === 1 && summary.runsRequired != null) {
        chaseBanner =
          '<div class="sc-chase-strip">' +
          '<span>Target: <strong>' + summary.target + '</strong></span>' +
          '<span>Need: <strong>' + summary.runsRequired + '</strong> runs</span>' +
          '<span>Balls Left: <strong>' + summary.ballsRemaining + '</strong></span>' +
          '<span>RRR: <strong>' + summary.rrr + '</strong></span>' +
          '<span>Wickets Left: <strong>' + summary.wicketsRemaining + '</strong></span>' +
          '</div>';
      } else {
        chaseBanner =
          '<div class="sc-chase-strip">' +
          '<span>1st Innings</span>' +
          '<span>Projected Score: <strong>' + summary.projectedScore + '</strong></span>' +
          '<span>Balls Left: <strong>' + summary.ballsRemaining + '</strong></span>' +
          '<span>Wickets Left: <strong>' + summary.wicketsRemaining + '</strong></span>' +
          '<span>Extras: <strong>' + summary.totalExtras + '</strong></span>' +
          '</div>';
      }

      var strikerObj = summary.striker || { name: inn.striker || 'Not Selected', runs: 0, balls: 0 };
      var nonStrikerObj = summary.nonStriker || { name: inn.nonStriker || 'Not Selected', runs: 0, balls: 0 };
      var bowlerObj = summary.bowler || { name: inn.currentBowler || 'Not Selected', balls: 0, runs: 0, wickets: 0 };

      var lockBanner = '';
      if (state.status === 'LIVE' && !needsOpening) {
        if (inn.needsNextBatter) {
          lockBanner =
            '<div class="sc-status-banner" style="margin-bottom:14px; background:rgba(239,68,68,0.12); border-color:rgba(239,68,68,0.38); color:#fca5a5;">' +
            '  <span><strong>Wicket Fallen!</strong> Scoring paused until next batter is selected.</span>' +
            '  <button type="button" id="sc-banner-batter" class="btn btn-primary" style="padding:6px 12px; font-size:12.5px;">Select Next Batter</button>' +
            '</div>';
        } else if (inn.needsNewBowler) {
          lockBanner =
            '<div class="sc-status-banner" style="margin-bottom:14px; background:rgba(245,158,11,0.12); border-color:rgba(245,158,11,0.38); color:#fde68a;">' +
            '  <span><strong>Over Completed!</strong> Select the next bowler to start Over ' + (Math.floor(inn.legalBalls / bpo) + 1) + '.</span>' +
            '  <button type="button" id="sc-banner-bowler" class="btn btn-primary" style="padding:6px 12px; font-size:12.5px;">Select Next Bowler</button>' +
            '</div>';
        }
      }

      var disabledAttr = canScore ? '' : ' disabled style="opacity:0.45; cursor:not-allowed;"';

      var controlsSection = '';
      if (state.status === 'LIVE') {
        if (needsOpening && inn.legalBalls === 0 && !inn.needsNextBatter && !inn.needsNewBowler) {
          controlsSection = renderOpeningSelectionCard(inn);
        } else {
          controlsSection =
            '<section class="cm-card" aria-label="Scoring Controls">' +
            '  <div class="cm-card-header">' +
            '    <h3 class="cm-card-title">Ball-by-Ball Scoring · Over ' + (Math.floor(inn.legalBalls / bpo) + 1) + '</h3>' +
            '    <div style="display:flex; gap:8px; flex-wrap:wrap;">' +
            '      <button type="button" id="sc-swap-strike" class="btn btn-secondary" style="padding:6px 12px; font-size:12.5px;"' + disabledAttr + '>Swap Strike</button>' +
            '      <button type="button" id="sc-change-bowler" class="btn btn-secondary" style="padding:6px 12px; font-size:12.5px;">' + (inn.needsNewBowler ? 'Select Next Bowler *' : 'Change Bowler') + '</button>' +
            '    </div>' +
            '  </div>' +
            lockBanner +
            '  <div class="sc-runs-grid">' +
            [0, 1, 2, 3, 4, 5, 6].map(function (r) {
              var cls = r === 4 || r === 6 ? 'sc-run-btn boundary' : 'sc-run-btn';
              return '<button type="button" class="' + cls + '" data-score-runs="' + r + '"' + disabledAttr + '>' + r + '</button>';
            }).join('') +
            '  </div>' +
            '  <div class="sc-extras-grid">' +
            '    <button type="button" class="btn btn-secondary sc-extra-btn" data-extra="wide"' + disabledAttr + '>Wide</button>' +
            '    <button type="button" class="btn btn-secondary sc-extra-btn" data-extra="noBall"' + disabledAttr + '>No Ball</button>' +
            '    <button type="button" class="btn btn-secondary sc-extra-btn" data-extra="bye"' + disabledAttr + '>Bye</button>' +
            '    <button type="button" class="btn btn-secondary sc-extra-btn" data-extra="legBye"' + disabledAttr + '>Leg Bye</button>' +
            '    <button type="button" class="btn btn-secondary sc-extra-btn" data-extra="penalty"' + disabledAttr + '>Penalty</button>' +
            '    <button type="button" id="sc-btn-wicket" class="btn sc-wicket-btn"' + disabledAttr + '>Wicket</button>' +
            '    <button type="button" id="sc-btn-runout" class="btn sc-wicket-btn"' + disabledAttr + '>Run Out</button>' +
            '    <button type="button" id="sc-btn-retire" class="btn btn-secondary"' + disabledAttr + '>Retire Batter</button>' +
            '  </div>' +
            '  <div class="sc-manage-row">' +
            '    <button type="button" id="sc-btn-undo" class="btn btn-secondary">Undo Last Ball</button>' +
            '    <button type="button" id="sc-btn-correct" class="btn btn-secondary">Correct Last Ball</button>' +
            '    <button type="button" id="sc-btn-end-over" class="btn btn-secondary"' + disabledAttr + '>End Over</button>' +
            '    <button type="button" id="sc-btn-end-innings" class="btn btn-secondary">End Innings</button>' +
            '  </div>' +
            '</section>';
        }
      }

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">' +
        '    <div>' +
        '      <span class="demo-badge">' + escapeHtml(state.status) + ' · ' + escapeHtml(match.format) + '</span>' +
        '      <h2 class="section-heading" style="margin-top:6px;">' + escapeHtml(match.teamA.name) + ' vs ' + escapeHtml(match.teamB.name) + '</h2>' +
        '      <p class="section-description">' + escapeHtml(match.title) + ' · ' + escapeHtml(match.venue) + '</p>' +
        '    </div>' +
        '    <div style="display:flex; flex-wrap:wrap; gap:10px;">' +
        '      <button type="button" id="sc-open-bigscreen" class="btn btn-primary">Open Big Screen Scoreboard</button>' +
        '      <button type="button" id="sc-share-bigscreen" class="btn btn-secondary">Share Big Screen</button>' +
        '      <button type="button" id="sc-back-dash" class="btn btn-secondary">Back to Dashboard</button>' +
        '    </div>' +
        '  </div>' +

        '  <section class="led-scoreboard" aria-label="Live LED Scoreboard">' +
        '    <div class="led-main-row">' +
        '      <div>' +
        '        <div class="led-team-label">' + escapeHtml(summary.battingTeam) + ' <span style="color:var(--text-muted); font-weight:500;">vs ' + escapeHtml(summary.bowlingTeam) + '</span></div>' +
        '        <div class="led-score-big">' + summary.runs + '/' + summary.wickets + ' <span class="led-overs">(' + summary.oversText + ' / ' + summary.oversLimit + ' ov)</span></div>' +
        '      </div>' +
        '      <div class="led-rates">' +
        '        <div class="led-rate-box"><span>CRR</span><strong>' + summary.crr + '</strong></div>' +
        (state.currentInningsIndex === 1
          ? '<div class="led-rate-box"><span>RRR</span><strong>' + summary.rrr + '</strong></div>'
          : '<div class="led-rate-box"><span>PROJ</span><strong>' + summary.projectedScore + '</strong></div>') +
        '      </div>' +
        '    </div>' +
        chaseBanner +
        '    <div class="led-players-grid">' +
        '      <div class="led-player-box"><span>Striker *</span><strong>' + escapeHtml(strikerObj.name) + ' (' + strikerObj.runs + ' off ' + strikerObj.balls + ')</strong></div>' +
        '      <div class="led-player-box"><span>Non-Striker</span><strong>' + escapeHtml(nonStrikerObj.name) + ' (' + nonStrikerObj.runs + ' off ' + nonStrikerObj.balls + ')</strong></div>' +
        '      <div class="led-player-box"><span>Bowler</span><strong>' + escapeHtml(bowlerObj.name) + ' (' + Engine.formatOvers(bowlerObj.balls, bpo) + ' - ' + bowlerObj.runs + ' - ' + bowlerObj.wickets + ')</strong></div>' +
        '      <div class="led-player-box"><span>Partnership (' + escapeHtml(summary.partnership.batter1 || inn.striker || '-') + ' &amp; ' + escapeHtml(summary.partnership.batter2 || inn.nonStriker || '-') + ')</span><strong>' + summary.partnership.runs + ' (' + summary.partnership.balls + ')</strong></div>' +
        '    </div>' +
        '    <div class="led-recent-row"><span style="font-size:12px; color:var(--text-muted); font-weight:600;">RECENT:</span> ' + recentHtml + '</div>' +
        '  </section>' +

        controlsSection +

        '  <section class="cm-card" aria-label="Live Scorecard">' +
        '    <div class="sc-tabs">' +
        ['overs', 'batting', 'bowling', 'extras', 'commentary'].map(function (tab) {
          var labels = { overs: 'Over-by-Over Summary', batting: 'Batting Scorecard', bowling: 'Bowling Figures', extras: 'Extras & FOW', commentary: 'Commentary' };
          return '<button type="button" class="sc-tab-btn ' + (activeTab === tab ? 'active' : '') + '" data-tab="' + tab + '">' + labels[tab] + '</button>';
        }).join('') +
        '    </div>' +
        '    <div>' + renderScorecardTab(inn) + '</div>' +
        '  </section>' +
        '</div>';

      // Wire Opening Players Selection Card if visible
      var opConfirm = container.querySelector('#op-confirm-btn');
      if (opConfirm) {
        var opS1 = container.querySelector('#op-striker');
        var opS2 = container.querySelector('#op-nonstriker');
        var opBw = container.querySelector('#op-bowler');
        var opPrev = container.querySelector('#op-preview');
        var opErr = container.querySelector('#op-err');

        function validateOpening() {
          var same = opS1.value && opS2.value && opS1.value === opS2.value;
          if (same) {
            opErr.textContent = 'Opening Striker and Non-Striker cannot be the same player.';
            opErr.classList.remove('is-hidden');
          } else {
            opErr.classList.add('is-hidden');
          }
          var ready = Boolean(opS1.value && opS2.value && opBw.value && !same);
          opConfirm.disabled = !ready;
          if (ready) {
            opPrev.textContent = 'Striker: ' + opS1.value + '  |  Non-Striker: ' + opS2.value + '  |  Opening Bowler: ' + opBw.value;
            opPrev.classList.remove('is-hidden');
          } else {
            opPrev.classList.add('is-hidden');
          }
        }

        opS1.addEventListener('change', validateOpening);
        opS2.addEventListener('change', validateOpening);
        opBw.addEventListener('change', validateOpening);
        opConfirm.addEventListener('click', function () {
          if (opConfirm.disabled) return;
          state = Engine.setOpeningPlayers(state, opS1.value, opS2.value, opBw.value);
          persistAndRender();
        });
      }

      container.querySelector('#sc-open-bigscreen').addEventListener('click', function () {
        var isHttp = window.location.protocol === 'http:' || window.location.protocol === 'https:';
        var url = isHttp ? '/screen/' + encodeURIComponent(match.id) : 'bigscreen.html?matchId=' + encodeURIComponent(match.id);
        window.open(url, '_blank');
      });

      container.querySelector('#sc-share-bigscreen').addEventListener('click', openShareBigScreenModal);

      container.querySelector('#sc-back-dash').addEventListener('click', function () {
        if (callbacks && callbacks.onGoDashboard) callbacks.onGoDashboard();
      });

      container.querySelectorAll('[data-score-runs]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!Engine.canScoreDelivery(state)) return;
          var r = parseInt(btn.getAttribute('data-score-runs'), 10) || 0;
          state = Engine.recordDelivery(state, { type: 'runs', runs: r });
          persistAndRender();
        });
      });

      container.querySelectorAll('[data-extra]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          if (!Engine.canScoreDelivery(state)) return;
          var ex = btn.getAttribute('data-extra');
          var titles = { wide: 'Wide Ball', noBall: 'No Ball', bye: 'Byes', legBye: 'Leg Byes', penalty: 'Penalty Runs' };
          openExtrasModal(ex, titles[ex] || 'Extras');
        });
      });

      var wkBtn = container.querySelector('#sc-btn-wicket');
      if (wkBtn) wkBtn.addEventListener('click', function () { openWicketModal('Bowled'); });

      var roBtn = container.querySelector('#sc-btn-runout');
      if (roBtn) roBtn.addEventListener('click', function () { openWicketModal('Run Out'); });

      var retBtn = container.querySelector('#sc-btn-retire');
      if (retBtn) retBtn.addEventListener('click', openRetireModal);

      var swapBtn = container.querySelector('#sc-swap-strike');
      if (swapBtn) swapBtn.addEventListener('click', function () {
        if (!Engine.canScoreDelivery(state)) return;
        state = Engine.swapStrikeManual(state);
        persistAndRender();
      });

      var chBowlerBtn = container.querySelector('#sc-change-bowler');
      if (chBowlerBtn) chBowlerBtn.addEventListener('click', function () {
        openChangeBowlerModal(Boolean(inn.needsNewBowler));
      });

      var bannerBowlerBtn = container.querySelector('#sc-banner-bowler');
      if (bannerBowlerBtn) bannerBowlerBtn.addEventListener('click', function () {
        openChangeBowlerModal(true);
      });

      var bannerBatterBtn = container.querySelector('#sc-banner-batter');
      if (bannerBatterBtn) bannerBatterBtn.addEventListener('click', openSelectNextBatterModal);

      var undoBtn = container.querySelector('#sc-btn-undo');
      if (undoBtn) undoBtn.addEventListener('click', function () {
        if (!state.history || state.history.length === 0) return;
        if (window.confirm('Undo the last recorded delivery?')) {
          autoModalShownForKey = '';
          state = Engine.undoLastBall(state);
          persistAndRender();
        }
      });

      var correctBtn = container.querySelector('#sc-btn-correct');
      if (correctBtn) correctBtn.addEventListener('click', function () {
        if (!state.history || state.history.length === 0) return;
        if (window.confirm('Remove the last delivery so you can re-enter the corrected ball?')) {
          autoModalShownForKey = '';
          state = Engine.undoLastBall(state);
          persistAndRender();
        }
      });

      var endOverBtn = container.querySelector('#sc-btn-end-over');
      if (endOverBtn) endOverBtn.addEventListener('click', function () {
        state = Engine.endOverManually(state);
        persistAndRender();
      });

      var endInnBtn = container.querySelector('#sc-btn-end-innings');
      if (endInnBtn) endInnBtn.addEventListener('click', function () {
        if (window.confirm('End the current innings now?')) {
          state = Engine.endInningsManually(state);
          persistAndRender();
        }
      });

      var start2ndBtn = container.querySelector('#sc-btn-start-2nd');
      if (start2ndBtn) start2ndBtn.addEventListener('click', openSecondInningsModal);

      var potmEl = container.querySelector('#sc-potm');
      if (potmEl) potmEl.addEventListener('change', function () {
        state.playerOfTheMatch = potmEl.value;
        match.playerOfTheMatch = potmEl.value;
        persistAndRender();
      });

      var nextTourBtn = container.querySelector('#sc-next-tour-match');
      if (nextTourBtn && callbacks && callbacks.onOpenTournament) {
        nextTourBtn.addEventListener('click', function () {
          callbacks.onOpenTournament(match.tournamentId, 3);
        });
      }
      var tourStandBtn = container.querySelector('#sc-tour-standings');
      if (tourStandBtn && callbacks && callbacks.onOpenTournament) {
        tourStandBtn.addEventListener('click', function () {
          callbacks.onOpenTournament(match.tournamentId, 4);
        });
      }

      var dlPdfBtn = container.querySelector('#sc-download-pdf');
      if (dlPdfBtn) dlPdfBtn.addEventListener('click', function () {
        if (window.ScoreBoardPdfExport) window.ScoreBoardPdfExport.downloadScorecardPdf(match, state);
      });

      var shPdfBtn = container.querySelector('#sc-share-pdf');
      if (shPdfBtn) shPdfBtn.addEventListener('click', function () {
        if (window.ScoreBoardPdfExport) {
          window.ScoreBoardPdfExport.shareScorecard(match, state, function (msg) { window.alert(msg); });
        }
      });

      container.querySelectorAll('.sc-tab-btn').forEach(function (tabBtn) {
        tabBtn.addEventListener('click', function () {
          activeTab = tabBtn.getAttribute('data-tab');
          render();
        });
      });

      // Auto-open mandatory selection popup once per state transition
      if (state.status === 'LIVE' && !needsOpening) {
        if (inn.needsNextBatter) {
          var keyB = 'batter-' + state.currentInningsIndex + '-' + inn.wickets + '-' + inn.legalBalls;
          if (autoModalShownForKey !== keyB) {
            autoModalShownForKey = keyB;
            openSelectNextBatterModal();
          }
        } else if (inn.needsNewBowler) {
          var keyW = 'bowler-' + state.currentInningsIndex + '-' + inn.legalBalls + '-' + (inn.overSummaries ? inn.overSummaries.length : 0);
          if (autoModalShownForKey !== keyW) {
            autoModalShownForKey = keyW;
            openChangeBowlerModal(true);
          }
        }
      }
    }

    render();
  }

  window.ScoreBoardScoringUI = {
    renderScoringConsole: renderScoringConsole,
  };
})();

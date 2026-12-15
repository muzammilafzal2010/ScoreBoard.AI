/**
 * ScoreBoard AI — Simple 4-Step Local Tape Ball Match Setup
 * Step 1: Enter Team Names
 * Step 2: Enter Player Names (up to 11, fewer permitted, C & WK)
 * Step 3: Select Overs and Toss
 * Step 4: Start Match -> Opens Live Scoring immediately
 */
(function () {
  'use strict';

  var OVERS_OPTIONS = [5, 6, 8, 10, 12, 15, 20];

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function makeEmptyPlayers(count) {
    var arr = [];
    for (var i = 0; i < count; i++) arr.push('');
    return arr;
  }

  function renderCreateMatch(container, callbacks) {
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !Storage || !Engine) return;

    var savedTeams = Storage.getTeams();
    var currentStep = 1;

    var formState = {
      matchName: '',
      groundName: '',
      teamA: {
        name: '',
        players: makeEmptyPlayers(11),
        captainIndex: 0,
        wkIndex: 1,
      },
      teamB: {
        name: '',
        players: makeEmptyPlayers(11),
        captainIndex: 0,
        wkIndex: 1,
      },
      overs: 8,
      isCustomOvers: false,
      tossWinner: 'teamA',
      tossDecision: 'Bat First',
      wideReball: true,
      noBallReball: true,
      maxOversPerBowler: 0,
      ballsPerOver: 6,
      errors: [],
    };

    function getTeamDisplay(side) {
      var n = formState[side].name.trim();
      return n || (side === 'teamA' ? 'Team A' : 'Team B');
    }

    function getValidPlayers(side) {
      return formState[side].players
        .map(function (p) { return p.trim(); })
        .filter(Boolean);
    }

    function validateStep(step) {
      var errs = [];
      if (step === 1 || step === 4) {
        var a = formState.teamA.name.trim();
        var b = formState.teamB.name.trim();
        if (!a) errs.push('Team A Name is required.');
        if (!b) errs.push('Team B Name is required.');
        if (a && b && a.toLowerCase() === b.toLowerCase()) {
          errs.push('Team A and Team B cannot have the same name.');
        }
      }
      if (step === 2 || step === 4) {
        ['teamA', 'teamB'].forEach(function (side) {
          var list = getValidPlayers(side);
          var label = getTeamDisplay(side);
          if (list.length < 2) {
            errs.push('Enter at least 2 player names for ' + label + '.');
          }
          var seen = {};
          list.forEach(function (p) {
            var key = p.toLowerCase();
            if (seen[key]) {
              errs.push('Duplicate player "' + p + '" in ' + label + '.');
            }
            seen[key] = true;
          });
        });
      }
      if (step === 3 || step === 4) {
        var ov = parseInt(formState.overs, 10);
        if (!ov || ov < 1 || ov > 100) {
          errs.push('Number of Overs must be between 1 and 100.');
        }
      }
      formState.errors = errs;
      return errs.length === 0;
    }

    function startMatchNow() {
      if (!validateStep(4)) {
        draw();
        return;
      }

      var nameA = formState.teamA.name.trim();
      var nameB = formState.teamB.name.trim();
      var playersA = getValidPlayers('teamA');
      var playersB = getValidPlayers('teamB');

      var capA = (formState.teamA.players[formState.teamA.captainIndex] || '').trim() || playersA[0];
      var wkA = (formState.teamA.players[formState.teamA.wkIndex] || '').trim();
      var capB = (formState.teamB.players[formState.teamB.captainIndex] || '').trim() || playersB[0];
      var wkB = (formState.teamB.players[formState.teamB.wkIndex] || '').trim();

      var teamARec = Storage.upsertTeam({
        name: nameA,
        initials: Storage.computeInitials(nameA),
        players: playersA,
        captain: capA,
        location: formState.groundName.trim(),
      });
      var teamBRec = Storage.upsertTeam({
        name: nameB,
        initials: Storage.computeInitials(nameB),
        players: playersB,
        captain: capB,
        location: formState.groundName.trim(),
      });

      var oversNum = parseInt(formState.overs, 10) || 8;
      var tossWinName = formState.tossWinner === 'teamA' ? nameA : nameB;
      var tossText =
        tossWinName +
        ' won the toss and elected to ' +
        (formState.tossDecision === 'Bat First' ? 'bat first.' : 'bowl first.');

      var matchObj = Storage.upsertMatch({
        id: Storage.genId('MATCH'),
        title: formState.matchName.trim() || (nameA + ' vs ' + nameB),
        format: oversNum + ' Overs',
        date: new Date().toISOString().slice(0, 10),
        venue: formState.groundName.trim() || 'Local Ground',
        overs: oversNum,
        playersPerTeam: Math.max(playersA.length, playersB.length),
        teamA: {
          id: teamARec.id,
          name: teamARec.name,
          initials: teamARec.initials,
          players: playersA,
          captain: capA,
          wicketkeeper: wkA,
        },
        teamB: {
          id: teamBRec.id,
          name: teamBRec.name,
          initials: teamBRec.initials,
          players: playersB,
          captain: capB,
          wicketkeeper: wkB,
        },
        tossWinner: tossWinName,
        tossDecision: formState.tossDecision,
        tossResult: tossText,
        rules: {
          wideRuns: 1,
          wideReball: formState.wideReball,
          noBallRuns: 1,
          noBallReball: formState.noBallReball,
          ballsPerOver: parseInt(formState.ballsPerOver, 10) || 6,
          maxOversPerBowler: parseInt(formState.maxOversPerBowler, 10) || 0,
          retiredAllowed: true
        },
        status: 'LIVE',
        createdAt: new Date().toISOString(),
      });

      // Initialize scoring engine immediately
      var initialScoring = Engine.createInitialMatchState(matchObj, { deferSelection: true });
      Storage.saveScoringState(matchObj.id, initialScoring);
      Storage.setActiveMatchId(matchObj.id);

      if (callbacks && callbacks.onMatchCreated) {
        callbacks.onMatchCreated(matchObj);
      }
    }

    function renderStepIndicator() {
      var steps = [
        { num: 1, label: '1. Team Names' },
        { num: 2, label: '2. Player Names' },
        { num: 3, label: '3. Overs & Toss' },
        { num: 4, label: '4. Start Match' },
      ];
      return (
        '<div class="wizard-steps">' +
        steps.map(function (s) {
          var cls = s.num === currentStep ? 'wizard-step active' : s.num < currentStep ? 'wizard-step done' : 'wizard-step';
          return '<button type="button" class="' + cls + '" data-jump-step="' + s.num + '">' + s.label + '</button>';
        }).join('') +
        '</div>'
      );
    }

    function renderPlayerColumn(side, label) {
      var team = formState[side];
      var rows = team.players.map(function (pName, idx) {
        var isCap = team.captainIndex === idx;
        var isWk = team.wkIndex === idx;
        return (
          '<div class="cm-player-row">' +
          '  <span style="font-size:12px; color:var(--text-muted); width:22px;">' + (idx + 1) + '.</span>' +
          '  <input type="text" class="cm-input js-player-input" data-side="' + side + '" data-idx="' + idx + '" value="' + escapeHtml(pName) + '" placeholder="Player ' + (idx + 1) + '" style="height:34px; flex:1;" />' +
          '  <button type="button" class="cm-tag-btn ' + (isCap ? 'active-c' : '') + ' js-set-cap" data-side="' + side + '" data-idx="' + idx + '" title="Captain">C</button>' +
          '  <button type="button" class="cm-tag-btn ' + (isWk ? 'active-wk' : '') + ' js-set-wk" data-side="' + side + '" data-idx="' + idx + '" title="Wicketkeeper">WK</button>' +
          (team.players.length > 2
            ? '<button type="button" class="cm-remove-btn js-rem-player" data-side="' + side + '" data-idx="' + idx + '" aria-label="Remove">&times;</button>'
            : '') +
          '</div>'
        );
      }).join('');

      return (
        '<div class="cm-team-box">' +
        '  <div class="cm-team-box-title"><span>' + escapeHtml(label) + '</span><span>' + getValidPlayers(side).length + ' / ' + team.players.length + '</span></div>' +
        '  <div class="cm-player-list" style="max-height:380px;">' + rows + '</div>' +
        '  <div style="display:flex; gap:12px; flex-wrap:wrap;">' +
        (team.players.length < 11
          ? '<button type="button" class="dropdown-link-btn js-add-slot" data-side="' + side + '">+ Add Player Slot</button>'
          : '') +
        '    <button type="button" class="dropdown-link-btn js-fill-slots" data-side="' + side + '">+ Fill Demo Names</button>' +
        '  </div>' +
        '</div>'
      );
    }

    function draw() {
      var errHtml = formState.errors.length > 0
        ? '<div class="cm-error-box" role="alert"><ul>' + formState.errors.map(function (e) { return '<li>' + escapeHtml(e) + '</li>'; }).join('') + '</ul></div>'
        : '';

      var stepHtml = '';

      if (currentStep === 1) {
        var savedOpts = '<option value="">-- Optional: Load saved team --</option>' +
          savedTeams.map(function (t) {
            return '<option value="' + escapeHtml(t.name) + '">' + escapeHtml(t.name) + '</option>';
          }).join('');

        stepHtml =
          '<div class="cm-card">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 1: Enter Team Names</h2></div>' +
          '  <div class="cm-form-grid">' +
          '    <div class="cm-field"><label class="cm-label" for="sm-teamA">Team A Name *</label><input type="text" id="sm-teamA" class="cm-input" value="' + escapeHtml(formState.teamA.name) + '" placeholder="e.g. Gulshan Strikers" />' +
          (savedTeams.length > 0 ? '<select id="sm-load-A" class="cm-select" style="margin-top:4px; height:34px; font-size:12px;">' + savedOpts + '</select>' : '') +
          '    </div>' +
          '    <div class="cm-field"><label class="cm-label" for="sm-teamB">Team B Name *</label><input type="text" id="sm-teamB" class="cm-input" value="' + escapeHtml(formState.teamB.name) + '" placeholder="e.g. Clifton Warriors" />' +
          (savedTeams.length > 0 ? '<select id="sm-load-B" class="cm-select" style="margin-top:4px; height:34px; font-size:12px;">' + savedOpts + '</select>' : '') +
          '    </div>' +
          '    <div class="cm-field"><label class="cm-label" for="sm-match-name">Match Name (Optional)</label><input type="text" id="sm-match-name" class="cm-input" value="' + escapeHtml(formState.matchName) + '" placeholder="e.g. Night Tape Ball Match" /></div>' +
          '    <div class="cm-field"><label class="cm-label" for="sm-ground">Ground Name (Optional)</label><input type="text" id="sm-ground" class="cm-input" value="' + escapeHtml(formState.groundName) + '" placeholder="e.g. Local Ground" /></div>' +
          '  </div>' +
          '  <div class="wizard-actions"><button type="button" id="sm-next-1" class="btn btn-primary">Next: Player Names &rarr;</button></div>' +
          '</div>';
      } else if (currentStep === 2) {
        stepHtml =
          '<div class="cm-card">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 2: Enter Player Names (11 or Fewer)</h2></div>' +
          '  <p class="section-description" style="margin-bottom:14px;">Enter player names, mark Captain (C) &amp; Wicketkeeper (WK), or remove unused rows for smaller matches.</p>' +
          '  <div class="cm-teams-grid">' +
          renderPlayerColumn('teamA', getTeamDisplay('teamA')) +
          renderPlayerColumn('teamB', getTeamDisplay('teamB')) +
          '  </div>' +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="sm-prev-2" class="btn btn-secondary">&larr; Back</button>' +
          '    <button type="button" id="sm-next-2" class="btn btn-primary">Next: Overs &amp; Toss &rarr;</button>' +
          '  </div>' +
          '</div>';
      } else if (currentStep === 3) {
        var oversBtns = OVERS_OPTIONS.map(function (ov) {
          var active = !formState.isCustomOvers && Number(formState.overs) === ov;
          return '<button type="button" class="overs-pill-btn ' + (active ? 'active' : '') + '" data-ov="' + ov + '">' + ov + ' Overs</button>';
        }).join('') +
          '<button type="button" class="overs-pill-btn ' + (formState.isCustomOvers ? 'active' : '') + '" data-ov="custom">Custom Overs</button>';

        stepHtml =
          '<div class="cm-card">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 3: Select Overs &amp; Toss</h2></div>' +
          '  <div class="cm-label" style="margin-bottom:8px;">Number of Overs</div>' +
          '  <div class="overs-grid">' + oversBtns + '</div>' +
          (formState.isCustomOvers
            ? '<div class="cm-field" style="max-width:220px; margin-top:12px;"><label class="cm-label" for="sm-custom-ov">Enter Overs</label><input type="number" id="sm-custom-ov" class="cm-input" min="1" max="100" value="' + escapeHtml(formState.overs) + '" /></div>'
            : '') +
          '  <div class="cm-form-grid" style="margin-top:20px;">' +
          '    <div class="cm-field"><label class="cm-label" for="sm-toss-win">Toss Won By</label><select id="sm-toss-win" class="cm-select">' +
          '      <option value="teamA"' + (formState.tossWinner === 'teamA' ? ' selected' : '') + '>' + escapeHtml(getTeamDisplay('teamA')) + '</option>' +
          '      <option value="teamB"' + (formState.tossWinner === 'teamB' ? ' selected' : '') + '>' + escapeHtml(getTeamDisplay('teamB')) + '</option>' +
          '    </select></div>' +
          '    <div class="cm-field"><label class="cm-label" for="sm-toss-dec">Decision</label><select id="sm-toss-dec" class="cm-select">' +
          '      <option value="Bat First"' + (formState.tossDecision === 'Bat First' ? ' selected' : '') + '>Batting First</option>' +
          '      <option value="Bowl First"' + (formState.tossDecision === 'Bowl First' ? ' selected' : '') + '>Bowling First</option>' +
          '    </select></div>' +
          '  </div>' +
          '  <details style="margin-top:16px; padding:12px 14px; border-radius:var(--radius-sm); background:var(--bg-input); border:1px solid var(--border-subtle);">' +
          '    <summary style="cursor:pointer; font-size:13px; font-weight:700; color:var(--accent-emerald);">Tape Ball Rules (Optional)</summary>' +
          '    <div class="cm-form-grid" style="margin-top:12px;">' +
          '      <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;"><input type="checkbox" id="sm-wide-reball"' + (formState.wideReball ? ' checked' : '') + ' /> Wide Re-Ball (+1 run &amp; extra ball)</label>' +
          '      <label style="display:flex; align-items:center; gap:8px; font-size:13px; cursor:pointer;"><input type="checkbox" id="sm-nb-reball"' + (formState.noBallReball ? ' checked' : '') + ' /> No-Ball Re-Ball (+1 run &amp; extra ball)</label>' +
          '      <div class="cm-field"><label class="cm-label" for="sm-max-bowler">Max Overs Per Bowler (0 = Unlimited)</label><input type="number" id="sm-max-bowler" class="cm-input" min="0" max="20" value="' + formState.maxOversPerBowler + '" /></div>' +
          '      <div class="cm-field"><label class="cm-label" for="sm-bpo">Balls Per Over</label><input type="number" id="sm-bpo" class="cm-input" min="4" max="8" value="' + formState.ballsPerOver + '" /></div>' +
          '    </div>' +
          '  </details>' +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="sm-prev-3" class="btn btn-secondary">&larr; Back</button>' +
          '    <button type="button" id="sm-next-3" class="btn btn-primary">Review &amp; Start &rarr;</button>' +
          '  </div>' +
          '</div>';
      } else {
        var pA = getValidPlayers('teamA');
        var pB = getValidPlayers('teamB');
        var tossWinName = getTeamDisplay(formState.tossWinner);
        stepHtml =
          '<div class="cm-card" style="border-color:var(--accent-emerald-border);">' +
          '  <div class="cm-card-header"><h2 class="cm-card-title">Step 4: Ready to Start Match</h2><span class="demo-badge">' + formState.overs + ' Overs</span></div>' +
          '  <div class="cm-preview-teams">' +
          '    <strong>' + escapeHtml(getTeamDisplay('teamA')) + ' (' + pA.length + ' players)</strong>' +
          '    <span style="color:var(--text-muted); font-weight:700;">VS</span>' +
          '    <strong>' + escapeHtml(getTeamDisplay('teamB')) + ' (' + pB.length + ' players)</strong>' +
          '  </div>' +
          '  <div class="cm-preview-meta">' +
          '    <div class="cm-preview-row"><span>Match</span><strong>' + escapeHtml(formState.matchName.trim() || (getTeamDisplay('teamA') + ' vs ' + getTeamDisplay('teamB'))) + '</strong></div>' +
          '    <div class="cm-preview-row"><span>Ground</span><strong>' + escapeHtml(formState.groundName.trim() || 'Local Ground') + '</strong></div>' +
          '    <div class="cm-preview-row"><span>Toss</span><strong style="color:var(--accent-emerald);">' + escapeHtml(tossWinName) + ' elected to ' + (formState.tossDecision === 'Bat First' ? 'bat first' : 'bowl first') + '</strong></div>' +
          '  </div>' +
          '  <div class="wizard-actions">' +
          '    <button type="button" id="sm-prev-4" class="btn btn-secondary">&larr; Back</button>' +
          '    <button type="button" id="sm-start-now" class="btn btn-primary">Start Match &amp; Open Scorer</button>' +
          '  </div>' +
          '</div>';
      }

      container.innerHTML =
        '<div class="cm-stack section-fade-in" style="max-width:960px;">' +
        renderStepIndicator() +
        errHtml +
        stepHtml +
        '</div>';

      // Step jump buttons
      container.querySelectorAll('[data-jump-step]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var target = parseInt(btn.getAttribute('data-jump-step'), 10);
          if (target < currentStep || validateStep(currentStep)) {
            formState.errors = [];
            currentStep = target;
            draw();
          } else {
            draw();
          }
        });
      });

      if (currentStep === 1) {
        var inA = container.querySelector('#sm-teamA');
        var inB = container.querySelector('#sm-teamB');
        var inName = container.querySelector('#sm-match-name');
        var inGround = container.querySelector('#sm-ground');
        inA.addEventListener('input', function () { formState.teamA.name = inA.value; });
        inB.addEventListener('input', function () { formState.teamB.name = inB.value; });
        inName.addEventListener('input', function () { formState.matchName = inName.value; });
        inGround.addEventListener('input', function () { formState.groundName = inGround.value; });

        var loadTeamInto = function (selectEl, side, inputEl) {
          if (!selectEl) return;
          selectEl.addEventListener('change', function () {
            var chosen = savedTeams.filter(function (t) { return t.name === selectEl.value; })[0];
            if (!chosen) return;
            formState[side].name = chosen.name;
            inputEl.value = chosen.name;
            var dirPlayers = Storage.getPlayers().filter(function (p) { return p.teamId === chosen.id; }).map(function (p) { return p.name; });
            var srcPlayers = dirPlayers.length > 0 ? dirPlayers : (chosen.players || []);
            if (srcPlayers.length > 0) {
              var slots = makeEmptyPlayers(Math.max(srcPlayers.length, 11)).slice(0, 11);
              srcPlayers.slice(0, 11).forEach(function (pn, idx) { slots[idx] = pn; });
              formState[side].players = slots;
            }
          });
        };
        loadTeamInto(container.querySelector('#sm-load-A'), 'teamA', inA);
        loadTeamInto(container.querySelector('#sm-load-B'), 'teamB', inB);

        container.querySelector('#sm-next-1').addEventListener('click', function () {
          if (validateStep(1)) currentStep = 2;
          draw();
        });
      } else if (currentStep === 2) {
        container.querySelectorAll('.js-player-input').forEach(function (inp) {
          inp.addEventListener('input', function () {
            var side = inp.getAttribute('data-side');
            var idx = parseInt(inp.getAttribute('data-idx'), 10);
            formState[side].players[idx] = inp.value;
          });
        });
        container.querySelectorAll('.js-set-cap').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var side = btn.getAttribute('data-side');
            formState[side].captainIndex = parseInt(btn.getAttribute('data-idx'), 10);
            draw();
          });
        });
        container.querySelectorAll('.js-set-wk').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var side = btn.getAttribute('data-side');
            formState[side].wkIndex = parseInt(btn.getAttribute('data-idx'), 10);
            draw();
          });
        });
        container.querySelectorAll('.js-rem-player').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var side = btn.getAttribute('data-side');
            var idx = parseInt(btn.getAttribute('data-idx'), 10);
            formState[side].players.splice(idx, 1);
            if (formState[side].captainIndex >= formState[side].players.length) formState[side].captainIndex = 0;
            if (formState[side].wkIndex >= formState[side].players.length) formState[side].wkIndex = 0;
            draw();
          });
        });
        container.querySelectorAll('.js-add-slot').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var side = btn.getAttribute('data-side');
            if (formState[side].players.length < 11) {
              formState[side].players.push('');
              draw();
            }
          });
        });
        container.querySelectorAll('.js-fill-slots').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var side = btn.getAttribute('data-side');
            var prefix = side === 'teamA' ? 'Player A' : 'Player B';
            formState[side].players = formState[side].players.map(function (val, idx) {
              return val.trim() ? val : prefix + (idx + 1);
            });
            draw();
          });
        });
        container.querySelector('#sm-prev-2').addEventListener('click', function () {
          formState.errors = [];
          currentStep = 1;
          draw();
        });
        container.querySelector('#sm-next-2').addEventListener('click', function () {
          if (validateStep(2)) currentStep = 3;
          draw();
        });
      } else if (currentStep === 3) {
        container.querySelectorAll('[data-ov]').forEach(function (btn) {
          btn.addEventListener('click', function () {
            var val = btn.getAttribute('data-ov');
            if (val === 'custom') {
              formState.isCustomOvers = true;
            } else {
              formState.isCustomOvers = false;
              formState.overs = parseInt(val, 10);
            }
            draw();
          });
        });
        var customOv = container.querySelector('#sm-custom-ov');
        if (customOv) {
          customOv.addEventListener('input', function () {
            formState.overs = parseInt(customOv.value, 10) || 0;
          });
        }
        container.querySelector('#sm-toss-win').addEventListener('change', function (e) { formState.tossWinner = e.target.value; });
        container.querySelector('#sm-toss-dec').addEventListener('change', function (e) { formState.tossDecision = e.target.value; });
        var wrEl = container.querySelector('#sm-wide-reball');
        if (wrEl) wrEl.addEventListener('change', function () { formState.wideReball = wrEl.checked; });
        var nbrEl = container.querySelector('#sm-nb-reball');
        if (nbrEl) nbrEl.addEventListener('change', function () { formState.noBallReball = nbrEl.checked; });
        var mbEl = container.querySelector('#sm-max-bowler');
        if (mbEl) mbEl.addEventListener('input', function () { formState.maxOversPerBowler = parseInt(mbEl.value, 10) || 0; });
        var bpoEl = container.querySelector('#sm-bpo');
        if (bpoEl) bpoEl.addEventListener('input', function () { formState.ballsPerOver = Math.max(4, Math.min(8, parseInt(bpoEl.value, 10) || 6)); });
        container.querySelector('#sm-prev-3').addEventListener('click', function () {
          formState.errors = [];
          currentStep = 2;
          draw();
        });
        container.querySelector('#sm-next-3').addEventListener('click', function () {
          if (validateStep(3)) currentStep = 4;
          draw();
        });
      } else {
        container.querySelector('#sm-prev-4').addEventListener('click', function () {
          formState.errors = [];
          currentStep = 3;
          draw();
        });
        container.querySelector('#sm-start-now').addEventListener('click', startMatchNow);
      }
    }

    draw();
  }

  window.ScoreBoardCreateMatch = {
    renderCreateMatch: renderCreateMatch,
  };
})();

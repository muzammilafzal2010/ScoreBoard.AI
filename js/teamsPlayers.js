/**
 * ScoreBoard AI — Step 6: Local Tape Ball Teams & Players Management
 */
(function () {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function readImageFile(fileInput, callback) {
    var file = fileInput && fileInput.files && fileInput.files[0];
    if (!file) {
      callback('');
      return;
    }
    if (file.size > 500 * 1024) {
      window.alert('Please choose an image smaller than 500 KB for localStorage compatibility.');
      callback('');
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      callback(typeof reader.result === 'string' ? reader.result : '');
    };
    reader.readAsDataURL(file);
  }

  function openModal(html, onMount) {
    closeModal();
    var backdrop = document.createElement('div');
    backdrop.id = 'tp-modal-backdrop';
    backdrop.className = 'sc-modal-backdrop';
    backdrop.innerHTML = '<div class="sc-modal-card" role="dialog" aria-modal="true">' + html + '</div>';
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
    document.body.appendChild(backdrop);
    if (onMount) onMount(backdrop);
  }

  function closeModal() {
    var el = document.getElementById('tp-modal-backdrop');
    if (el) el.remove();
  }

  // ---------------- TEAMS PAGE ----------------
  function renderTeamsPage(container) {
    var Storage = window.ScoreBoardStorage;
    if (!container || !Storage) return;

    var searchQuery = '';

    function openTeamFormModal(existingTeam) {
      var isEdit = Boolean(existingTeam);
      var logoData = existingTeam ? existingTeam.logoDataUrl || '' : '';

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:14px;">' + (isEdit ? 'Edit Team' : 'Add New Team') + '</h3>' +
          '<div class="cm-form-grid">' +
          '  <div class="cm-field full"><label class="cm-label" for="tm-name">Team Name *</label><input type="text" id="tm-name" class="cm-input" value="' + escapeHtml(existingTeam ? existingTeam.name : '') + '" placeholder="e.g. Gulshan Gladiators" /></div>' +
          '  <div class="cm-field"><label class="cm-label" for="tm-loc">Area / Ground</label><input type="text" id="tm-loc" class="cm-input" value="' + escapeHtml(existingTeam ? existingTeam.location : '') + '" placeholder="e.g. Gulshan-e-Iqbal, Karachi" /></div>' +
          '  <div class="cm-field"><label class="cm-label" for="tm-cap">Team Captain</label><input type="text" id="tm-cap" class="cm-input" value="' + escapeHtml(existingTeam ? existingTeam.captain : '') + '" placeholder="Captain name" /></div>' +
          '  <div class="cm-field full"><label class="cm-label" for="tm-logo">Team Logo (Optional, &lt;500KB)</label><input type="file" id="tm-logo" accept="image/*" class="cm-input" style="padding-top:7px;" /></div>' +
          '</div>' +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="tm-save" class="btn btn-primary" style="flex:1;">' + (isEdit ? 'Save Changes' : 'Create Team') + '</button>' +
          '  <button type="button" id="tm-cancel" class="btn btn-secondary">Cancel</button>' +
          '</div>',
        function (modal) {
          var fileEl = modal.querySelector('#tm-logo');
          fileEl.addEventListener('change', function () {
            readImageFile(fileEl, function (dataUrl) {
              if (dataUrl) logoData = dataUrl;
            });
          });
          modal.querySelector('#tm-cancel').addEventListener('click', closeModal);
          modal.querySelector('#tm-save').addEventListener('click', function () {
            var name = modal.querySelector('#tm-name').value.trim();
            if (!name) {
              window.alert('Team Name is required.');
              return;
            }
            // Prevent duplicate name when creating
            if (!isEdit) {
              var dup = Storage.getTeams().some(function (t) {
                return t.name.toLowerCase() === name.toLowerCase();
              });
              if (dup) {
                window.alert('A team named "' + name + '" already exists.');
                return;
              }
            }
            Storage.upsertTeam({
              id: existingTeam ? existingTeam.id : undefined,
              name: name,
              location: modal.querySelector('#tm-loc').value.trim(),
              captain: modal.querySelector('#tm-cap').value.trim(),
              logoDataUrl: logoData,
              players: existingTeam ? existingTeam.players : [],
            });
            closeModal();
            draw();
          });
        }
      );
    }

    function openTeamDetailsModal(team) {
      var stats = Storage.computeTeamStats(team.name);
      var allPlayers = Storage.getPlayers().filter(function (p) {
        return p.teamId === team.id || (p.teamName && p.teamName.toLowerCase() === team.name.toLowerCase());
      });
      var rosterNames = allPlayers.length > 0
        ? allPlayers.map(function (p) { return p.name + ' (' + p.role + ')'; })
        : (team.players || []);

      var rosterHtml = rosterNames.length > 0
        ? rosterNames.map(function (r, idx) {
            return '<div class="cm-player-row"><span>' + (idx + 1) + '. ' + escapeHtml(r) + '</span></div>';
          }).join('')
        : '<p class="placeholder-text">No registered players in this team yet.</p>';

      openModal(
        '<div style="display:flex; align-items:center; gap:14px; margin-bottom:16px;">' +
          (team.logoDataUrl
            ? '<img src="' + escapeHtml(team.logoDataUrl) + '" alt="' + escapeHtml(team.name) + '" class="tp-avatar-img" />'
            : '<div class="cm-team-initials" style="width:48px; height:48px; font-size:15px;">' + escapeHtml(team.initials) + '</div>') +
          '<div><h3 class="cm-card-title">' + escapeHtml(team.name) + '</h3>' +
          '<p class="section-description">' + escapeHtml(team.location || 'Local Ground') + ' · Captain: ' + escapeHtml(team.captain || 'TBD') + '</p></div>' +
          '</div>' +
          '<div class="tp-stats-mini">' +
          '  <div><span>Matches</span><strong>' + stats.total + '</strong></div>' +
          '  <div><span>Won</span><strong>' + stats.won + '</strong></div>' +
          '  <div><span>Lost</span><strong>' + stats.lost + '</strong></div>' +
          '  <div><span>Win %</span><strong>' + stats.winPct + '</strong></div>' +
          '  <div><span>Players</span><strong>' + rosterNames.length + '</strong></div>' +
          '</div>' +
          '<div style="margin-top:16px;"><div class="cm-label" style="margin-bottom:8px;">Team Squad</div><div class="cm-player-list">' + rosterHtml + '</div></div>' +
          '<div style="margin-top:18px;"><button type="button" id="td-close" class="btn btn-secondary" style="width:100%;">Close</button></div>',
        function (modal) {
          modal.querySelector('#td-close').addEventListener('click', closeModal);
        }
      );
    }

    function draw() {
      var teams = Storage.getTeams().filter(function (t) {
        if (!searchQuery.trim()) return true;
        var q = searchQuery.trim().toLowerCase();
        return t.name.toLowerCase().indexOf(q) !== -1 || (t.location && t.location.toLowerCase().indexOf(q) !== -1);
      });

      var cardsHtml = teams.length > 0
        ? teams.map(function (team) {
            var stats = Storage.computeTeamStats(team.name);
            var playerCount = Math.max(
              (team.players || []).length,
              Storage.getPlayers().filter(function (p) { return p.teamId === team.id; }).length
            );
            return (
              '<article class="cm-card tp-card">' +
              '  <div style="display:flex; align-items:center; gap:12px;">' +
              (team.logoDataUrl
                ? '<img src="' + escapeHtml(team.logoDataUrl) + '" alt="' + escapeHtml(team.name) + '" class="tp-avatar-img" />'
                : '<div class="cm-team-initials" style="width:44px; height:44px;">' + escapeHtml(team.initials) + '</div>') +
              '    <div style="min-width:0; flex:1;">' +
              '      <h3 class="cm-card-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(team.name) + '</h3>' +
              '      <div style="font-size:12.5px; color:var(--text-secondary);">' + escapeHtml(team.location || 'Local Area') + ' · Capt: ' + escapeHtml(team.captain || 'TBD') + '</div>' +
              '    </div>' +
              '  </div>' +
              '  <div class="tp-stats-mini">' +
              '    <div><span>Matches</span><strong>' + stats.total + '</strong></div>' +
              '    <div><span>Won</span><strong>' + stats.won + '</strong></div>' +
              '    <div><span>Win %</span><strong>' + stats.winPct + '</strong></div>' +
              '    <div><span>Players</span><strong>' + playerCount + '</strong></div>' +
              '  </div>' +
              '  <div style="display:flex; gap:8px; flex-wrap:wrap;">' +
              '    <button type="button" class="btn btn-secondary js-view-team" data-id="' + escapeHtml(team.id) + '" style="flex:1; padding:7px 10px; font-size:12.5px;">Details</button>' +
              '    <button type="button" class="btn btn-secondary js-edit-team" data-id="' + escapeHtml(team.id) + '" style="padding:7px 10px; font-size:12.5px;">Edit</button>' +
              '    <button type="button" class="btn btn-secondary js-del-team" data-id="' + escapeHtml(team.id) + '" style="padding:7px 10px; font-size:12.5px; color:#fca5a5;">Delete</button>' +
              '  </div>' +
              '</article>'
            );
          }).join('')
        : '<div class="cm-card" style="text-align:center; grid-column:1/-1;"><p class="placeholder-text">No teams found. Click "+ Add New Team" to register a local Tape Ball team.</p></div>';

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">' +
        '    <input type="search" id="tp-team-search" class="cm-input" style="max-width:320px;" value="' + escapeHtml(searchQuery) + '" placeholder="Filter teams by name or area..." />' +
        '    <button type="button" id="tp-add-team" class="btn btn-primary">+ Add New Team</button>' +
        '  </div>' +
        '  <div class="tp-grid">' + cardsHtml + '</div>' +
        '</div>';

      container.querySelector('#tp-team-search').addEventListener('input', function (e) {
        searchQuery = e.target.value;
        draw();
      });
      container.querySelector('#tp-add-team').addEventListener('click', function () {
        openTeamFormModal(null);
      });

      container.querySelectorAll('.js-view-team').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          var t = Storage.getTeams().filter(function (x) { return x.id === id; })[0];
          if (t) openTeamDetailsModal(t);
        });
      });

      container.querySelectorAll('.js-edit-team').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          var t = Storage.getTeams().filter(function (x) { return x.id === id; })[0];
          if (t) openTeamFormModal(t);
        });
      });

      container.querySelectorAll('.js-del-team').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          if (window.confirm('Delete this team? This will not delete past match records.')) {
            Storage.deleteTeam(id);
            draw();
          }
        });
      });
    }

    draw();
  }

  // ---------------- PLAYERS PAGE ----------------
  function renderPlayersPage(container) {
    var Storage = window.ScoreBoardStorage;
    if (!container || !Storage) return;

    var searchQuery = '';
    var roleFilter = 'All';

    function openPlayerFormModal(existingPlayer) {
      var isEdit = Boolean(existingPlayer);
      var photoData = existingPlayer ? existingPlayer.photoDataUrl || '' : '';
      var teams = Storage.getTeams();
      var teamOpts = '<option value="">-- Unassigned --</option>' +
        teams.map(function (t) {
          var sel = existingPlayer && existingPlayer.teamId === t.id ? ' selected' : '';
          return '<option value="' + escapeHtml(t.id) + '"' + sel + '>' + escapeHtml(t.name) + '</option>';
        }).join('');

      openModal(
        '<h3 class="cm-card-title" style="margin-bottom:14px;">' + (isEdit ? 'Edit Player' : 'Add New Player') + '</h3>' +
          '<div class="cm-form-grid">' +
          '  <div class="cm-field full"><label class="cm-label" for="pl-name">Player Name *</label><input type="text" id="pl-name" class="cm-input" value="' + escapeHtml(existingPlayer ? existingPlayer.name : '') + '" placeholder="e.g. Taimoor Mirza" /></div>' +
          '  <div class="cm-field"><label class="cm-label" for="pl-team">Team</label><select id="pl-team" class="cm-select">' + teamOpts + '</select></div>' +
          '  <div class="cm-field"><label class="cm-label" for="pl-role">Playing Role</label>' +
          '    <select id="pl-role" class="cm-select">' +
          ['Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'].map(function (r) {
            var sel = existingPlayer && existingPlayer.role === r ? ' selected' : '';
            return '<option value="' + r + '"' + sel + '>' + r + '</option>';
          }).join('') +
          '    </select></div>' +
          '  <div class="cm-field full"><label class="cm-label" for="pl-contact">Contact (Optional)</label><input type="text" id="pl-contact" class="cm-input" value="' + escapeHtml(existingPlayer ? existingPlayer.contact : '') + '" placeholder="Phone or note" /></div>' +
          '  <div class="cm-field full"><label class="cm-label" for="pl-photo">Profile Picture (Optional, &lt;500KB)</label><input type="file" id="pl-photo" accept="image/*" class="cm-input" style="padding-top:7px;" /></div>' +
          '</div>' +
          '<div style="display:flex; gap:10px; margin-top:18px;">' +
          '  <button type="button" id="pl-save" class="btn btn-primary" style="flex:1;">' + (isEdit ? 'Save Changes' : 'Add Player') + '</button>' +
          '  <button type="button" id="pl-cancel" class="btn btn-secondary">Cancel</button>' +
          '</div>',
        function (modal) {
          var fileEl = modal.querySelector('#pl-photo');
          fileEl.addEventListener('change', function () {
            readImageFile(fileEl, function (dataUrl) {
              if (dataUrl) photoData = dataUrl;
            });
          });
          modal.querySelector('#pl-cancel').addEventListener('click', closeModal);
          modal.querySelector('#pl-save').addEventListener('click', function () {
            var name = modal.querySelector('#pl-name').value.trim();
            if (!name) {
              window.alert('Player Name is required.');
              return;
            }
            var teamId = modal.querySelector('#pl-team').value;
            var teamObj = teams.filter(function (t) { return t.id === teamId; })[0];
            Storage.upsertPlayer({
              id: existingPlayer ? existingPlayer.id : undefined,
              name: name,
              teamId: teamId,
              teamName: teamObj ? teamObj.name : '',
              role: modal.querySelector('#pl-role').value,
              contact: modal.querySelector('#pl-contact').value.trim(),
              photoDataUrl: photoData,
            });
            closeModal();
            draw();
          });
        }
      );
    }

    function openPlayerProfileModal(player) {
      var st = Storage.computePlayerStats(player.name);
      var initials = Storage.computeInitials(player.name);
      openModal(
        '<div style="display:flex; align-items:center; gap:14px; margin-bottom:16px;">' +
          (player.photoDataUrl
            ? '<img src="' + escapeHtml(player.photoDataUrl) + '" alt="' + escapeHtml(player.name) + '" class="tp-avatar-img" />'
            : '<div class="cm-team-initials" style="width:48px; height:48px; font-size:15px;">' + escapeHtml(initials) + '</div>') +
          '<div><h3 class="cm-card-title">' + escapeHtml(player.name) + '</h3>' +
          '<p class="section-description">' + escapeHtml(player.role) + ' · ' + escapeHtml(player.teamName || 'Free Agent') + '</p></div>' +
          '</div>' +
          '<div class="tp-stats-mini" style="grid-template-columns: repeat(4, minmax(0, 1fr));">' +
          '  <div><span>Matches</span><strong>' + st.matches + '</strong></div>' +
          '  <div><span>Runs</span><strong>' + st.runs + '</strong></div>' +
          '  <div><span>High Score</span><strong>' + st.highestScore + '</strong></div>' +
          '  <div><span>Strike Rate</span><strong>' + st.strikeRate + '</strong></div>' +
          '  <div><span>Wickets</span><strong>' + st.wickets + '</strong></div>' +
          '  <div><span>Best Bowl</span><strong>' + st.bestBowling + '</strong></div>' +
          '  <div><span>Economy</span><strong>' + st.economy + '</strong></div>' +
          '  <div><span>POTM</span><strong>' + st.potm + '</strong></div>' +
          '</div>' +
          '<p style="font-size:11.5px; color:var(--text-muted); margin-top:12px;">Statistics are calculated strictly from recorded local matches.</p>' +
          '<div style="margin-top:16px;"><button type="button" id="pp-close" class="btn btn-secondary" style="width:100%;">Close</button></div>',
        function (modal) {
          modal.querySelector('#pp-close').addEventListener('click', closeModal);
        }
      );
    }

    function draw() {
      var players = Storage.getPlayers().filter(function (p) {
        var matchesRole = roleFilter === 'All' || p.role === roleFilter;
        var q = searchQuery.trim().toLowerCase();
        var matchesQuery =
          !q ||
          p.name.toLowerCase().indexOf(q) !== -1 ||
          (p.teamName && p.teamName.toLowerCase().indexOf(q) !== -1);
        return matchesRole && matchesQuery;
      });

      var cardsHtml = players.length > 0
        ? players.map(function (player) {
            var initials = Storage.computeInitials(player.name);
            var st = Storage.computePlayerStats(player.name);
            return (
              '<article class="cm-card tp-card">' +
              '  <div style="display:flex; align-items:center; gap:12px;">' +
              (player.photoDataUrl
                ? '<img src="' + escapeHtml(player.photoDataUrl) + '" alt="' + escapeHtml(player.name) + '" class="tp-avatar-img" />'
                : '<div class="cm-team-initials" style="width:44px; height:44px;">' + escapeHtml(initials) + '</div>') +
              '    <div style="min-width:0; flex:1;">' +
              '      <h3 class="cm-card-title" style="white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">' + escapeHtml(player.name) + '</h3>' +
              '      <div style="font-size:12.5px; color:var(--text-secondary);">' + escapeHtml(player.role) + ' · ' + escapeHtml(player.teamName || 'Unassigned') + '</div>' +
              '    </div>' +
              '  </div>' +
              '  <div class="tp-stats-mini">' +
              '    <div><span>Mat</span><strong>' + st.matches + '</strong></div>' +
              '    <div><span>Runs</span><strong>' + st.runs + '</strong></div>' +
              '    <div><span>Wkts</span><strong>' + st.wickets + '</strong></div>' +
              '    <div><span>SR</span><strong>' + st.strikeRate + '</strong></div>' +
              '  </div>' +
              '  <div style="display:flex; gap:8px; flex-wrap:wrap;">' +
              '    <button type="button" class="btn btn-secondary js-view-player" data-id="' + escapeHtml(player.id) + '" style="flex:1; padding:7px 10px; font-size:12.5px;">Profile</button>' +
              '    <button type="button" class="btn btn-secondary js-edit-player" data-id="' + escapeHtml(player.id) + '" style="padding:7px 10px; font-size:12.5px;">Edit</button>' +
              '    <button type="button" class="btn btn-secondary js-del-player" data-id="' + escapeHtml(player.id) + '" style="padding:7px 10px; font-size:12.5px; color:#fca5a5;">Remove</button>' +
              '  </div>' +
              '</article>'
            );
          }).join('')
        : '<div class="cm-card" style="text-align:center; grid-column:1/-1;"><p class="placeholder-text">No players found. Click "+ Add New Player" to build your local Tape Ball player directory.</p></div>';

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px;">' +
        '    <div style="display:flex; gap:10px; flex-wrap:wrap; flex:1;">' +
        '      <input type="search" id="tp-player-search" class="cm-input" style="max-width:260px;" value="' + escapeHtml(searchQuery) + '" placeholder="Search player or team..." />' +
        '      <select id="tp-role-filter" class="cm-select" style="max-width:170px;">' +
        ['All', 'Batter', 'Bowler', 'All-Rounder', 'Wicketkeeper'].map(function (r) {
          return '<option value="' + r + '"' + (roleFilter === r ? ' selected' : '') + '>' + r + '</option>';
        }).join('') +
        '      </select>' +
        '    </div>' +
        '    <button type="button" id="tp-add-player" class="btn btn-primary">+ Add New Player</button>' +
        '  </div>' +
        '  <div class="tp-grid">' + cardsHtml + '</div>' +
        '</div>';

      container.querySelector('#tp-player-search').addEventListener('input', function (e) {
        searchQuery = e.target.value;
        draw();
      });
      container.querySelector('#tp-role-filter').addEventListener('change', function (e) {
        roleFilter = e.target.value;
        draw();
      });
      container.querySelector('#tp-add-player').addEventListener('click', function () {
        openPlayerFormModal(null);
      });

      container.querySelectorAll('.js-view-player').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          var p = Storage.getPlayers().filter(function (x) { return x.id === id; })[0];
          if (p) openPlayerProfileModal(p);
        });
      });

      container.querySelectorAll('.js-edit-player').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          var p = Storage.getPlayers().filter(function (x) { return x.id === id; })[0];
          if (p) openPlayerFormModal(p);
        });
      });

      container.querySelectorAll('.js-del-player').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-id');
          if (window.confirm('Remove this player?')) {
            Storage.deletePlayer(id);
            draw();
          }
        });
      });
    }

    draw();
  }

  window.ScoreBoardTeamsPlayers = {
    renderTeamsPage: renderTeamsPage,
    renderPlayersPage: renderPlayersPage,
  };
})();

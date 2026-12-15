/**
 * ScoreBoard AI — Match-Derived Statistics & Leaderboards
 * Aggregates real batting, bowling, and team records from saved local matches.
 */
(function () {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function renderStatisticsPage(container) {
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !Storage || !Engine) return;

    var activeTab = 'batting';
    var matches = Storage.getMatches();
    var teams = Storage.getTeams();

    var battersMap = {};
    var bowlersMap = {};
    var totalRuns = 0;
    var totalWickets = 0;
    var totalSixes = 0;
    var totalFours = 0;

    matches.forEach(function (m) {
      var sc = Storage.getScoringState(m.id);
      if (!sc || !Array.isArray(sc.innings)) return;

      sc.innings.forEach(function (inn) {
        if (!inn) return;
        totalRuns += inn.runs || 0;
        totalWickets += inn.wickets || 0;

        if (inn.batters) {
          Object.keys(inn.batters).forEach(function (name) {
            var b = inn.batters[name];
            var key = name.trim().toLowerCase();
            if (!battersMap[key]) {
              battersMap[key] = {
                name: b.name,
                team: inn.battingTeam,
                innings: 0,
                runs: 0,
                balls: 0,
                fours: 0,
                sixes: 0,
                hs: 0,
              };
            }
            var rec = battersMap[key];
            if ((b.balls || 0) > 0 || (b.runs || 0) > 0 || b.out) rec.innings++;
            rec.runs += b.runs || 0;
            rec.balls += b.balls || 0;
            rec.fours += b.fours || 0;
            rec.sixes += b.sixes || 0;
            if ((b.runs || 0) > rec.hs) rec.hs = b.runs || 0;
            totalSixes += b.sixes || 0;
            totalFours += b.fours || 0;
          });
        }

        if (inn.bowlers) {
          Object.keys(inn.bowlers).forEach(function (name) {
            var bw = inn.bowlers[name];
            var key = name.trim().toLowerCase();
            if (!bowlersMap[key]) {
              bowlersMap[key] = {
                name: bw.name,
                team: inn.bowlingTeam,
                balls: 0,
                runs: 0,
                wickets: 0,
                maidens: 0,
                bestW: 0,
                bestR: 9999,
              };
            }
            var rec = bowlersMap[key];
            rec.balls += bw.balls || 0;
            rec.runs += bw.runs || 0;
            rec.wickets += bw.wickets || 0;
            rec.maidens += bw.maidens || 0;
            if ((bw.wickets || 0) > rec.bestW || ((bw.wickets || 0) === rec.bestW && (bw.runs || 0) < rec.bestR)) {
              rec.bestW = bw.wickets || 0;
              rec.bestR = bw.runs || 0;
            }
          });
        }
      });
    });

    var topBatters = Object.keys(battersMap)
      .map(function (k) { return battersMap[k]; })
      .sort(function (a, b) { return b.runs - a.runs || a.balls - b.balls; });

    var topBowlers = Object.keys(bowlersMap)
      .map(function (k) { return bowlersMap[k]; })
      .sort(function (a, b) { return b.wickets - a.wickets || a.runs - b.runs; });

    var teamLeaderboard = teams
      .map(function (t) {
        var st = Storage.computeTeamStats(t.name);
        return {
          name: t.name,
          initials: t.initials,
          total: st.total,
          won: st.won,
          lost: st.lost,
          winPct: st.winPct,
        };
      })
      .sort(function (a, b) { return b.won - a.won || a.lost - b.lost; });

    function draw() {
      var tableHtml = '';

      if (activeTab === 'batting') {
        var bRows = topBatters.length > 0
          ? topBatters.slice(0, 25).map(function (b, idx) {
              return (
                '<tr>' +
                '<td><strong>' + (idx + 1) + '</strong></td>' +
                '<td><strong>' + escapeHtml(b.name) + '</strong><div style="font-size:11.5px; color:var(--text-muted);">' + escapeHtml(b.team) + '</div></td>' +
                '<td>' + b.innings + '</td>' +
                '<td><strong style="color:var(--accent-emerald);">' + b.runs + '</strong></td>' +
                '<td>' + b.balls + '</td>' +
                '<td>' + b.hs + '</td>' +
                '<td>' + b.fours + '</td>' +
                '<td>' + b.sixes + '</td>' +
                '<td>' + Engine.calcStrikeRate(b.runs, b.balls) + '</td>' +
                '</tr>'
              );
            }).join('')
          : '<tr><td colspan="9" class="placeholder-text">No batting stats yet. Score a match to populate leaderboards.</td></tr>';

        tableHtml =
          '<div class="table-responsive"><table class="sc-table"><thead><tr><th>#</th><th>Batter</th><th>Inn</th><th>Runs</th><th>Balls</th><th>HS</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>' +
          bRows +
          '</tbody></table></div>';
      } else if (activeTab === 'bowling') {
        var bwRows = topBowlers.length > 0
          ? topBowlers.slice(0, 25).map(function (bw, idx) {
              var bestStr = bw.balls > 0 ? bw.bestW + '/' + (bw.bestR === 9999 ? 0 : bw.bestR) : '-';
              return (
                '<tr>' +
                '<td><strong>' + (idx + 1) + '</strong></td>' +
                '<td><strong>' + escapeHtml(bw.name) + '</strong><div style="font-size:11.5px; color:var(--text-muted);">' + escapeHtml(bw.team) + '</div></td>' +
                '<td>' + Engine.formatOvers(bw.balls) + '</td>' +
                '<td>' + bw.maidens + '</td>' +
                '<td>' + bw.runs + '</td>' +
                '<td><strong style="color:var(--accent-emerald);">' + bw.wickets + '</strong></td>' +
                '<td>' + bestStr + '</td>' +
                '<td>' + Engine.calcEconomy(bw.runs, bw.balls) + '</td>' +
                '</tr>'
              );
            }).join('')
          : '<tr><td colspan="8" class="placeholder-text">No bowling stats yet. Score a match to populate leaderboards.</td></tr>';

        tableHtml =
          '<div class="table-responsive"><table class="sc-table"><thead><tr><th>#</th><th>Bowler</th><th>Overs</th><th>M</th><th>Runs</th><th>Wkts</th><th>Best</th><th>Econ</th></tr></thead><tbody>' +
          bwRows +
          '</tbody></table></div>';
      } else {
        var tRows = teamLeaderboard.length > 0
          ? teamLeaderboard.map(function (t, idx) {
              return (
                '<tr>' +
                '<td><strong>' + (idx + 1) + '</strong></td>' +
                '<td><strong>' + escapeHtml(t.name) + '</strong></td>' +
                '<td>' + t.total + '</td>' +
                '<td><strong style="color:var(--accent-emerald);">' + t.won + '</strong></td>' +
                '<td>' + t.lost + '</td>' +
                '<td>' + t.winPct + '</td>' +
                '</tr>'
              );
            }).join('')
          : '<tr><td colspan="6" class="placeholder-text">No teams registered yet.</td></tr>';

        tableHtml =
          '<div class="table-responsive"><table class="sc-table"><thead><tr><th>#</th><th>Team</th><th>Played</th><th>Won</th><th>Lost</th><th>Win %</th></tr></thead><tbody>' +
          tRows +
          '</tbody></table></div>';
      }

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div class="stats-overview-section">' +
        '    <article class="stat-card"><h3 class="stat-title">Total Runs</h3><p class="stat-value">' + totalRuns + '</p></article>' +
        '    <article class="stat-card"><h3 class="stat-title">Total Wickets</h3><p class="stat-value" style="color:var(--accent-emerald);">' + totalWickets + '</p></article>' +
        '    <article class="stat-card"><h3 class="stat-title">Total Sixes (6s)</h3><p class="stat-value">' + totalSixes + '</p></article>' +
        '    <article class="stat-card"><h3 class="stat-title">Total Fours (4s)</h3><p class="stat-value">' + totalFours + '</p></article>' +
        '  </div>' +
        '  <div class="cm-card">' +
        '    <div class="sc-tabs">' +
        '      <button type="button" class="sc-tab-btn ' + (activeTab === 'batting' ? 'active' : '') + '" data-st-tab="batting">Top Run Scorers</button>' +
        '      <button type="button" class="sc-tab-btn ' + (activeTab === 'bowling' ? 'active' : '') + '" data-st-tab="bowling">Top Wicket Takers</button>' +
        '      <button type="button" class="sc-tab-btn ' + (activeTab === 'teams' ? 'active' : '') + '" data-st-tab="teams">Team Standings</button>' +
        '    </div>' +
        tableHtml +
        '  </div>' +
        '</div>';

      container.querySelectorAll('[data-st-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          activeTab = btn.getAttribute('data-st-tab');
          draw();
        });
      });
    }

    draw();
  }

  window.ScoreBoardStatistics = {
    renderStatisticsPage: renderStatisticsPage,
  };
})();

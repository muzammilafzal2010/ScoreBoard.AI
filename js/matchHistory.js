/**
 * ScoreBoard AI — Step 10: Match History, Complete Scorecards & PDF/Print Reports
 */
(function () {
  'use strict';

  function escapeHtml(text) {
    var div = document.createElement('div');
    div.textContent = String(text == null ? '' : text);
    return div.innerHTML;
  }

  function classifyMatchStatus(match, scoring) {
    if (!scoring) return 'Incomplete';
    if (scoring.status === 'COMPLETED') return 'Completed';
    if (scoring.status === 'INNINGS BREAK') return 'Incomplete';
    var hasBalls =
      scoring.innings &&
      scoring.innings[0] &&
      (scoring.innings[0].legalBalls > 0 || scoring.innings[0].runs > 0 || scoring.innings.length > 1);
    return hasBalls ? 'Live' : 'Incomplete';
  }

  function renderInningsReportBlock(inn, Engine) {
    if (!inn) return '';
    var batRows = Object.keys(inn.batters || {}).map(function (name) {
      var b = inn.batters[name];
      return (
        '<tr>' +
        '<td><strong>' + escapeHtml(b.name) + '</strong> <span class="print-sub">' + escapeHtml(b.dismissalText) + '</span></td>' +
        '<td><strong>' + b.runs + '</strong></td>' +
        '<td>' + b.balls + '</td>' +
        '<td>' + b.fours + '</td>' +
        '<td>' + b.sixes + '</td>' +
        '<td>' + Engine.calcStrikeRate(b.runs, b.balls) + '</td>' +
        '</tr>'
      );
    }).join('');

    var bowlRows = Object.keys(inn.bowlers || {}).map(function (name) {
      var bw = inn.bowlers[name];
      return (
        '<tr>' +
        '<td><strong>' + escapeHtml(bw.name) + '</strong></td>' +
        '<td>' + Engine.formatOvers(bw.balls) + '</td>' +
        '<td>' + bw.maidens + '</td>' +
        '<td>' + bw.runs + '</td>' +
        '<td><strong>' + bw.wickets + '</strong></td>' +
        '<td>' + Engine.calcEconomy(bw.runs, bw.balls) + '</td>' +
        '<td>' + (bw.wides || 0) + '</td>' +
        '<td>' + (bw.noBalls || 0) + '</td>' +
        '</tr>'
      );
    }).join('');

    var ex = inn.extras || { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 };
    var totalEx = ex.wides + ex.noBalls + ex.byes + ex.legByes + ex.penalty;

    var fowHtml = (inn.fallOfWickets || []).length > 0
      ? inn.fallOfWickets.map(function (f) {
          return f.wicketNumber + '-' + f.score + ' (' + escapeHtml(f.batterName) + ', ' + f.over + ')';
        }).join(' · ')
      : 'None';

    var allPartnerships = (inn.partnerships || []).slice();
    if (inn.partnership && (inn.partnership.runs > 0 || inn.partnership.balls > 0)) {
      allPartnerships.push(inn.partnership);
    }
    var partHtml = allPartnerships.length > 0
      ? allPartnerships.map(function (p) {
          return escapeHtml((p.batter1 || '-') + ' & ' + (p.batter2 || '-')) + ': ' + p.runs + ' (' + p.balls + ')';
        }).join(' · ')
      : 'None';

    var oversHtml = (inn.overSummaries || []).length > 0
      ? '<div class="table-responsive" style="margin-top:10px;"><table class="sc-table"><thead><tr><th>Over</th><th>Bowler</th><th>Runs</th><th>Wkts</th><th>Extras</th><th>Total</th></tr></thead><tbody>' +
        inn.overSummaries.map(function (ov) {
          return '<tr><td>Over ' + ov.overNumber + '</td><td>' + escapeHtml(ov.bowlerName || '-') + '</td><td>' + ov.runs + '</td><td>' + ov.wickets + '</td><td>' + ov.extras + '</td><td><strong>' + ov.totalScore + '/' + ov.totalWickets + '</strong></td></tr>';
        }).join('') +
        '</tbody></table></div>'
      : '';

    return (
      '<section class="cm-card print-innings-block">' +
      '  <div class="cm-card-header">' +
      '    <h3 class="cm-card-title">' + escapeHtml(inn.battingTeam) + ' Innings</h3>' +
      '    <strong style="font-size:18px; color:var(--accent-emerald);">' + inn.runs + '/' + inn.wickets + ' (' + Engine.formatOvers(inn.legalBalls) + ' ov)</strong>' +
      '  </div>' +
      '  <div class="table-responsive"><table class="sc-table"><thead><tr><th>Batter</th><th>R</th><th>B</th><th>4s</th><th>6s</th><th>SR</th></tr></thead><tbody>' +
      (batRows || '<tr><td colspan="6" class="placeholder-text">No batting records.</td></tr>') +
      '</tbody></table></div>' +
      '  <div class="sc-chase-strip" style="margin:12px 0;"><span>Extras: <strong>' + totalEx + '</strong> (Wd ' + ex.wides + ', NB ' + ex.noBalls + ', B ' + ex.byes + ', LB ' + ex.legByes + ', Pen ' + ex.penalty + ')</span></div>' +
      '  <div class="table-responsive"><table class="sc-table"><thead><tr><th>Bowler</th><th>O</th><th>M</th><th>R</th><th>W</th><th>ECON</th><th>WD</th><th>NB</th></tr></thead><tbody>' +
      (bowlRows || '<tr><td colspan="8" class="placeholder-text">No bowling records.</td></tr>') +
      '</tbody></table></div>' +
      '  <div style="margin-top:12px; font-size:12.5px; color:var(--text-secondary);"><strong>Fall of Wickets:</strong> ' + fowHtml + '</div>' +
      '  <div style="margin-top:6px; font-size:12.5px; color:var(--text-secondary);"><strong>Partnerships:</strong> ' + partHtml + '</div>' +
      oversHtml +
      '</section>'
    );
  }

  function renderFullScorecard(container, match, callbacks) {
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !match || !Storage || !Engine) return;

    var scoring = Storage.getScoringState(match.id);
    var mSum = scoring ? Engine.getMatchSummary(scoring) : null;

    var inningsHtml = scoring && scoring.innings
      ? scoring.innings.map(function (inn) { return renderInningsReportBlock(inn, Engine); }).join('')
      : '<div class="cm-card"><p class="placeholder-text">No deliveries recorded for this match yet.</p></div>';

    container.innerHTML =
      '<div class="cm-stack section-fade-in print-sheet">' +
      '  <div class="no-print" style="display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px;">' +
      '    <button type="button" id="fs-back" class="btn btn-secondary">&larr; Back to Match History</button>' +
      '    <div style="display:flex; gap:10px; flex-wrap:wrap;">' +
      (scoring && scoring.status !== 'COMPLETED'
        ? '<button type="button" id="fs-continue" class="btn btn-primary">Continue Scoring</button>'
        : '') +
      '      <button type="button" id="fs-download-pdf" class="btn btn-primary">Download PDF Scorecard</button>' +
      '      <button type="button" id="fs-share-pdf" class="btn btn-secondary">Share PDF (WhatsApp / Bluetooth)</button>' +
      '      <button type="button" id="fs-copy-summary" class="btn btn-secondary">Copy Summary</button>' +
      '      <button type="button" id="fs-print" class="btn btn-secondary">Print</button>' +
      '    </div>' +
      '  </div>' +

      '  <header class="cm-card print-header-card">' +
      '    <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:12px;">' +
      '      <div>' +
      '        <div style="font-size:12px; font-weight:800; color:var(--accent-emerald); letter-spacing:0.06em;">SCOREBOARD AI · OFFICIAL MATCH SCORECARD</div>' +
      '        <h2 class="section-heading" style="margin-top:4px;">' + escapeHtml(match.teamA.name) + ' vs ' + escapeHtml(match.teamB.name) + '</h2>' +
      '        <p class="section-description">' + escapeHtml(match.title) + ' · ' + escapeHtml(match.format) + ' · ' + escapeHtml(match.venue) + ' · ' + escapeHtml(match.date) + '</p>' +
      '      </div>' +
      '      <span class="demo-badge">' + escapeHtml(scoring ? scoring.status : 'INCOMPLETE') + '</span>' +
      '    </div>' +
      (mSum
        ? '<div class="sc-chase-strip" style="margin-top:14px;">' +
          '  <span><strong>Result:</strong> ' + escapeHtml(mSum.resultText || match.tossResult) + '</span>' +
          (mSum.bestBatter ? '<span>Best Batter: <strong>' + escapeHtml(mSum.bestBatter.name) + ' (' + mSum.bestBatter.runs + '/' + mSum.bestBatter.balls + ')</strong></span>' : '') +
          (mSum.bestBowler ? '<span>Best Bowler: <strong>' + escapeHtml(mSum.bestBowler.name) + ' (' + mSum.bestBowler.wickets + '/' + mSum.bestBowler.runs + ')</strong></span>' : '') +
          (mSum.playerOfTheMatch ? '<span>Player of the Match: <strong>' + escapeHtml(mSum.playerOfTheMatch) + '</strong></span>' : '') +
          '</div>'
        : '') +
      '  </header>' +
      inningsHtml +
      '</div>';

    container.querySelector('#fs-back').addEventListener('click', function () {
      if (callbacks && callbacks.onBack) callbacks.onBack();
    });

    var contBtn = container.querySelector('#fs-continue');
    if (contBtn && callbacks && callbacks.onContinueScoring) {
      contBtn.addEventListener('click', function () { callbacks.onContinueScoring(match); });
    }

    container.querySelector('#fs-download-pdf').addEventListener('click', function () {
      if (window.ScoreBoardPdfExport) {
        window.ScoreBoardPdfExport.downloadScorecardPdf(match, scoring);
      }
    });

    container.querySelector('#fs-share-pdf').addEventListener('click', function () {
      if (window.ScoreBoardPdfExport) {
        window.ScoreBoardPdfExport.shareScorecard(match, scoring, function (msg) {
          window.alert(msg);
        });
      }
    });

    container.querySelector('#fs-copy-summary').addEventListener('click', function () {
      if (!window.ScoreBoardPdfExport) return;
      var text = window.ScoreBoardPdfExport.buildShareText(match, scoring);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () {
          window.alert('Match summary copied! You can paste it into WhatsApp, Facebook, or SMS.');
        }).catch(function () {
          window.prompt('Copy match summary:', text);
        });
      } else {
        window.prompt('Copy match summary:', text);
      }
    });

    container.querySelector('#fs-print').addEventListener('click', function () {
      window.print();
    });
  }

  function renderMatchHistoryPage(container, callbacks) {
    var Storage = window.ScoreBoardStorage;
    var Engine = window.ScoreBoardEngine;
    if (!container || !Storage || !Engine) return;

    var searchQuery = '';
    var statusFilter = 'All';
    var viewingMatchId = null;

    function draw() {
      if (viewingMatchId) {
        var found = Storage.getMatchById(viewingMatchId);
        if (found) {
          renderFullScorecard(container, found, {
            onBack: function () { viewingMatchId = null; draw(); },
            onContinueScoring: function (m) {
              if (callbacks && callbacks.onOpenMatchScorer) callbacks.onOpenMatchScorer(m);
            },
          });
          return;
        }
        viewingMatchId = null;
      }

      var matches = Storage.getMatches().filter(function (m) {
        var sc = Storage.getScoringState(m.id);
        var st = classifyMatchStatus(m, sc);
        if (statusFilter !== 'All' && st !== statusFilter) return false;
        var q = searchQuery.trim().toLowerCase();
        if (!q) return true;
        return (
          m.teamA.name.toLowerCase().indexOf(q) !== -1 ||
          m.teamB.name.toLowerCase().indexOf(q) !== -1 ||
          m.title.toLowerCase().indexOf(q) !== -1
        );
      });

      var rowsHtml = matches.length > 0
        ? matches.map(function (m) {
            var sc = Storage.getScoringState(m.id);
            var st = classifyMatchStatus(m, sc);
            var inn1 = sc && sc.innings && sc.innings[0]
              ? sc.innings[0].battingTeam + ': ' + sc.innings[0].runs + '/' + sc.innings[0].wickets + ' (' + Engine.formatOvers(sc.innings[0].legalBalls) + ')'
              : '-';
            var inn2 = sc && sc.innings && sc.innings[1]
              ? sc.innings[1].battingTeam + ': ' + sc.innings[1].runs + '/' + sc.innings[1].wickets + ' (' + Engine.formatOvers(sc.innings[1].legalBalls) + ')'
              : '-';
            var resultText = sc && sc.resultText ? sc.resultText : m.tossResult;

            return (
              '<tr>' +
              '<td><strong>' + escapeHtml(m.teamA.name) + ' vs ' + escapeHtml(m.teamB.name) + '</strong><div style="font-size:12px; color:var(--text-muted);">' + escapeHtml(m.title) + ' · ' + escapeHtml(m.overs) + ' ov</div></td>' +
              '<td>' + escapeHtml(m.date || '-') + '</td>' +
              '<td><div style="font-size:12.5px;">' + escapeHtml(inn1) + '</div><div style="font-size:12.5px; color:var(--text-secondary);">' + escapeHtml(inn2) + '</div></td>' +
              '<td>' + escapeHtml(resultText) + '</td>' +
              '<td><span class="demo-badge ' + (st === 'Completed' ? 'completed' : '') + '">' + escapeHtml(st) + '</span></td>' +
              '<td style="text-align:right; white-space:nowrap;">' +
              '  <button type="button" class="btn btn-secondary js-mh-view" data-mid="' + escapeHtml(m.id) + '" style="padding:6px 10px; font-size:12px;">Scorecard</button> ' +
              (st !== 'Completed'
                ? '<button type="button" class="btn btn-primary js-mh-cont" data-mid="' + escapeHtml(m.id) + '" style="padding:6px 10px; font-size:12px;">Continue</button> '
                : '') +
              '  <button type="button" class="btn btn-secondary js-mh-del" data-mid="' + escapeHtml(m.id) + '" style="padding:6px 10px; font-size:12px; color:#fca5a5;">Delete</button>' +
              '</td>' +
              '</tr>'
            );
          }).join('')
        : '<tr><td colspan="6" class="placeholder-text">No matches found for this filter.</td></tr>';

      container.innerHTML =
        '<div class="cm-stack section-fade-in">' +
        '  <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px;">' +
        '    <input type="search" id="mh-search" class="cm-input" style="max-width:300px;" value="' + escapeHtml(searchQuery) + '" placeholder="Search by team name..." />' +
        '    <div class="sc-tabs" style="margin-bottom:0;">' +
        ['All', 'Live', 'Completed', 'Incomplete'].map(function (tab) {
          return '<button type="button" class="sc-tab-btn ' + (statusFilter === tab ? 'active' : '') + '" data-mh-filter="' + tab + '">' + tab + '</button>';
        }).join('') +
        '    </div>' +
        '  </div>' +
        '  <div class="cm-card table-card"><div class="table-responsive"><table class="sc-table"><thead><tr><th>Teams &amp; Match</th><th>Date</th><th>Scores</th><th>Result</th><th>Status</th><th style="text-align:right;">Actions</th></tr></thead><tbody>' + rowsHtml + '</tbody></table></div></div>' +
        '</div>';

      container.querySelector('#mh-search').addEventListener('input', function (e) {
        searchQuery = e.target.value;
        draw();
      });

      container.querySelectorAll('[data-mh-filter]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          statusFilter = btn.getAttribute('data-mh-filter');
          draw();
        });
      });

      container.querySelectorAll('.js-mh-view').forEach(function (btn) {
        btn.addEventListener('click', function () {
          viewingMatchId = btn.getAttribute('data-mid');
          draw();
        });
      });

      container.querySelectorAll('.js-mh-cont').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var m = Storage.getMatchById(btn.getAttribute('data-mid'));
          if (m && callbacks && callbacks.onOpenMatchScorer) {
            callbacks.onOpenMatchScorer(m);
          }
        });
      });

      container.querySelectorAll('.js-mh-del').forEach(function (btn) {
        btn.addEventListener('click', function () {
          var mid = btn.getAttribute('data-mid');
          if (window.confirm('Are you sure you want to delete this match and all its recorded deliveries? This cannot be undone.')) {
            Storage.deleteMatch(mid);
            draw();
          }
        });
      });
    }

    draw();
  }

  window.ScoreBoardMatchHistory = {
    renderMatchHistoryPage: renderMatchHistoryPage,
    renderFullScorecard: renderFullScorecard,
  };
})();

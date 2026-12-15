/**
 * ScoreBoard AI — Offline PDF Scorecard Generator & Sharing System
 * Generates a valid multi-page A4 PDF 1.4 file directly from localStorage match data.
 * Zero backend, zero database, zero external libraries, zero internet required.
 */
(function (root) {
  'use strict';

  function sanitizePdfText(str) {
    return String(str == null ? '' : str)
      .replace(/[^\x20-\x7E]/g, ' ')
      .replace(/\\/g, '\\\\')
      .replace(/\(/g, '\\(')
      .replace(/\)/g, '\\)');
  }

  function padRight(str, len) {
    var s = String(str == null ? '' : str);
    if (s.length >= len) return s.slice(0, len);
    while (s.length < len) s += ' ';
    return s;
  }

  function padLeft(str, len) {
    var s = String(str == null ? '' : str);
    if (s.length >= len) return s.slice(0, len);
    while (s.length < len) s = ' ' + s;
    return s;
  }

  function buildPdfBlob(match, scoringState) {
    var Engine = root.ScoreBoardEngine;
    var pages = [[]];
    var currentPage = pages[0];
    var y = 795;

    function newPage() {
      currentPage = [];
      pages.push(currentPage);
      y = 795;
    }

    function addLine(text, opts) {
      var o = opts || {};
      var size = o.size || 10;
      var font = o.bold ? 'F2' : o.mono ? 'F3' : 'F1';
      var x = o.x || 42;
      var color = o.color || '0.07 0.09 0.13';
      var lineHeight = o.gap || size + 5;

      if (y < 54) {
        newPage();
      }
      currentPage.push(
        'BT /' +
          font +
          ' ' +
          size +
          ' Tf ' +
          color +
          ' rg ' +
          x +
          ' ' +
          y +
          ' Td (' +
          sanitizePdfText(text) +
          ') Tj ET'
      );
      y -= lineHeight;
    }

    function addRule() {
      if (y < 60) newPage();
      currentPage.push('0.80 0.84 0.88 RG 0.6 w 42 ' + (y + 4) + ' m 553 ' + (y + 4) + ' l S');
      y -= 10;
    }

    // Header
    addLine('SCOREBOARD AI - LOCAL TAPE BALL CRICKET SCORECARD', {
      size: 13,
      bold: true,
      color: '0.00 0.55 0.35',
      gap: 18,
    });
    addLine((match.teamA.name || 'Team A') + ' vs ' + (match.teamB.name || 'Team B'), {
      size: 16,
      bold: true,
      gap: 20,
    });
    addLine(
      (match.title || 'Match') +
        '  |  Format: ' +
        (match.format || '') +
        '  |  Ground: ' +
        (match.venue || 'Local Ground') +
        '  |  Date: ' +
        (match.date || ''),
      { size: 9.5, color: '0.35 0.40 0.48', gap: 14 }
    );
    if (match.tossResult) {
      addLine('Toss: ' + match.tossResult, { size: 9.5, color: '0.35 0.40 0.48', gap: 14 });
    }

    var mSum = scoringState && Engine && Engine.getMatchSummary ? Engine.getMatchSummary(scoringState) : null;
    if (mSum && mSum.resultText) {
      addLine('RESULT: ' + mSum.resultText, {
        size: 11.5,
        bold: true,
        color: '0.00 0.55 0.35',
        gap: 16,
      });
    }
    if (mSum && (mSum.bestBatter || mSum.bestBowler || mSum.playerOfTheMatch)) {
      var awards = [];
      if (mSum.bestBatter) {
        awards.push('Best Batter: ' + mSum.bestBatter.name + ' (' + mSum.bestBatter.runs + '/' + mSum.bestBatter.balls + ')');
      }
      if (mSum.bestBowler) {
        awards.push('Best Bowler: ' + mSum.bestBowler.name + ' (' + mSum.bestBowler.wickets + '/' + mSum.bestBowler.runs + ')');
      }
      if (mSum.playerOfTheMatch) {
        awards.push('Player of the Match: ' + mSum.playerOfTheMatch);
      }
      addLine(awards.join('   |   '), { size: 9.5, bold: true, gap: 14 });
    }
    addRule();

    // Innings blocks
    var inningsList = scoringState && Array.isArray(scoringState.innings) ? scoringState.innings : [];
    inningsList.forEach(function (inn, idx) {
      if (!inn) return;
      var oversStr = Engine ? Engine.formatOvers(inn.legalBalls) : '0.0';
      addLine(
        'INNINGS ' + (idx + 1) + ': ' + inn.battingTeam + '  -  ' + inn.runs + '/' + inn.wickets + ' (' + oversStr + ' ov)',
        { size: 12, bold: true, color: '0.00 0.55 0.35', gap: 16 }
      );

      // Batting Table
      addLine(
        padRight('BATTER', 24) +
          padRight('DISMISSAL', 24) +
          padLeft('R', 5) +
          padLeft('B', 5) +
          padLeft('4s', 5) +
          padLeft('6s', 5) +
          padLeft('SR', 8),
        { size: 8.5, mono: true, bold: true, gap: 13 }
      );

      var batterKeys = Object.keys(inn.batters || {});
      if (batterKeys.length === 0) {
        addLine('No batting records.', { size: 9, gap: 13 });
      } else {
        batterKeys.forEach(function (k) {
          var b = inn.batters[k];
          var sr = Engine ? Engine.calcStrikeRate(b.runs, b.balls) : '0.0';
          addLine(
            padRight(b.name, 24) +
              padRight(b.dismissalText || 'not out', 24) +
              padLeft(b.runs, 5) +
              padLeft(b.balls, 5) +
              padLeft(b.fours, 5) +
              padLeft(b.sixes, 5) +
              padLeft(sr, 8),
            { size: 8.5, mono: true, gap: 12 }
          );
        });
      }

      var ex = inn.extras || { wides: 0, noBalls: 0, byes: 0, legByes: 0, penalty: 0 };
      var totalEx = ex.wides + ex.noBalls + ex.byes + ex.legByes + ex.penalty;
      addLine(
        'Extras: ' + totalEx + ' (Wd ' + ex.wides + ', NB ' + ex.noBalls + ', B ' + ex.byes + ', LB ' + ex.legByes + ', Pen ' + ex.penalty + ')',
        { size: 9, bold: true, gap: 15 }
      );

      // Bowling Table
      addLine(
        padRight('BOWLER', 24) +
          padLeft('O', 7) +
          padLeft('M', 5) +
          padLeft('R', 6) +
          padLeft('W', 5) +
          padLeft('ECON', 8) +
          padLeft('WD', 5) +
          padLeft('NB', 5),
        { size: 8.5, mono: true, bold: true, gap: 13 }
      );

      var bowlerKeys = Object.keys(inn.bowlers || {});
      if (bowlerKeys.length === 0) {
        addLine('No bowling records.', { size: 9, gap: 13 });
      } else {
        bowlerKeys.forEach(function (k) {
          var bw = inn.bowlers[k];
          var ov = Engine ? Engine.formatOvers(bw.balls) : '0.0';
          var econ = Engine ? Engine.calcEconomy(bw.runs, bw.balls) : '0.00';
          addLine(
            padRight(bw.name, 24) +
              padLeft(ov, 7) +
              padLeft(bw.maidens, 5) +
              padLeft(bw.runs, 6) +
              padLeft(bw.wickets, 5) +
              padLeft(econ, 8) +
              padLeft(bw.wides || 0, 5) +
              padLeft(bw.noBalls || 0, 5),
            { size: 8.5, mono: true, gap: 12 }
          );
        });
      }

      // Fall of Wickets & Partnerships
      var fowText = (inn.fallOfWickets || []).length > 0
        ? inn.fallOfWickets.map(function (f) { return f.wicketNumber + '-' + f.score + ' (' + f.batterName + ', ' + f.over + ')'; }).join(' | ')
        : 'None';
      addLine('Fall of Wickets: ' + fowText, { size: 8.5, color: '0.30 0.35 0.42', gap: 12 });

      var allParts = (inn.partnerships || []).slice();
      if (inn.partnership && (inn.partnership.runs > 0 || inn.partnership.balls > 0)) {
        allParts.push(inn.partnership);
      }
      var partText = allParts.length > 0
        ? allParts.map(function (p) { return (p.batter1 || '-') + ' & ' + (p.batter2 || '-') + ': ' + p.runs + ' (' + p.balls + ')'; }).join(' | ')
        : 'None';
      addLine('Partnerships: ' + partText, { size: 8.5, color: '0.30 0.35 0.42', gap: 15 });

      addRule();
    });

    addLine('Generated offline by ScoreBoard AI - Local Tape Ball Cricket', {
      size: 8.5,
      color: '0.45 0.50 0.58',
      gap: 12,
    });

    // Assemble PDF 1.4 binary string
    // Objects: 1=Catalog, 2=Pages, 3=Helvetica(F1), 4=Helvetica-Bold(F2), 5=Courier(F3), then 2 objs per page (Page + Content)
    var objects = [];
    objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');

    var pageObjNums = [];
    var nextObjNum = 6;
    for (var p = 0; p < pages.length; p++) {
      pageObjNums.push(nextObjNum);
      nextObjNum += 2;
    }

    objects.push(
      '2 0 obj\n<< /Type /Pages /Kids [' +
        pageObjNums.map(function (n) { return n + ' 0 R'; }).join(' ') +
        '] /Count ' +
        pages.length +
        ' >>\nendobj\n'
    );
    objects.push('3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n');
    objects.push('4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n');
    objects.push('5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Courier >>\nendobj\n');

    for (var pi = 0; pi < pages.length; pi++) {
      var pageNum = pageObjNums[pi];
      var contentNum = pageNum + 1;
      var streamBody = pages[pi].join('\n');
      objects.push(
        pageNum +
          ' 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ' +
          contentNum +
          ' 0 R >>\nendobj\n'
      );
      objects.push(
        contentNum +
          ' 0 obj\n<< /Length ' +
          streamBody.length +
          ' >>\nstream\n' +
          streamBody +
          '\nendstream\nendobj\n'
      );
    }

    var pdf = '%PDF-1.4\n';
    var offsets = [0];
    for (var oi = 0; oi < objects.length; oi++) {
      offsets.push(pdf.length);
      pdf += objects[oi];
    }

    var xrefStart = pdf.length;
    pdf += 'xref\n0 ' + (objects.length + 1) + '\n';
    pdf += '0000000000 65535 f \n';
    for (var xi = 1; xi < offsets.length; xi++) {
      var offStr = String(offsets[xi]);
      while (offStr.length < 10) offStr = '0' + offStr;
      pdf += offStr + ' 00000 n \n';
    }

    pdf += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefStart + '\n%%EOF';

    return {
      raw: pdf,
      blob: typeof Blob !== 'undefined' ? new Blob([pdf], { type: 'application/pdf' }) : null,
    };
  }

  function getPdfFilename(match) {
    var safeA = String(match.teamA.name || 'TeamA').replace(/[^a-zA-Z0-9]+/g, '_');
    var safeB = String(match.teamB.name || 'TeamB').replace(/[^a-zA-Z0-9]+/g, '_');
    return safeA + '_vs_' + safeB + '_Scorecard.pdf';
  }

  function downloadScorecardPdf(match, scoringState) {
    var built = buildPdfBlob(match, scoringState);
    if (!built.blob) return;
    var url = URL.createObjectURL(built.blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = getPdfFilename(match);
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1500);
  }

  function buildShareText(match, scoringState) {
    var Engine = root.ScoreBoardEngine;
    var mSum = scoringState && Engine && Engine.getMatchSummary ? Engine.getMatchSummary(scoringState) : null;
    var lines = [
      'ScoreBoard AI - Match Scorecard',
      (match.teamA.name || 'Team A') + ' vs ' + (match.teamB.name || 'Team B'),
      (match.title || '') + ' (' + (match.format || '') + ') - ' + (match.venue || ''),
    ];
    if (mSum) {
      lines.push(mSum.firstInningsScore);
      if (mSum.secondInningsScore !== '-') lines.push(mSum.secondInningsScore);
      if (mSum.resultText) lines.push('Result: ' + mSum.resultText);
      if (mSum.playerOfTheMatch) lines.push('Player of the Match: ' + mSum.playerOfTheMatch);
    }
    return lines.join('\n');
  }

  function shareScorecard(match, scoringState, onMessage) {
    var built = buildPdfBlob(match, scoringState);
    var filename = getPdfFilename(match);
    var shareText = buildShareText(match, scoringState);

    if (typeof navigator !== 'undefined' && navigator.share && built.blob && typeof File !== 'undefined') {
      try {
        var pdfFile = new File([built.blob], filename, { type: 'application/pdf' });
        if (!navigator.canShare || navigator.canShare({ files: [pdfFile] })) {
          navigator.share({
            title: match.teamA.name + ' vs ' + match.teamB.name + ' Scorecard',
            text: shareText,
            files: [pdfFile],
          }).catch(function () {});
          return;
        }
      } catch (e) {
        // Fallback to download + notice
      }
    }

    downloadScorecardPdf(match, scoringState);
    if (onMessage) {
      onMessage('PDF downloaded (' + filename + '). You can now attach and share it via WhatsApp, Facebook, or Bluetooth.');
    }
  }

  root.ScoreBoardPdfExport = {
    buildPdfBlob: buildPdfBlob,
    getPdfFilename: getPdfFilename,
    downloadScorecardPdf: downloadScorecardPdf,
    buildShareText: buildShareText,
    shareScorecard: shareScorecard,
  };
})(typeof window !== 'undefined' ? window : globalThis);

/**
 * ScoreBoard AI — Offline QR Code SVG Generator (Pure Vanilla JS)
 * Generates scannable QR Codes (Byte mode, ECC Level L, Versions 1-6) with zero external libraries.
 */
(function (root) {
  'use strict';

  // GF(256) exp & log tables for Reed-Solomon (primitive poly 0x11d)
  var EXP = new Array(512);
  var LOG = new Array(256);
  (function initGF() {
    var x = 1;
    for (var i = 0; i < 255; i++) {
      EXP[i] = x;
      LOG[x] = i;
      x <<= 1;
      if (x & 0x100) x ^= 0x11d;
    }
    for (var j = 255; j < 512; j++) {
      EXP[j] = EXP[j - 255];
    }
  })();

  function gfMul(a, b) {
    if (a === 0 || b === 0) return 0;
    return EXP[LOG[a] + LOG[b]];
  }

  function rsGeneratorPoly(ecLen) {
    var poly = [1];
    for (var i = 0; i < ecLen; i++) {
      var next = new Array(poly.length + 1).fill(0);
      for (var j = 0; j < poly.length; j++) {
        next[j] ^= poly[j];
        next[j + 1] ^= gfMul(poly[j], EXP[i]);
      }
      poly = next;
    }
    return poly;
  }

  function rsEncode(data, ecLen) {
    var gen = rsGeneratorPoly(ecLen);
    var msg = data.slice();
    for (var i = 0; i < ecLen; i++) msg.push(0);
    for (var j = 0; j < data.length; j++) {
      var coef = msg[j];
      if (coef !== 0) {
        for (var k = 0; k < gen.length; k++) {
          msg[j + k] ^= gfMul(gen[k], coef);
        }
      }
    }
    return msg.slice(data.length);
  }

  // Version specs for ECC Level L (single block for v1-v5, 2 blocks for v6)
  var VERSIONS = [
    null,
    { size: 21, dataBytes: 19, ecBytes: 7, align: [] },
    { size: 25, dataBytes: 34, ecBytes: 10, align: [6, 18] },
    { size: 29, dataBytes: 55, ecBytes: 15, align: [6, 22] },
    { size: 33, dataBytes: 80, ecBytes: 20, align: [6, 26] },
    { size: 37, dataBytes: 108, ecBytes: 26, align: [6, 30] },
    { size: 41, dataBytes: 136, ecBytes: 18, blocks: 2, align: [6, 34] },
  ];

  function encodeQrMatrix(text) {
    var bytes = [];
    for (var i = 0; i < text.length; i++) {
      var code = text.charCodeAt(i);
      if (code < 128) bytes.push(code);
      else bytes.push(63);
    }

    var ver = 1;
    while (ver <= 6 && bytes.length + 2 > VERSIONS[ver].dataBytes) {
      ver++;
    }
    if (ver > 6) ver = 6;
    var spec = VERSIONS[ver];
    var maxBytes = spec.dataBytes;
    if (bytes.length > maxBytes - 2) {
      bytes = bytes.slice(0, maxBytes - 2);
    }

    // Build bit stream: Mode 0100 (Byte), 8-bit length, payload, terminator, pad bytes
    var bits = [];
    function pushBits(val, len) {
      for (var b = len - 1; b >= 0; b--) {
        bits.push((val >> b) & 1);
      }
    }
    pushBits(4, 4);
    pushBits(bytes.length, 8);
    bytes.forEach(function (b) { pushBits(b, 8); });
    var totalDataBits = maxBytes * 8;
    for (var t = 0; t < 4 && bits.length < totalDataBits; t++) bits.push(0);
    while (bits.length % 8 !== 0) bits.push(0);
    var padToggle = true;
    while (bits.length < totalDataBits) {
      pushBits(padToggle ? 0xec : 0x11, 8);
      padToggle = !padToggle;
    }

    var dataCodewords = [];
    for (var c = 0; c < bits.length; c += 8) {
      var byteVal = 0;
      for (var k = 0; k < 8; k++) byteVal = (byteVal << 1) | bits[c + k];
      dataCodewords.push(byteVal);
    }

    var finalCodewords = [];
    if (spec.blocks === 2) {
      var half = dataCodewords.length / 2;
      var b1 = dataCodewords.slice(0, half);
      var b2 = dataCodewords.slice(half);
      var ec1 = rsEncode(b1, spec.ecBytes);
      var ec2 = rsEncode(b2, spec.ecBytes);
      for (var m = 0; m < half; m++) {
        finalCodewords.push(b1[m], b2[m]);
      }
      for (var n = 0; n < spec.ecBytes; n++) {
        finalCodewords.push(ec1[n], ec2[n]);
      }
    } else {
      var ec = rsEncode(dataCodewords, spec.ecBytes);
      finalCodewords = dataCodewords.concat(ec);
    }

    var size = spec.size;
    var matrix = [];
    var isFunc = [];
    for (var r = 0; r < size; r++) {
      matrix.push(new Array(size).fill(false));
      isFunc.push(new Array(size).fill(false));
    }

    function setMod(row, col, dark) {
      matrix[row][col] = dark;
      isFunc[row][col] = true;
    }

    function drawFinder(top, left) {
      for (var dr = -1; dr <= 7; dr++) {
        for (var dc = -1; dc <= 7; dc++) {
          var rr = top + dr;
          var cc = left + dc;
          if (rr < 0 || rr >= size || cc < 0 || cc >= size) continue;
          var dark =
            dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6 &&
            (dr === 0 || dr === 6 || dc === 0 || dc === 6 || (dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4));
          setMod(rr, cc, dark);
        }
      }
    }

    drawFinder(0, 0);
    drawFinder(0, size - 7);
    drawFinder(size - 7, 0);

    // Alignment pattern
    if (spec.align.length === 2) {
      var pos = spec.align[1];
      for (var ar = -2; ar <= 2; ar++) {
        for (var ac = -2; ac <= 2; ac++) {
          var adark = Math.abs(ar) === 2 || Math.abs(ac) === 2 || (ar === 0 && ac === 0);
          setMod(pos + ar, pos + ac, adark);
        }
      }
    }

    // Timing patterns
    for (var i2 = 8; i2 < size - 8; i2++) {
      setMod(6, i2, i2 % 2 === 0);
      setMod(i2, 6, i2 % 2 === 0);
    }

    // Dark module + reserve format info
    setMod(size - 8, 8, true);
    for (var f = 0; f < 9; f++) {
      if (f !== 6) {
        isFunc[8][f] = true;
        isFunc[f][8] = true;
      }
    }
    for (var f2 = 0; f2 < 8; f2++) {
      isFunc[8][size - 1 - f2] = true;
      isFunc[size - 1 - f2][8] = true;
    }

    // Place data bits (mask 0: (r + c) % 2 === 0)
    var bitStream = [];
    finalCodewords.forEach(function (cw) {
      for (var b = 7; b >= 0; b--) bitStream.push((cw >> b) & 1);
    });

    var bitIdx = 0;
    var up = true;
    for (var col = size - 1; col > 0; col -= 2) {
      if (col === 6) col--;
      for (var step = 0; step < size; step++) {
        var row = up ? size - 1 - step : step;
        for (var dx = 0; dx < 2; dx++) {
          var cc2 = col - dx;
          if (!isFunc[row][cc2]) {
            var bit = bitIdx < bitStream.length ? bitStream[bitIdx++] : 0;
            var mask = (row + cc2) % 2 === 0 ? 1 : 0;
            matrix[row][cc2] = Boolean(bit ^ mask);
          }
        }
      }
      up = !up;
    }

    // Format info for ECC L (01) + Mask 0 (000) -> 15-bit BCH: 0x77C4 (111011111000100)
    var fmt = 0x77c4;
    for (var fi = 0; fi < 15; fi++) {
      var fbit = Boolean((fmt >> fi) & 1);
      if (fi < 6) matrix[8][fi] = fbit;
      else if (fi < 8) matrix[8][fi + 1] = fbit;
      else matrix[8][size - 15 + fi] = fbit;

      if (fi < 8) matrix[size - 1 - fi][8] = fbit;
      else if (fi < 9) matrix[7][8] = fbit;
      else matrix[14 - fi][8] = fbit;
    }

    return matrix;
  }

  function renderQrSvg(text, pxSize) {
    var dim = pxSize || 180;
    var matrix = encodeQrMatrix(text);
    var count = matrix.length;
    var rects = '';
    for (var r = 0; r < count; r++) {
      for (var c = 0; c < count; c++) {
        if (matrix[r][c]) {
          rects += '<rect x="' + c + '" y="' + r + '" width="1" height="1" fill="#0B0F14"/>';
        }
      }
    }
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" width="' +
      dim +
      '" height="' +
      dim +
      '" viewBox="-2 -2 ' +
      (count + 4) +
      ' ' +
      (count + 4) +
      '" style="background:#ffffff; border-radius:10px;">' +
      rects +
      '</svg>'
    );
  }

  root.ScoreBoardQR = {
    renderQrSvg: renderQrSvg,
  };
})(typeof window !== 'undefined' ? window : globalThis);

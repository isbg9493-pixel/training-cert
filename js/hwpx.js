// js/hwpx.js — 서명등록부 한글(hwpx) 만들기 (OWPML 직접 생성 + JSZip)
// 단위: HWPUNIT = 1/7200인치, 1mm = 283.465
import { JSZIP_URL } from './config.js';

const MM = 283.465;
const mm = function (v) { return Math.round(v * MM); };
const NS_HP = 'http://www.hancom.co.kr/hwpml/2011/paragraph';
const NS_HC = 'http://www.hancom.co.kr/hwpml/2011/core';
const NS_HH = 'http://www.hancom.co.kr/hwpml/2011/head';
const NS_HS = 'http://www.hancom.co.kr/hwpml/2011/section';
const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes" ?>';

function x(s) {
  return String(s === undefined || s === null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
}

// ── header.xml ──
const LANGS = ['HANGUL', 'LATIN', 'HANJA', 'JAPANESE', 'OTHER', 'SYMBOL', 'USER'];
function fontfaces() {
  return '<hh:fontfaces itemCnt="7">' + LANGS.map(function (l) {
    return '<hh:fontface lang="' + l + '" fontCnt="1"><hh:font id="0" face="맑은 고딕" type="TTF" isEmbedded="0">' +
      '<hh:typeInfo familyType="FCAT_GOTHIC" weight="6" proportion="4" contrast="0" strokeVariation="1" armStyle="1" letterform="1" midline="1" xHeight="1"/>' +
      '</hh:font></hh:fontface>';
  }).join('') + '</hh:fontfaces>';
}
function border(id, type, fill) {
  const side = function (n) { return '<hh:' + n + ' type="' + type + '" width="0.12 mm" color="#000000"/>'; };
  return '<hh:borderFill id="' + id + '" threeD="0" shadow="0" centerLine="NONE" breakCellSeparateLine="0">' +
    '<hh:slash type="NONE" Crooked="0" isCounter="0"/><hh:backSlash type="NONE" Crooked="0" isCounter="0"/>' +
    side('leftBorder') + side('rightBorder') + side('topBorder') + side('bottomBorder') +
    '<hh:diagonal type="SOLID" width="0.1 mm" color="#000000"/>' +
    (fill ? '<hc:fillBrush><hc:winBrush faceColor="' + fill + '" hatchColor="#999999" alpha="0"/></hc:fillBrush>' : '') +
    '</hh:borderFill>';
}
function charPr(id, height, bold) {
  const all = function (tag, v) { return '<hh:' + tag + ' hangul="' + v + '" latin="' + v + '" hanja="' + v + '" japanese="' + v + '" other="' + v + '" symbol="' + v + '" user="' + v + '"/>'; };
  return '<hh:charPr id="' + id + '" height="' + height + '" textColor="#000000" shadeColor="none" useFontSpace="0" useKerning="0" symMark="NONE" borderFillIDRef="1">' +
    all('fontRef', 0) + all('ratio', 100) + all('spacing', 0) + all('relSz', 100) + all('offset', 0) +
    (bold ? '<hh:bold/>' : '') +
    '<hh:underline type="NONE" shape="SOLID" color="#000000"/><hh:strikeout shape="NONE" color="#000000"/>' +
    '<hh:outline type="NONE"/><hh:shadow type="NONE" color="#B2B2B2" offsetX="10" offsetY="10"/></hh:charPr>';
}
function paraPr(id, align) {
  const v = function (tag) { return '<hc:' + tag + ' value="0" unit="HWPUNIT"/>'; };
  return '<hh:paraPr id="' + id + '" tabPrIDRef="0" condense="0" fontLineHeight="0" snapToGrid="1" suppressLineNumbers="0" checked="0">' +
    '<hh:align horizontal="' + align + '" vertical="BASELINE"/>' +
    '<hh:heading type="NONE" idRef="0" level="0"/>' +
    '<hh:breakSetting breakLatinWord="KEEP_WORD" breakNonLatinWord="KEEP_WORD" widowOrphan="0" keepWithNext="0" keepLines="0" pageBreakBefore="0" lineWrap="BREAK"/>' +
    '<hh:autoSpacing eAsianEng="0" eAsianNum="0"/>' +
    '<hh:margin>' + v('intent') + v('left') + v('right') + v('prev') + v('next') + '</hh:margin>' +
    '<hh:lineSpacing type="PERCENT" value="130" unit="HWPUNIT"/>' +
    '<hh:border borderFillIDRef="1" offsetLeft="0" offsetRight="0" offsetTop="0" offsetBottom="0" connect="0" ignoreMargin="0"/>' +
    '</hh:paraPr>';
}
function headerXml() {
  return XML + '<hh:head xmlns:hh="' + NS_HH + '" xmlns:hc="' + NS_HC + '" version="1.4" secCnt="1">' +
    '<hh:beginNum page="1" footnote="1" endnote="1" pic="1" tbl="1" equation="1"/>' +
    '<hh:refList>' + fontfaces() +
    '<hh:borderFills itemCnt="3">' + border(1, 'NONE') + border(2, 'SOLID') + border(3, 'SOLID', '#EDEDED') + '</hh:borderFills>' +
    '<hh:charProperties itemCnt="4">' + charPr(0, 1000, false) + charPr(1, 2000, true) + charPr(2, 1000, true) + charPr(3, 900, false) + '</hh:charProperties>' +
    '<hh:tabProperties itemCnt="1"><hh:tabPr id="0" autoTabLeft="0" autoTabRight="0"/></hh:tabProperties>' +
    '<hh:paraProperties itemCnt="3">' + paraPr(0, 'LEFT') + paraPr(1, 'CENTER') + paraPr(2, 'RIGHT') + '</hh:paraProperties>' +
    '<hh:styles itemCnt="1"><hh:style id="0" type="PARA" name="바탕글" engName="Normal" paraPrIDRef="0" charPrIDRef="0" nextStyleIDRef="0" langID="1042" lockForm="0"/></hh:styles>' +
    '</hh:refList>' +
    '<hh:compatibleDocument targetProgram="HWP201X"><hh:layoutCompatibility/></hh:compatibleDocument>' +
    '<hh:docOption><hh:linkinfo path="" pageInherit="0" footnoteInherit="0"/></hh:docOption>' +
    '</hh:head>';
}

// ── section0.xml 조각 ──
let uid = 1000;
function nid() { return String(++uid); }

function para(text, opt) {
  opt = opt || {};
  return '<hp:p id="' + nid() + '" paraPrIDRef="' + (opt.para || 0) + '" styleIDRef="0" pageBreak="' + (opt.pageBreak ? 1 : 0) + '" columnBreak="0" merged="0">' +
    (opt.pre || '') +
    '<hp:run charPrIDRef="' + (opt.char || 0) + '">' + (opt.inner || (text !== undefined && text !== '' ? '<hp:t>' + x(text) + '</hp:t>' : '')) + '</hp:run></hp:p>';
}

function secPr() {
  return '<hp:run charPrIDRef="0"><hp:secPr id="" textDirection="HORIZONTAL" spaceColumns="1134" tabStop="8000" tabStopVal="4000" tabStopUnit="HWPUNIT" outlineShapeIDRef="0" memoShapeIDRef="0" textVerticalWidthHead="0" masterPageCnt="0">' +
    '<hp:grid lineGrid="0" charGrid="0" wonggojiFormat="0"/>' +
    '<hp:startNum pageStartsOn="BOTH" page="0" pic="0" tbl="0" equation="0"/>' +
    '<hp:visibility hideFirstHeader="0" hideFirstFooter="0" hideFirstMasterPage="0" border="SHOW_ALL" fill="SHOW_ALL" hideFirstPageNum="0" hideFirstEmptyLine="0" showLineNumber="0"/>' +
    '<hp:lineNumberShape restartType="0" countBy="0" distance="0" startNumber="0"/>' +
    '<hp:pagePr landscape="WIDELY" width="59528" height="84186" gutterType="LEFT_ONLY">' +
    '<hp:margin header="2834" footer="2834" gutter="0" left="' + mm(18) + '" right="' + mm(18) + '" top="' + mm(15) + '" bottom="' + mm(15) + '"/></hp:pagePr>' +
    '<hp:footNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="-1" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="283" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="EACH_COLUMN" beneathText="0"/></hp:footNotePr>' +
    '<hp:endNotePr><hp:autoNumFormat type="DIGIT" userChar="" prefixChar="" suffixChar=")" supscript="0"/><hp:noteLine length="14692344" type="SOLID" width="0.12 mm" color="#000000"/><hp:noteSpacing betweenNotes="0" belowLine="567" aboveLine="850"/><hp:numbering type="CONTINUOUS" newNum="1"/><hp:placement place="END_OF_DOCUMENT" beneathText="0"/></hp:endNotePr>' +
    '<hp:pageBorderFill type="BOTH" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '<hp:pageBorderFill type="EVEN" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '<hp:pageBorderFill type="ODD" borderFillIDRef="1" textBorder="PAPER" headerInside="0" footerInside="0" fillArea="PAPER"><hp:offset left="1417" right="1417" top="1417" bottom="1417"/></hp:pageBorderFill>' +
    '</hp:secPr><hp:ctrl><hp:colPr id="" type="NEWSPAPER" layout="LEFT" colCount="1" sameSz="1" sameGap="0"/></hp:ctrl></hp:run>';
}

// cell: {text|inner, width, height, head, align, char}
function cellXml(c, col, row) {
  const content = c.inner ? c.inner : (c.text !== undefined && c.text !== '' ? '<hp:t>' + x(c.text) + '</hp:t>' : '');
  return '<hp:tc name="" header="' + (c.headerRow ? 1 : 0) + '" hasMargin="0" protect="0" editable="0" dirty="0" borderFillIDRef="' + (c.head ? 3 : 2) + '">' +
    '<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">' +
    '<hp:p id="' + nid() + '" paraPrIDRef="' + (c.align === 'left' ? 0 : 1) + '" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' +
    '<hp:run charPrIDRef="' + (c.char !== undefined ? c.char : (c.head ? 2 : 0)) + '">' + content + '</hp:run></hp:p></hp:subList>' +
    '<hp:cellAddr colAddr="' + col + '" rowAddr="' + row + '"/><hp:cellSpan colSpan="1" rowSpan="1"/>' +
    '<hp:cellSz width="' + c.width + '" height="' + c.height + '"/>' +
    '<hp:cellMargin left="283" right="283" top="141" bottom="141"/></hp:tc>';
}
function tableXml(rows, repeatHeader) {
  const width = rows[0].reduce(function (s, c) { return s + c.width; }, 0);
  const height = rows.reduce(function (s, r) { return s + r[0].height; }, 0);
  return '<hp:tbl id="' + nid() + '" zOrder="0" numberingType="TABLE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" pageBreak="CELL" repeatHeader="' + (repeatHeader ? 1 : 0) + '" rowCnt="' + rows.length + '" colCnt="' + rows[0].length + '" cellSpacing="0" borderFillIDRef="2" noAdjust="0">' +
    '<hp:sz width="' + width + '" widthRelTo="ABSOLUTE" height="' + height + '" heightRelTo="ABSOLUTE" protect="0"/>' +
    '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="COLUMN" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:inMargin left="283" right="283" top="141" bottom="141"/>' +
    rows.map(function (r, ri) { return '<hp:tr>' + r.map(function (c, ci) { return cellXml(c, ci, ri); }).join('') + '</hp:tr>'; }).join('') +
    '</hp:tbl>';
}
function picXml(binId, w, h, pxW, pxH) {
  const id = nid();
  return '<hp:pic id="' + id + '" zOrder="1" numberingType="PICTURE" textWrap="TOP_AND_BOTTOM" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="' + id + '" reverse="0">' +
    '<hp:offset x="0" y="0"/><hp:orgSz width="' + w + '" height="' + h + '"/><hp:curSz width="' + w + '" height="' + h + '"/>' +
    '<hp:flip horizontal="0" vertical="0"/><hp:rotationInfo angle="0" centerX="' + Math.round(w / 2) + '" centerY="' + Math.round(h / 2) + '" rotateimage="1"/>' +
    '<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>' +
    '<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="' + w + '" y="0"/><hc:pt2 x="' + w + '" y="' + h + '"/><hc:pt3 x="0" y="' + h + '"/></hp:imgRect>' +
    '<hp:imgClip left="0" right="' + Math.round(pxW * 75) + '" top="0" bottom="' + Math.round(pxH * 75) + '"/>' +
    '<hp:inMargin left="0" right="0" top="0" bottom="0"/><hp:imgDim dimwidth="' + Math.round(pxW * 75) + '" dimheight="' + Math.round(pxH * 75) + '"/>' +
    '<hc:img binaryItemIDRef="' + binId + '" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/><hp:effects/>' +
    '<hp:sz width="' + w + '" widthRelTo="ABSOLUTE" height="' + h + '" heightRelTo="ABSOLUTE" protect="0"/>' +
    '<hp:pos treatAsChar="1" affectLSpacing="0" flowWithText="1" allowOverlap="0" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="TOP" horzAlign="LEFT" vertOffset="0" horzOffset="0"/>' +
    '<hp:outMargin left="0" right="0" top="0" bottom="0"/><hp:shapeComment>서명</hp:shapeComment></hp:pic>';
}

function b64Size(dataUrl) {
  // PNG IHDR에서 가로·세로 읽기
  const b = atob(dataUrl.split(',')[1].slice(0, 44));
  const u = function (i) { return (b.charCodeAt(i) << 24 | b.charCodeAt(i + 1) << 16 | b.charCodeAt(i + 2) << 8 | b.charCodeAt(i + 3)) >>> 0; };
  return { w: u(16) || 300, h: u(20) || 120 };
}

// info: {school, title, when, place, instructor, manager, summary}
// people: [{no, name, category, sig(dataURL|null), signedAt}]
export function buildHwpxParts(info, people) {
  uid = 1000;
  const bins = [];
  const W = { no: mm(9), name: mm(30), sig: mm(48) }; // 한 묶음 87mm × 2 = 174mm
  const ROW_H = mm(14), HEAD_H = mm(8);
  const SIG_MAX_W = mm(42), SIG_MAX_H = mm(11);

  const infoRows = [
    ['연 수 명', info.title], ['일    시', info.when], ['장    소', info.place || ''],
    ['강    사', info.instructor || ''], ['서명 현황', info.summary]
  ].map(function (r) {
    return [{ text: r[0], width: mm(30), height: mm(9), head: true }, { text: r[1], width: mm(144), height: mm(9), align: 'left' }];
  });

  function sigCell(p) {
    if (!p || !p.sig) return { text: p ? '' : '', width: W.sig, height: ROW_H };
    const n = bins.length + 1, id = 'image' + n;
    bins.push({ id: id, href: 'BinData/' + id + '.png', data: p.sig.split(',')[1] });
    const s = b64Size(p.sig);
    const r = Math.min(SIG_MAX_W / s.w, SIG_MAX_H / s.h);
    return { inner: picXml(id, Math.round(s.w * r), Math.round(s.h * r), s.w, s.h), width: W.sig, height: ROW_H };
  }
  const head = function () {
    return { text: '', width: 0, height: HEAD_H, head: true, headerRow: true };
  };
  const headRow = ['번호', '성명', '서명', '번호', '성명', '서명'].map(function (t, i) {
    const h = head(); h.text = t; h.width = [W.no, W.name, W.sig][i % 3]; return h;
  });
  const half = Math.ceil(people.length / 2);
  const rows = [headRow];
  for (let i = 0; i < Math.max(half, 1); i++) {
    const a = people[i], b = people[i + half];
    rows.push([
      { text: a ? a.no : '', width: W.no, height: ROW_H }, { text: a ? (a.position ? a.position + ' ' : '') + a.name : '', width: W.name, height: ROW_H }, sigCell(a),
      { text: b ? b.no : '', width: W.no, height: ROW_H }, { text: b ? (b.position ? b.position + ' ' : '') + b.name : '', width: W.name, height: ROW_H }, sigCell(b)
    ]);
  }

  const body =
    '<hp:p id="' + nid() + '" paraPrIDRef="1" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">' + secPr() +
    '<hp:run charPrIDRef="1"><hp:t>교내 연수 서명 등록부</hp:t></hp:run></hp:p>' +
    para('') +
    para('', { inner: tableXml(infoRows, false) }) +
    para('') +
    para('', { inner: tableXml(rows, true) }) +
    para('') +
    para(info.school + (info.manager ? '  ·  연수 담당 ' + info.manager : ''), { para: 2, char: 3 });

  const section = XML + '<hs:sec xmlns:hs="' + NS_HS + '" xmlns:hp="' + NS_HP + '" xmlns:hc="' + NS_HC + '" xmlns:hh="' + NS_HH + '">' + body + '</hs:sec>';

  const hpf = XML + '<opf:package xmlns:opf="http://www.idpf.org/2007/opf/" xmlns:dc="http://purl.org/dc/elements/1.1/" version="" unique-identifier="" id="">' +
    '<opf:metadata><opf:title>' + x(info.title + ' 서명 등록부') + '</opf:title><opf:language>ko</opf:language></opf:metadata>' +
    '<opf:manifest><opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>' +
    '<opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>' +
    '<opf:item id="settings" href="settings.xml" media-type="application/xml"/>' +
    bins.map(function (b) { return '<opf:item id="' + b.id + '" href="' + b.href + '" media-type="image/png" isEmbeded="1"/>'; }).join('') +
    '</opf:manifest><opf:spine><opf:itemref idref="header" linear="yes"/><opf:itemref idref="section0" linear="yes"/></opf:spine></opf:package>';

  return {
    mimetype: 'application/hwp+zip',
    'version.xml': XML + '<hv:HCFVersion xmlns:hv="http://www.hancom.co.kr/hwpml/2011/version" tagetApplication="WORDPROCESSOR" major="5" minor="1" micro="0" buildNumber="1" os="1" xmlVersion="1.4" application="Hancom Office Hangul" appVersion="11, 0, 0, 0"/>',
    'META-INF/container.xml': XML + '<ocf:container xmlns:ocf="urn:oasis:names:tc:opendocument:xmlns:container" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf"><ocf:rootfiles><ocf:rootfile full-path="Contents/content.hpf" media-type="application/hwpml-package+xml"/></ocf:rootfiles></ocf:container>',
    'META-INF/manifest.xml': XML + '<odf:manifest xmlns:odf="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"/>',
    'Contents/content.hpf': hpf,
    'Contents/header.xml': headerXml(),
    'Contents/section0.xml': section,
    'settings.xml': XML + '<ha:HWPApplicationSetting xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:config="urn:oasis:names:tc:opendocument:xmlns:config:1.0"><ha:CaretPosition listIDRef="0" paraIDRef="0" pos="0"/></ha:HWPApplicationSetting>',
    'Preview/PrvText.txt': info.title + ' 서명 등록부',
    bins: bins
  };
}

export async function downloadHwpx(info, people, filename) {
  const mod = await import(JSZIP_URL);
  const JSZip = mod.default || mod;
  const parts = buildHwpxParts(info, people);
  const zip = new JSZip();
  zip.file('mimetype', parts.mimetype, { compression: 'STORE', createFolders: false });
  Object.keys(parts).forEach(function (k) {
    if (k === 'mimetype' || k === 'bins') return;
    zip.file(k, parts[k], { createFolders: false });
  });
  parts.bins.forEach(function (b) { zip.file(b.href, b.data, { base64: true, createFolders: false }); });
  const blob = await zip.generateAsync({ type: 'blob', mimeType: 'application/hwp+zip', compression: 'DEFLATE' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename.replace(/[\\/:*?"<>|]/g, ' ') + '.hwpx'; a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); }, 3000);
}

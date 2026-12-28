/**
 * Builds the three rich HTML documentation pages from the Markdown sources:
 * README.html, USER_GUIDE.html and docs/SOP.html.
 *
 * Each page is self-contained content plus shared assets in docs/assets. VDO
 * training uses short MP4 screen recordings stored in docs/assets/videos. Each
 * chapter button switches the real video, and the transcript stays available as
 * a fallback below the player.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const todayBuilt = () =>
  new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date());
const DOCS_REPO_URL = 'https://github.com/Saengtian/gas-ffm-npi-ops/blob/HEAD/';
const GAS_DOC_OUTPUTS = {
  readme: 'DocReadme.html',
  'user-guide': 'DocUserGuide.html',
  sop: 'DocSop.html'
};
const VIDEO_CHUNK_SIZE = 4000;
const DOCS_CSS = readFileSync(join(ROOT, 'docs/assets/docs.css'), 'utf8').replace(/<\/style/gi, '<\\/style');
const DOCS_JS = readFileSync(join(ROOT, 'docs/assets/docs.js'), 'utf8').replace(/<\/script/gi, '<\\/script');

const UI = {
  en: {
    skip: 'Skip to content',
    searchPlaceholder: 'Search this document…',
    searchHint: 'Press / to search',
    searchStatus: '{n} section(s) match',
    noResults: 'No sections match “{q}”. Try a shorter word.',
    clearSearch: 'Clear search',
    themeLabel: 'Switch light or dark theme',
    printLabel: 'Print this document',
    menuLabel: 'Contents',
    docsLabel: 'Documents',
    onThisPage: 'On this page',
    markdownSource: 'Markdown source',
    generated: 'Generated {date}',
    vdoEyebrow: 'VDO TRAINING',
    vdoChapters: 'chapters',
    vdoVideoType: 'Screen recordings',
    vdoTranscript: 'Transcript fallback and chapter notes',
    vdoFallbackNote: 'If a video cannot play, read the transcript below.',
    vdoPrev: 'Previous chapter',
    vdoNext: 'Next chapter',
    vdoChapterList: 'Training chapters',
    copy: 'Copy',
    copied: 'Copied',
    tocToggle: 'Open or close contents',
    tocEmpty: 'No matching headings',
    backToTop: 'Back to top',
    footerNote: 'FFM NPI Ops documentation · NMB-Minebea Thai Ltd.'
  },
  th: {
    skip: 'ข้ามไปเนื้อหา',
    searchPlaceholder: 'ค้นหาในเอกสารนี้…',
    searchHint: 'กด / เพื่อค้นหา',
    searchStatus: 'พบ {n} หัวข้อที่ตรงกัน',
    noResults: 'ไม่พบหัวข้อที่ตรงกับ “{q}” ลองใช้คำที่สั้นลง',
    clearSearch: 'ล้างการค้นหา',
    themeLabel: 'สลับโหมดสว่างและมืด',
    printLabel: 'พิมพ์เอกสารนี้',
    menuLabel: 'สารบัญ',
    docsLabel: 'เอกสาร',
    onThisPage: 'ในหน้านี้',
    markdownSource: 'ไฟล์ Markdown ต้นฉบับ',
    generated: 'สร้างเมื่อ {date}',
    vdoEyebrow: 'VDO TRAINING',
    vdoChapters: 'บท',
    vdoVideoType: 'วิดีโอสาธิตจากหน้าจอ',
    vdoTranscript: 'บทพูดและบันทึกแต่ละบท (สำรอง)',
    vdoFallbackNote: 'หากวิดีโอเล่นไม่ได้ ให้อ่านบทพูดด้านล่าง',
    vdoPrev: 'บทก่อนหน้า',
    vdoNext: 'บทถัดไป',
    vdoChapterList: 'บทฝึกอบรม',
    copy: 'คัดลอก',
    copied: 'คัดลอกแล้ว',
    tocToggle: 'เปิดหรือปิดสารบัญ',
    tocEmpty: 'ไม่พบหัวข้อที่ตรงกัน',
    backToTop: 'กลับขึ้นด้านบน',
    footerNote: 'เอกสาร FFM NPI Ops · NMB-Minebea Thai Ltd.'
  }
};

const DOCS = [
  {
    key: 'readme',
    source: 'README.md',
    output: 'README.html',
    lang: 'en',
    eyebrow: 'DOCUMENTATION · README',
    title: 'FFM NPI Ops',
    lead:
      'A single live command center for FDB fan-assembly NPI programs at NMB-Minebea Thai Ltd. Programs, tasks, production, gates, cost saving, feedback and reports share one state.',
    badges: ['English', 'Web app guide', '9 gates · 16 views'],
    primaryAction: { label: 'Play VDO training', href: '#vdo-training' },
    secondaryAction: { label: 'Open User guide', href: 'USER_GUIDE.html' },
    sourceLink: { label: 'README.md', href: 'README.md' },
    vdo: {
      title: 'Use FFM NPI Ops with confidence',
      lead: 'Five short chapters show the daily flow from Scope to Sign-off, plus how to read KPI cards and recover data. Choose a chapter to play its screen recording.',
      videoUrl: '',
      chapters: [
        {
          title: 'Start with scope',
          text: 'Set Portfolio, Family, Model, Phase, Side and Process before you read any number. The scope bar filters nearly every view.',
          caption: 'Scope first: every KPI, report and queue follows the filters you set.',
          duration: 7
        },
        {
          title: 'Read the KPI board',
          text: 'Open Program Overview for FPY, Final Yield, Line Efficiency, Shipment to MIH, Customer Claims and Annual Cost Saving. Click a card to open its deep dive.',
          caption: 'Settings can hide cards, set targets and drag cards into a new order.',
          duration: 7
        },
        {
          title: 'Clear your morning queue',
          text: 'Open Tasks & AIL → My Actions and pick your owner. Clear Blocked gate, Owed signature and Overdue task first.',
          caption: 'Each action links back to its source view, so you fix the cause there.',
          duration: 7
        },
        {
          title: 'Sign a gate safely',
          text: 'Open Gate Sign-Off, tick exit criteria, attach Drive evidence and record your own decision. Approve & Lock opens when every required role has signed.',
          caption: 'Your Google account is the signer. The Sign-off Ledger is the audit record.',
          duration: 8
        },
        {
          title: 'Recover without panic',
          text: 'If another user saved first, the save is refused and your draft stays in this browser. Use State history or Backup / Restore when you need an older copy.',
          caption: 'A restore writes a new revision and keeps a Drive snapshot first.',
          duration: 8
        }
      ]
    }
  },
  {
    key: 'user-guide',
    source: 'USER_GUIDE.md',
    output: 'USER_GUIDE.html',
    lang: 'th',
    eyebrow: 'คู่มืออ้างอิงฉบับเต็ม · ภาษาไทย',
    title: 'คู่มือการใช้งาน FFM NPI Ops',
    lead:
      'คู่มือทีละหน้าสำหรับ NPI engineer และผู้เกี่ยวข้อง ตั้งแต่เริ่มตั้งขอบเขต ไปจนถึงการเซ็น gate การอ่าน KPI และการกู้คืนข้อมูล',
    badges: ['ภาษาไทย', '17 หน้าในแอป', '9 gate มาตรฐาน'],
    primaryAction: { label: 'เล่น VDO ฝึกอบรม', href: '#vdo-training' },
    secondaryAction: { label: 'เปิด README', href: 'README.html' },
    sourceLink: { label: 'USER_GUIDE.md', href: 'USER_GUIDE.md' },
    vdo: {
      title: 'ใช้งาน FFM NPI Ops ทีละขั้น',
      lead: 'วิดีโอสาธิตจากหน้าจอ 5 บท ครอบคลุมตั้งขอบเขต อ่าน KPI คิวงานเช้า การเซ็น gate และการดูแลข้อมูล เลือกบทเพื่อเล่นได้ทันที',
      videoUrl: '',
      chapters: [
        {
          title: 'เริ่มจากขอบเขต',
          text: 'ตั้ง Portfolio, Family, Model, Phase, Side และ Process ให้ตรงกับงานของคุณก่อนอ่านตัวเลขหรือออกรายงาน',
          caption: 'ขอบเขตเป็นตัวกรองกลางที่ทุกหน้าใช้ร่วมกัน',
          duration: 7
        },
        {
          title: 'อ่านการ์ด KPI',
          text: 'เปิด Program Overview เพื่อดู FPY, Final Yield, Line Efficiency, Shipment to MIH, Customer Claims และ Annual Cost Saving คลิกการ์ดเพื่อเจาะลึก',
          caption: 'ใน Settings เลือกเปิด/ปิดการ์ด ตั้งเป้า และลากเรียงลำดับการ์ดได้',
          duration: 7
        },
        {
          title: 'คิวงานทุกเช้า',
          text: 'เปิด Tasks & AIL → My Actions เลือก Owner ของคุณ แล้วจัดการ Blocked gate → Owed signature → Overdue task ก่อน',
          caption: 'คลิกลิงก์ในแต่ละรายการเพื่อไปแก้ที่หน้าต้นทาง',
          duration: 7
        },
        {
          title: 'เซ็น gate ให้ครบ',
          text: 'เปิด Gate Sign-Off เลือกโปรแกรมและ line ติ๊ก exit criteria แนบหลักฐาน Drive แล้วบันทึก decision ของตัวเอง เมื่อครบกด Approve & Lock',
          caption: 'ชื่อผู้เซ็นมาจากบัญชี Google ของคุณ แก้หรือลบลายเซ็นของผู้อื่นไม่ได้',
          duration: 8
        },
        {
          title: 'บันทึกและกู้คืนข้อมูล',
          text: 'ถ้ามีคนอื่นบันทึกก่อน ระบบจะปฏิเสธการบันทึกและเก็บสำเนาไว้ในเบราว์เซอร์ ใช้ State history หรือ Backup / Restore เมื่อต้องย้อนกลับ',
          caption: 'ก่อน restore ระบบเขียน snapshot ลง Drive เสมอ และบันทึกเป็น revision ใหม่',
          duration: 8
        }
      ]
    }
  },
  {
    key: 'sop',
    source: 'docs/SOP.md',
    output: 'docs/SOP.html',
    lang: 'en',
    eyebrow: 'SOP · ROLE-BASED PROCEDURES',
    title: 'Standard Operating Procedure',
    lead:
      'Who does what, the step-by-step procedure for every part of the app, and how to recover when something goes wrong. Screen labels are given in English, as the app displays them.',
    badges: ['English', 'Role-based', 'Recovery-ready'],
    primaryAction: { label: 'Play VDO training', href: '#vdo-training' },
    secondaryAction: { label: 'Open README', href: '../README.html' },
    sourceLink: { label: 'docs/SOP.md', href: '../docs/SOP.md' },
    vdo: {
      title: 'Follow the SOP step by step',
      lead: 'Five short chapters walk through the daily start of shift, gate sign-off, Cpk data rules, reporting and recovery. Pick a chapter to play its screen recording.',
      videoUrl: '',
      chapters: [
        {
          title: 'Daily start of shift',
          text: 'Sign in as yourself, set the scope bar, open My Actions and clear Blocked gate, Owed signature, Overdue task, Stale case and Data gap in that order.',
          caption: 'Check Settings → Signed in as if you are unsure which account is active.',
          duration: 7
        },
        {
          title: 'Gate sign-off procedure',
          text: 'Select program, gate and line. Tick exit criteria, link tasks, attach Drive evidence and record each approver decision. Lock only when every role has signed.',
          caption: 'A Rejected or open Conditional decision blocks the lock.',
          duration: 8
        },
        {
          title: 'Master specs and Cpk data',
          text: 'A measurement uses the latest spec effective on its date and freezes those limits. Provisional limits are shown but excluded from the Cpk ≥ 1.33 share.',
          caption: 'Import a spec file with Merge or Replace all; measured Cpk records are never deleted.',
          duration: 8
        },
        {
          title: 'Production and quality records',
          text: 'Log each process with input, planned hours, defect rows and downtime. Defect modes auto-register in Internal FACA and stay separate from customer claims.',
          caption: 'Fix data at the source, then confirm the item clears in Data Quality and My Actions.',
          duration: 7
        },
        {
          title: 'Reports, backup and recovery',
          text: 'Build the FY YTD report in Reports & Snapshots, take a manual backup before a restore, and verify the new Sheet revision after recovery.',
          caption: 'State history keeps five prior revisions; restoring writes a new revision.',
          duration: 8
        }
      ]
    }
  }
];

const VDO_VIDEO_FILES = {
  readme: [
    'training-scope.mp4',
    'training-kpi-board.mp4',
    'training-daily-actions.mp4',
    'training-gate-signoff.mp4',
    'training-recovery-backup.mp4'
  ],
  'user-guide': [
    'training-scope.mp4',
    'training-kpi-board.mp4',
    'training-daily-actions.mp4',
    'training-gate-signoff.mp4',
    'training-recovery-backup.mp4'
  ],
  sop: [
    'training-daily-actions.mp4',
    'training-gate-signoff.mp4',
    'training-cpk-specs.mp4',
    'training-production-quality.mp4',
    'training-reports-recovery.mp4'
  ]
};

const VDO_VIDEO_SECONDS = {
  readme: [6.4, 5.77, 7.83, 8.1, 9.3],
  'user-guide': [6.4, 5.77, 7.83, 8.1, 9.3],
  sop: [7.83, 8.1, 7.5, 10.93, 14.27]
};

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const escapeAttr = escapeHtml;

const formatTime = (seconds) => {
  const total = Math.max(0, Math.round(seconds));
  const min = Math.floor(total / 60);
  const sec = String(total % 60).padStart(2, '0');
  return `${min}:${sec}`;
};

const slugify = (text) =>
  String(text)
    .normalize('NFKC')
    .toLowerCase()
    .replace(/&/g, '')
    .replace(/[^\p{L}\p{M}\p{N}\s-]/gu, '')
    .trim()
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-') || 'section';

function resolveDocPath(base, path) {
  const parts = (base ? `${base}/` : '').split('/').filter(Boolean);
  path.split('/').forEach((part) => {
    if (!part || part === '.') return;
    if (part === '..') parts.pop();
    else parts.push(part);
  });
  return parts.join('/');
}

function relativeOut(targetPath, doc) {
  const fromOutputDir = doc.output.includes('/') ? doc.output.slice(0, doc.output.lastIndexOf('/')) : '';
  const fromParts = fromOutputDir.split('/').filter(Boolean);
  const toParts = targetPath.split('/').filter(Boolean);
  let shared = 0;
  while (shared < fromParts.length && fromParts[shared] === toParts[shared]) shared += 1;
  return (
    [...fromParts.slice(shared).map(() => '..'), ...toParts.slice(shared)].join('/') || targetPath
  );
}

function outputForSource(resolved) {
  return resolved === 'README.md'
    ? 'README.html'
    : resolved === 'USER_GUIDE.md'
      ? 'USER_GUIDE.html'
      : resolved === 'docs/SOP.md'
        ? 'docs/SOP.html'
        : resolved;
}

function docKeyForOutput(output) {
  const clean = String(output).replace(/^\.\.\//, '');
  const found = DOCS.find((item) => item.output === clean);
  return found ? found.key : '';
}

function gasDocHref(href) {
  const key = docKeyForOutput(href);
  return key ? `?doc=${key}` : href;
}

function mapHref(href, doc) {
  if (/^(https?:|mailto:|tel:|#|data:)/i.test(href)) return href;
  const [rawPath, hash] = href.split('#');
  const fromSourceDir = doc.source.includes('/') ? doc.source.slice(0, doc.source.lastIndexOf('/')) : '';
  const resolved = resolveDocPath(fromSourceDir, rawPath);
  const mapped = outputForSource(resolved);
  const suffix = hash ? `#${hash}` : '';
  if (doc.gas) {
    const key = docKeyForOutput(mapped);
    return key ? `?doc=${key}${suffix}` : DOCS_REPO_URL + resolved + suffix;
  }
  return relativeOut(mapped, doc) + suffix;
}

function renderInline(raw, doc) {
  let text = escapeHtml(raw);
  const stash = [];
  const keep = (html) => {
    const token = `\u0000KEEP${stash.length}\u0000`;
    stash.push(html);
    return token;
  };
  text = text.replace(/`([^`]+)`/g, (_, code) => keep(`<code>${code}</code>`));
  text = text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, href) => {
    const cleanHref = href.trim().replace(/&amp;/g, '&');
    const target = mapHref(cleanHref, doc);
    const external = /^(https?:|mailto:)/i.test(cleanHref);
    return keep(
      `<a href="${escapeAttr(target)}"${external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${label}</a>`
    );
  });
  text = text.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  text = text.replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<em>$2</em>');
  let changed = true;
  while (changed) {
    changed = false;
    text = text.replace(/\u0000KEEP(\d+)\u0000/g, (_, index) => {
      changed = true;
      return stash[Number(index)];
    });
  }
  return text;
}

function renderMarkdown(markdown, doc, ui) {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const parts = [];
  const toc = [];
  const headingIds = [];
  const slugCounts = new Map();
  let title = '';
  let sectionOpen = false;

  const uniqueSlug = (text) => {
    const base = slugify(text);
    const count = slugCounts.get(base) || 0;
    slugCounts.set(base, count + 1);
    return count === 0 ? base : `${base}-${count + 1}`;
  };
  const closeSection = () => {
    if (sectionOpen) {
      parts.push('</section>');
      sectionOpen = false;
    }
  };
  const isBlockStart = (line) =>
    /^```/.test(line) ||
    /^#{1,6}\s+/.test(line) ||
    /^---+\s*$/.test(line) ||
    /^\|/.test(line) ||
    /^\s*([-*]|\d+\.)\s+/.test(line);
  const splitRow = (line) =>
    line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    if (/^```/.test(line)) {
      const lang = line.replace(/^```/, '').trim();
      const code = [];
      i += 1;
      while (i < lines.length && !/^```/.test(lines[i])) {
        code.push(lines[i]);
        i += 1;
      }
      i += 1;
      parts.push(
        `<div class="code-card"><div class="code-head"><span>${escapeHtml(lang || 'text')}</span>` +
          `<button type="button" class="copy-btn" data-copy>${escapeHtml(ui.copy)}</button></div>` +
          `<pre><code>${escapeHtml(code.join('\n'))}</code></pre></div>`
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const rawText = heading[2].trim();
      const plainText = rawText.replace(/`/g, '').replace(/\*\*/g, '');
      if (level === 1) {
        if (!title) title = plainText;
        i += 1;
        continue;
      }
      const id = uniqueSlug(plainText);
      const htmlText = renderInline(rawText, doc);
      const tag = level === 2 ? 'h2' : level === 3 ? 'h3' : 'h4';
      if (level === 2) {
        closeSection();
        parts.push(`<section class="doc-section" data-section="${escapeAttr(id)}">`);
        sectionOpen = true;
      }
      parts.push(`<${tag} id="${escapeAttr(id)}">${htmlText}</${tag}>`);
      headingIds.push({ id, level, text: plainText });
      if (level === 2 || level === 3) {
        toc.push({ id, level, text: plainText });
      }
      i += 1;
      continue;
    }

    if (/^---+\s*$/.test(line)) {
      parts.push('<hr>');
      i += 1;
      continue;
    }

    if (/^\|/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}/.test(lines[i + 1])) {
      const headers = splitRow(line);
      i += 2;
      const rows = [];
      while (i < lines.length && /^\|/.test(lines[i])) {
        rows.push(splitRow(lines[i]));
        i += 1;
      }
      parts.push(
        `<div class="table-scroll"><table><thead><tr>${headers
          .map((cell) => `<th>${renderInline(cell, doc)}</th>`)
          .join('')}</tr></thead><tbody>${rows
          .map(
            (cells) =>
              `<tr>${cells.map((cell) => `<td>${renderInline(cell, doc)}</td>`).join('')}</tr>`
          )
          .join('')}</tbody></table></div>`
      );
      continue;
    }

    const listStart = line.match(/^\s*([-*]|\d+\.)\s+(.*)$/);
    if (listStart) {
      const ordered = /\d+\./.test(listStart[1]);
      const startNumber = ordered ? Number.parseInt(listStart[1], 10) || 1 : 1;
      const items = [];
      while (i < lines.length) {
        const item = lines[i].match(/^\s*([-*]|\d+\.)\s+(.*)$/);
        if (item) {
          items.push(item[2].trim());
          i += 1;
          while (
            i < lines.length &&
            lines[i].trim() !== '' &&
            !isBlockStart(lines[i]) &&
            /^\s+/.test(lines[i])
          ) {
            items[items.length - 1] += ` ${lines[i].trim()}`;
            i += 1;
          }
          continue;
        }
        break;
      }
      const tag = ordered ? 'ol' : 'ul';
      const startAttr = ordered && startNumber !== 1 ? ` start="${startNumber}"` : '';
      parts.push(
        `<${tag}${startAttr}>${items
          .map((item) => `<li>${renderInline(item, doc)}</li>`)
          .join('')}</${tag}>`
      );
      continue;
    }

    if (line.trim() === '') {
      i += 1;
      continue;
    }

    const paragraph = [];
    while (i < lines.length && lines[i].trim() !== '' && !isBlockStart(lines[i])) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    if (paragraph.length === 0) {
      paragraph.push(lines[i].trim());
      i += 1;
    }
    parts.push(`<p>${renderInline(paragraph.join(' '), doc)}</p>`);
  }

  closeSection();
  return { title, html: parts.join('\n'), toc, headingIds };
}

function renderToc(toc) {
  return toc
    .map(
      (item) =>
        `<a class="toc-link toc-level-${item.level}" href="#${escapeAttr(item.id)}">${escapeHtml(item.text)}</a>`
    )
    .join('\n');
}

function renderVdo(doc, ui) {
  const vdo = doc.vdo;
  const files = VDO_VIDEO_FILES[doc.key] || [];
  const seconds = VDO_VIDEO_SECONDS[doc.key] || [];
  const durationOf = (chapter, index) =>
    Number(seconds[index]) > 0 ? Number(seconds[index]) : chapter.duration;
  const total = vdo.chapters.reduce((sum, chapter, index) => sum + durationOf(chapter, index), 0);
  const srcFor = (index) => (doc.gas ? files[index] : relativeOut(`docs/assets/videos/${files[index]}`, doc));
  const firstSrc = srcFor(0);
  const chapterButtons = vdo.chapters
    .map((chapter, index) => {
      const duration = durationOf(chapter, index);
      const src = srcFor(index);
      return (
        `<button type="button" class="vdo-chapter" role="tab" aria-selected="${index === 0 ? 'true' : 'false'}" data-vdo-chapter="${index}" data-video-src="${escapeAttr(src)}" data-vdo-title="${escapeAttr(chapter.title)}" data-vdo-caption="${escapeAttr(chapter.caption)}">` +
        `<span class="vdo-chapter-num">${String(index + 1).padStart(2, '0')}</span>` +
        `<span class="vdo-chapter-title">${escapeHtml(chapter.title)}</span>` +
        `<span class="vdo-chapter-dur">${formatTime(duration)}</span>` +
        `</button>`
      );
    })
    .join('');
  const transcript = vdo.chapters
    .map((chapter, index) => {
      const duration = durationOf(chapter, index);
      return `<li><div class="transcript-head"><strong>${String(index + 1).padStart(2, '0')} · ${escapeHtml(
        chapter.title
      )}</strong><span>${formatTime(duration)}</span></div><p>${escapeHtml(
        chapter.text
      )}</p><p class="transcript-caption">${escapeHtml(chapter.caption)}</p></li>`;
    })
    .join('');
  const first = vdo.chapters[0];
  return `<section class="vdo-panel" id="vdo-training" aria-labelledby="vdo-title">
  <div class="vdo-intro">
    <div>
      <p class="eyebrow"><span class="rec-dot" aria-hidden="true"></span>${escapeHtml(ui.vdoEyebrow)}</p>
      <h2 id="vdo-title">${escapeHtml(vdo.title)}</h2>
      <p class="vdo-lead">${escapeHtml(vdo.lead)}</p>
    </div>
    <div class="vdo-meta">
      <span class="vdo-pill">▶ ${vdo.chapters.length} ${escapeHtml(ui.vdoChapters)}</span>
      <span class="vdo-pill">${formatTime(total)}</span>
      <span class="vdo-pill">${escapeHtml(ui.vdoVideoType)}</span>
    </div>
  </div>
  <div class="vdo-card has-video" data-vdo>
    <div class="vdo-video-wrap">
      <video class="vdo-real-video" id="vdo-video" controls playsinline preload="metadata" width="1280" height="720" aria-label="${escapeAttr(first.title)} · ${escapeAttr(ui.vdoVideoType)}">
        <source${doc.gas ? '' : ` src="${escapeAttr(firstSrc)}"`} type="video/mp4">
        <p>${escapeHtml(ui.vdoFallbackNote)}</p>
      </video>
    </div>
    <div class="vdo-controls">
      <button type="button" class="vdo-btn" data-vdo-prev aria-label="${escapeAttr(ui.vdoPrev)}" title="${escapeAttr(ui.vdoPrev)}" disabled>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M19 20 9 12l10-8v16Z"/><path d="M5 19V5"/></svg>
      </button>
      <button type="button" class="vdo-btn" data-vdo-next aria-label="${escapeAttr(ui.vdoNext)}" title="${escapeAttr(ui.vdoNext)}">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 4 10 8-10 8V4Z"/><path d="M19 5v14"/></svg>
      </button>
      <div class="vdo-now">
        <span class="vdo-step" data-vdo-step>01 / ${String(vdo.chapters.length).padStart(2, '0')}</span>
        <strong data-vdo-title>${escapeHtml(first.title)}</strong>
        <span data-vdo-caption>${escapeHtml(first.caption)}</span>
      </div>
    </div>
    <div class="vdo-chapter-list" role="tablist" aria-label="${escapeAttr(ui.vdoChapterList)}">${chapterButtons}</div>
  </div>
  <p class="vdo-fallback-note">${escapeHtml(ui.vdoFallbackNote)}</p>
  <details class="vdo-transcript" id="vdo-transcript">
    <summary>${escapeHtml(ui.vdoTranscript)}</summary>
    <ol class="transcript-list">${transcript}</ol>
  </details>
</section>`;
}

function renderHero(doc, stats) {
  const badges = doc.badges.map((badge) => `<li>${escapeHtml(badge)}</li>`).join('');
  const secondary = doc.secondaryAction
    ? `<a class="btn btn-ghost" href="${escapeAttr(doc.secondaryAction.href)}">${escapeHtml(
        doc.secondaryAction.label
      )}</a>`
    : '';
  return `<header class="hero">
  <div class="hero-copy">
    <p class="eyebrow">${escapeHtml(doc.eyebrow)}</p>
    <h1>${escapeHtml(doc.title)}</h1>
    <p class="hero-lead">${escapeHtml(doc.lead)}</p>
    <div class="hero-actions">
      <a class="btn btn-primary" href="${escapeAttr(doc.primaryAction.href)}"><span aria-hidden="true">▶</span> ${escapeHtml(
        doc.primaryAction.label
      )}</a>
      ${secondary}
    </div>
    <ul class="hero-badges" aria-label="Summary">${badges}<li>${stats.sections} sections</li></ul>
  </div>
  <div class="hero-visual" aria-hidden="true">
    <div class="mock-window">
      <div class="mock-bar"><span></span><span></span><span></span><em>FFM NPI Ops</em></div>
      <div class="mock-body">
        <div class="mock-nav"><i></i><i></i><i></i><i class="active"></i><i></i><i></i></div>
        <div class="mock-main">
          <div class="mock-head"><b>KPI Results Summary</b><span>FY2026</span></div>
          <div class="mock-kpis">
            <div class="mock-kpi"><small>FPY</small><strong>98.4%</strong><span class="ok">On target</span></div>
            <div class="mock-kpi"><small>FY</small><strong>99.2%</strong><span class="warn">Watch</span></div>
            <div class="mock-kpi"><small>Efficiency</small><strong>92.1%</strong><span class="ok">On target</span></div>
          </div>
          <div class="mock-chart"><span style="height:35%"></span><span style="height:58%"></span><span style="height:46%"></span><span style="height:76%"></span><span style="height:68%"></span><span style="height:88%"></span><span style="height:80%"></span></div>
          <div class="mock-gates"><i>G1</i><i>G2</i><i>G3</i><i class="on">G4</i><i>G5</i><i>G6</i><i>G7</i><i>G8</i><i>G9</i></div>
        </div>
      </div>
    </div>
  </div>
</header>`;
}

const videoFileChunksCache = new Map();
function videoFileChunks(file) {
  if (!videoFileChunksCache.has(file)) {
    const base64 = readFileSync(join(ROOT, 'docs/assets/videos', file)).toString('base64');
    const chunks = [];
    for (let offset = 0; offset < base64.length; offset += VIDEO_CHUNK_SIZE) {
      const prefix = offset === 0 ? 'data:video/mp4;base64,' : '';
      chunks.push(prefix + base64.slice(offset, offset + VIDEO_CHUNK_SIZE));
    }
    videoFileChunksCache.set(file, chunks);
  }
  return videoFileChunksCache.get(file);
}

function renderVideoMap(doc) {
  const files = VDO_VIDEO_FILES[doc.key] || [];
  const entries = files.map((file) => {
    const chunks = videoFileChunks(file).map((chunk) => `    ${JSON.stringify(chunk)}`);
    return `  ${JSON.stringify(file)}: [\n${chunks.join(',\n')}\n  ]`;
  });
  return `{\n${entries.join(',\n')}\n}`;
}

function buildPage(doc, gas, built) {
  if (gas) {
    doc = {
      ...doc,
      gas: true,
      secondaryAction: { ...doc.secondaryAction, href: gasDocHref(doc.secondaryAction.href) },
      sourceLink: { ...doc.sourceLink, href: DOCS_REPO_URL + doc.source }
    };
  }
  const ui = UI[doc.lang] || UI.en;
  const source = readFileSync(join(ROOT, doc.source), 'utf8');
  const rendered = renderMarkdown(source, doc, ui);
  const title = doc.title || rendered.title || 'FFM NPI Ops';
  const stats = { sections: rendered.toc.filter((item) => item.level === 2).length };
  const assetPrefix = doc.output.includes('/') ? '../docs/assets' : 'docs/assets';
  const strings = { ...ui, searchPlaceholder: ui.searchPlaceholder };
  const i18nJson = JSON.stringify(strings).replace(/</g, '\\u003c');
  const docLinks = DOCS.map((item) => {
    const href = gas ? `?doc=${item.key}` : relativeOut(item.output, doc);
    const active = item.key === doc.key;
    return `<a class="doc-tab${active ? ' is-active' : ''}" href="${escapeAttr(href)}"${
      active ? ' aria-current="page"' : ''
    }>${escapeHtml(item.key === 'readme' ? 'README' : item.key === 'user-guide' ? 'User guide' : 'SOP')}</a>`;
  }).join('');

  return `<!doctype html>
<html lang="${doc.lang}" data-doc="${doc.key}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${escapeHtml(title)} · FFM NPI Ops Documentation</title>
<meta name="description" content="${escapeAttr(doc.lead)}">
${gas ? `<style>\n${DOCS_CSS}\n</style>` : `<link rel="stylesheet" href="${assetPrefix}/docs.css">`}
<script>
(function () {
  try {
    var saved = localStorage.getItem('ffm-theme');
    var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.classList.add('dark');
  } catch (e) {}
})();
</script>
</head>
<body>
<a class="skip-link" href="#doc-content">${escapeHtml(ui.skip)}</a>
<div class="reading-progress" aria-hidden="true"><span id="reading-progress-fill"></span></div>
<header class="topbar">
  <a class="brand" href="${escapeAttr(gas ? '?doc=readme' : relativeOut('README.html', doc))}">
    <span class="brand-mark" aria-hidden="true">FF</span>
    <span class="brand-text"><strong>FFM NPI Ops</strong><small>Documentation</small></span>
  </a>
  <nav class="doc-tabs" aria-label="${escapeAttr(ui.docsLabel)}">${docLinks}</nav>
  <div class="topbar-actions">
    <label class="doc-search">
      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.2-3.2"/></svg>
      <input id="doc-search" type="search" autocomplete="off" placeholder="${escapeAttr(ui.searchPlaceholder)}" aria-label="${escapeAttr(ui.searchPlaceholder)}">
      <kbd aria-hidden="true">/</kbd>
    </label>
    <button type="button" class="icon-btn" id="theme-toggle" aria-label="${escapeAttr(ui.themeLabel)}" title="${escapeAttr(ui.themeLabel)}">
      <svg class="icon-sun" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
      <svg class="icon-moon" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 7 7 0 0 0 21 12.8Z"/></svg>
    </button>
    <button type="button" class="icon-btn" id="print-doc" aria-label="${escapeAttr(ui.printLabel)}" title="${escapeAttr(ui.printLabel)}">
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9V3h12v6"/><rect x="6" y="14" width="12" height="7" rx="1"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/></svg>
    </button>
    <button type="button" class="icon-btn menu-btn" id="toc-toggle" aria-controls="toc" aria-expanded="false" aria-label="${escapeAttr(ui.menuLabel)}" title="${escapeAttr(ui.menuLabel)}">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>
    </button>
  </div>
</header>
<div class="layout">
  <aside class="sidebar" id="toc">
    <div class="sidebar-head"><span>${escapeHtml(ui.onThisPage)}</span><span class="toc-count">${stats.sections}</span></div>
    <nav class="toc" aria-label="${escapeAttr(ui.onThisPage)}">
      ${renderToc(rendered.toc)}
    </nav>
    <p class="toc-empty-msg" id="toc-empty" hidden>${escapeHtml(ui.tocEmpty)}</p>
    <div class="sidebar-foot">
      <a href="${escapeAttr(doc.sourceLink.href)}">${escapeHtml(ui.markdownSource)} · ${escapeHtml(doc.sourceLink.label)}</a>
      <span>${escapeHtml(ui.generated.replace('{date}', built))}</span>
    </div>
  </aside>
  <main class="main" id="doc-content">
    <article class="doc">
      ${renderHero(doc, stats)}
      ${renderVdo(doc, ui)}
      <p class="search-empty" id="search-empty" role="status" hidden></p>
      <div class="doc-body">
${rendered.html}
      </div>
      <footer class="doc-footer">
        <div>${escapeHtml(ui.footerNote)}</div>
        <div class="footer-links"><a href="${escapeAttr(gas ? '?doc=readme' : relativeOut('README.html', doc))}">README</a><a href="${escapeAttr(
          gas ? '?doc=user-guide' : relativeOut('USER_GUIDE.html', doc)
        )}">User guide</a><a href="${escapeAttr(gas ? '?doc=sop' : relativeOut('docs/SOP.html', doc))}">SOP</a></div>
      </footer>
    </article>
  </main>
</div>
<button type="button" class="back-to-top" id="back-to-top" aria-label="${escapeAttr(ui.backToTop)}" title="${escapeAttr(ui.backToTop)}">
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6"/></svg>
</button>
<script type="application/json" id="doc-i18n">${i18nJson}</script>
${gas ? `<script type="application/json" id="doc-video-map">\n${renderVideoMap(doc)}\n</script>\n<script>\n${DOCS_JS}\n</script>` : `<script src="${assetPrefix}/docs.js"></script>`}
</body>
</html>
`;
}

/**
 * Builds every documentation page in memory and returns `{ output, html }`.
 *
 * Only the CLI below writes files, so drift checks can compare a fresh build
 * with the files on disk without ever rewriting them. Pass `built` to pin the
 * footer date; tests reuse the date already in the generated pages.
 */
export function buildDocs({ built = todayBuilt() } = {}) {
  return DOCS.flatMap((doc) => [
    { output: doc.output, html: buildPage(doc, false, built) },
    { output: GAS_DOC_OUTPUTS[doc.key], html: buildPage(doc, true, built) }
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const built = todayBuilt();
  mkdirSync(join(ROOT, 'docs', 'assets'), { recursive: true });
  for (const page of buildDocs({ built })) {
    const outputPath = join(ROOT, page.output);
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, page.html, 'utf8');
    console.log(`Built ${page.output} (${(Buffer.byteLength(page.html) / 1024).toFixed(1)} KB)`);
  }
  console.log(`Documentation built ${built} — ${DOCS.length} rich HTML pages + ${DOCS.length} Apps Script doc pages`);
}

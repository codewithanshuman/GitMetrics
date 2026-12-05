import { months, summarizeWrap, wrapPersona, type WrapReport } from "../core/wrap/summary";
import { fmt } from "./util";

export type PosterDesign = "builder" | "activity";
export type PosterFormat = "square" | "story";

export const posterSizes = {
  square: { width: 1080, height: 1080 },
  story: { width: 1080, height: 1920 },
};

export function publicWrapLink(report: WrapReport, currentUrl: string) {
  const { pathname, origin } = new URL(currentUrl);
  const url = new URL(pathname, origin);
  url.hash = `wrap/${report.window.year}/${encodeURIComponent(report.login)}`;
  return url.href;
}

export function posterContent(report: WrapReport, design: PosterDesign) {
  const summary = summarizeWrap(report);
  const persona = wrapPersona(report, summary);
  const calendar = Boolean(report.daily);
  const activity = design === "activity";
  const profileCalendar = activity && calendar && report.dailySource === "public-profile";
  const unit = report.mode === "connected" ? "GitHub contributions" : profileCalendar ? "public profile contributions"
    : report.commits === null ? "public PRs and issues opened" : "indexed public commits, PRs and issues";
  const total = profileCalendar ? summary.calendarTotal : summary.total;
  const heading = activity
    ? calendar ? [`${fmt(summary.active)} active`, summary.active === 1 ? "day." : "days."] : ["Activity", "mix."]
    : [persona.name.slice(0, persona.name.lastIndexOf(" ")), persona.name.slice(persona.name.lastIndexOf(" ") + 1)];
  const stats = [
    { label: unit, value: total },
    activity && calendar ? { label: "days in longest streak", value: summary.longest } : { label: "pull requests opened", value: report.pulls },
  ];
  const bars = calendar
    ? summary.byMonth.slice(0, Number(report.window.lastDay.slice(5, 7))).map((value, i) => ({ label: months[i], value }))
    : [...(report.commits === null ? [] : [{ label: "Commits", value: report.commits }]),
      { label: "PRs", value: report.pulls }, { label: "Issues", value: report.issues }];
  const scope = report.mode === "connected" ? "Connected calendar" : profileCalendar ? "Public profile calendar" : "Public activity";
  const date = new Intl.DateTimeFormat("en", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" })
    .format(new Date(report.window.end));
  const description = [
    `GitHub Wrap ${report.window.year} for @${report.login}. ${heading.join(" ")}`,
    `${fmt(stats[0].value)} ${unit}. ${fmt(stats[1].value)} ${stats[1].label}.`,
    ...(activity ? [bars.map(bar => `${bar.label} ${fmt(bar.value)}`).join(", ") + "."] : []),
    `${scope} through ${date} UTC.`,
  ].join(" ");
  return { heading, stats, bars, calendar, scope, date, description };
}

const sans = "system-ui, sans-serif";
const mono = "ui-monospace, monospace";

// This typographic ornament varies by account and builder type. Activity charts use the reported counts separately.
function drawRibbons(ctx: CanvasRenderingContext2D, identity: string, top: number, height: number) {
  let seed = 0;
  for (const char of identity) seed = (seed * 31 + char.charCodeAt(0)) >>> 0;
  const phase = (seed % 180) * Math.PI / 180;
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, top, 720, height);
  ctx.clip();
  ctx.translate(0, top);
  ctx.strokeStyle = "#19392a";
  ctx.lineWidth = 1.9;
  for (let strand = 0; strand < 76; strand++) {
    const t = strand / 75;
    ctx.beginPath();
    for (let x = -8; x <= 728; x += 4) {
      const u = x / 720;
      const wave = Math.sin(u * 5.8 + t * 2.4 + phase) * .21;
      const twist = Math.cos(u * 8.1 - t * 2.2 + phase / 2) * .08;
      const y = height * (.06 + .83 * t + wave + twist);
      if (x === -8) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.restore();
}

function textAt(ctx: CanvasRenderingContext2D, value: string, x: number, y: number, width: number, size: number, face: string, weight = "600") {
  ctx.font = `${weight} ${size}px ${face}`;
  const measured = ctx.measureText(value).width;
  if (measured > width) ctx.font = `${weight} ${size * width / measured}px ${face}`;
  ctx.fillText(value, x, y);
}

function drawBars(ctx: CanvasRenderingContext2D, bars: ReturnType<typeof posterContent>["bars"], top: number, height: number) {
  const left = 43, width = 634;
  const maximum = Math.max(1, ...bars.map(bar => bar.value));
  const step = width / bars.length;
  ctx.font = `600 15px ${mono}`;
  ctx.textAlign = "center";
  ctx.lineWidth = 1;
  for (let i = 0; i < 4; i++) {
    const y = Math.round(top + height * i / 3);
    ctx.fillStyle = "#516287";
    ctx.fillRect(left, y, width, 1);
  }
  bars.forEach((bar, index) => {
    const center = left + step * (index + .5);
    const barWidth = Math.min(102, step * .68);
    const size = Math.round(height * bar.value / maximum);
    const y = top + height - size;
    if (size) {
      ctx.fillStyle = bar.value === maximum ? "#fbbe93" : "#b9caff";
      ctx.fillRect(center - barWidth / 2, y, barWidth, size);
    }
    if ((bars.length <= 4 || bar.value === maximum) && bar.value) {
      ctx.fillStyle = "#ffffff";
      textAt(ctx, fmt(bar.value), center, y - 8, step - 4, 16, mono);
    }
    ctx.fillStyle = "#e3eaf8";
    ctx.font = `500 15px ${mono}`;
    ctx.fillText(bar.label, center, top + height + 23);
  });
  ctx.textAlign = "left";
}

export function renderWrapPoster(canvas: HTMLCanvasElement, report: WrapReport, design: PosterDesign, format: PosterFormat) {
  const { width, height } = posterSizes[format];
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn’t draw the poster.");
  const content = posterContent(report, design);
  const tall = format === "story";
  const activity = design === "activity";
  const ink = activity ? "#f6f6ff" : "#13271c";
  const accent = activity ? "#fbbe93" : ink;
  const logicalHeight = height / 1.5;
  ctx.scale(1.5, 1.5);
  ctx.fillStyle = activity ? "#1a2b50" : "#d9fa89";
  ctx.fillRect(0, 0, 720, logicalHeight);
  ctx.fillStyle = ink;

  const left = 43, right = 677;
  const header = tall ? 89 : 56;
  // The commit mark is drawn locally so poster downloads also work offline and with cross-origin avatars.
  ctx.fillRect(left, header - 11, 32, 3);
  ctx.beginPath();
  ctx.arc(left + 16, header - 9.5, 7, 0, Math.PI * 2);
  ctx.fillStyle = activity ? "#1a2b50" : "#d9fa89";
  ctx.fill();
  ctx.strokeStyle = ink;
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = ink;
  textAt(ctx, "GITMETRICS / GITHUB WRAP", left + 44, header, 466, 18, mono);
  ctx.textAlign = "right";
  textAt(ctx, String(report.window.year), right, header, 100, 21, mono);
  ctx.textAlign = "left";
  ctx.fillRect(left, header + 19, right - left, 1);

  textAt(ctx, `@${report.login}`, left, tall ? 200 : 121, 633, 26, mono, "500");
  const titleTop = tall ? 310 : 209;
  textAt(ctx, content.heading[0], left - 3, titleTop, 640, tall ? 101 : 88, sans, "750");
  ctx.fillStyle = accent;
  textAt(ctx, content.heading[1], left - 1, titleTop + (tall ? 115 : 91), 632, tall ? 127 : 104, "Georgia, serif", "italic");

  if (activity) {
    const barTitle = content.calendar ? "MONTHLY ACTIVITY" : "ACTIVITY BY TYPE";
    textAt(ctx, barTitle, left, tall ? 514 : 342, 628, 16, mono);
    drawBars(ctx, content.bars, tall ? 568 : 375, tall ? 272 : 106);
  } else {
    drawRibbons(ctx, `${report.login}:${content.heading.join(" ")}`, tall ? 501 : 326, tall ? 385 : 187);
  }

  const statsLine = tall ? 952 : 546;
  ctx.fillStyle = ink;
  ctx.fillRect(left, statsLine, right - left, 1);
  content.stats.forEach((stat, index) => {
    const x = index ? 420 : left;
    const maxWidth = index ? 254 : 355;
    textAt(ctx, fmt(stat.value), x, statsLine + (tall ? 97 : 62), maxWidth, tall ? 84 : 57, sans, "740");
    textAt(ctx, stat.label, x + 1, statsLine + (tall ? 133 : 91), maxWidth, tall ? 22 : 19, sans, "500");
  });
  const footer = logicalHeight - (tall ? 82 : 40);
  ctx.fillRect(left, footer - 28, right - left, 1);
  textAt(ctx, content.scope, left, footer, 273, 16, mono);
  ctx.textAlign = "right";
  textAt(ctx, `Through ${content.date} UTC`, right, footer, 335, 16, mono, "500");
  return content.description;
}

export async function saveWrapImage(canvas: HTMLCanvasElement, report: WrapReport, design: PosterDesign, format: PosterFormat) {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(result => result ? resolve(result) : reject(new Error("The poster couldn’t be saved.")), "image/png");
  });
  const link = document.createElement("a");
  const url = URL.createObjectURL(blob);
  link.href = url;
  const suffix = design === "builder" && format === "square" ? "" : `-${design}-${format}`;
  link.download = `gitmetrics-wrap-${report.login}-${report.window.year}${suffix}.png`;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

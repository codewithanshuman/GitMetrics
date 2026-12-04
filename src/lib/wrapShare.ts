import { months, summarizeWrap, wrapPersona, type WrapReport } from "../core/wrap/summary";
import { fmt } from "./util";

export function saveWrapImage(report: WrapReport) {
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 720;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn’t create the share card.");
  const s = summarizeWrap(report), persona = wrapPersona(report, s);
  const background = ctx.createLinearGradient(0, 0, 1200, 720);
  background.addColorStop(0, "#101815");
  background.addColorStop(1, "#143629");
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, 1200, 720);
  ctx.fillStyle = "#ddfd83";
  ctx.font = "500 25px system-ui";
  ctx.fillText(`GITMETRICS / GITHUB WRAP ${report.window.year}`, 70, 78);
  ctx.fillStyle = "#eff7ed";
  ctx.font = "600 42px system-ui";
  ctx.fillText(`@${report.login}`, 70, 149, 1040);
  ctx.font = "700 67px system-ui";
  ctx.fillText(persona.name, 70, 237, 1040);
  ctx.font = "700 112px system-ui";
  ctx.fillText(fmt(s.total), 65, 370, 540);
  ctx.font = "500 26px system-ui";
  ctx.fillText(report.mode === "connected" ? "GitHub contributions" :
    report.commits === null ? "Public PRs and issues opened" : "Public commits, PRs and issues found", 70, 420, 500);
  const bars = report.daily ? s.byMonth.map((value, i) => ({ value, label: months[i] })) :
    [...(report.commits === null ? [] : [{ value: report.commits, label: "Commits" }]), { value: report.pulls, label: "PRs" }, { value: report.issues, label: "Issues" }];
  const ratio = Math.max(1, ...bars.map(bar => bar.value));
  const width = 474 / bars.length;
  for (const [i, bar] of bars.entries()) {
    const height = Math.max(3, 150 * bar.value / ratio);
    ctx.fillStyle = bar.value ? "#c8f774" : "#3b5950";
    ctx.fillRect(650 + i * width, 424 - height, Math.min(48, width - 6), height);
    ctx.fillStyle = "#d1e2d8";
    ctx.font = "15px system-ui";
    ctx.fillText(bar.label, 650 + i * width, 449);
  }
  ctx.fillStyle = "#88a69a";
  ctx.fillRect(70, 520, 1060, 1);
  ctx.fillStyle = "#d1e2d8";
  ctx.font = "500 24px system-ui";
  ctx.fillText(`${fmt(report.pulls)} pull requests  ·  ${fmt(report.issues)} issues`, 70, 578);
  ctx.font = "19px ui-monospace, monospace";
  ctx.fillText(`${report.mode === "connected" ? "Connected calendar" : "Public activity"}  /  Through ${report.window.lastDay} UTC`, 70, 637);
  return new Promise<void>((resolve, reject) => {
    canvas.toBlob(blob => {
      if (!blob) { reject(new Error("The share card couldn’t be saved.")); return; }
      const link = document.createElement("a");
      link.href = URL.createObjectURL(blob);
      link.download = `gitmetrics-wrap-${report.login}-${report.window.year}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      resolve();
    }, "image/png");
  });
}

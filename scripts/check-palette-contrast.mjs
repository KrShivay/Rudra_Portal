import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function parseHex(hex) {
  const clean = hex.trim().replace(/^#/, "");
  if (clean.length === 6) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  throw new Error(`Unsupported hex color: ${hex}`);
}

function channelLuminance(channel) {
  const srgb = channel / 255;
  return srgb <= 0.03928 ? srgb / 12.92 : ((srgb + 0.055) / 1.055) ** 2.4;
}

export function luminance(hex) {
  const [r, g, b] = parseHex(hex);
  return 0.2126 * channelLuminance(r) + 0.7152 * channelLuminance(g) + 0.0722 * channelLuminance(b);
}

export function contrastRatio(fg, bg) {
  const l1 = luminance(fg);
  const l2 = luminance(bg);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

export function checkPalettesContrast(data) {
  const failures = [];
  let checked = 0;

  const check = (label, fg, bg, minRatio) => {
    checked += 1;
    const ratio = contrastRatio(fg, bg);
    if (ratio < minRatio) {
      failures.push({ label, fg, bg, ratio: Number(ratio.toFixed(2)), minRatio });
    }
  };

  for (const [id, preset] of Object.entries(data.palettes)) {
    for (const mode of ["light", "dark"]) {
      const c = preset[mode];
      const sem = data.semantic[mode];
      const prefix = `${id}.${mode}`;

      // on-* pairs (4.5:1)
      check(`${prefix} on-primary on primary`, c["on-primary"], c.primary, 4.5);
      check(`${prefix} on-primary on primary-hover`, c["on-primary"], c["primary-hover"], 4.5);
      check(`${prefix} on-primary on primary-pressed`, c["on-primary"], c["primary-pressed"], 4.5);
      check(`${prefix} on-secondary on secondary`, c["on-secondary"], c.secondary, 4.5);
      check(`${prefix} navigation-text on navigation`, c["navigation-text"], c.navigation, 4.5);
      check(
        `${prefix} navigation-active-text on navigation-active`,
        c["navigation-active-text"],
        c["navigation-active"],
        4.5,
      );

      // Text on background, surface, surface-elevated, surface-subtle (4.5:1)
      for (const bgKey of ["background", "surface", "surface-elevated", "surface-subtle"]) {
        for (const textKey of ["text-primary", "text-secondary", "text-muted"]) {
          check(`${prefix} ${textKey} on ${bgKey}`, c[textKey], c[bgKey], 4.5);
        }
        // Border strong and primary controls on surfaces (3:1)
        check(`${prefix} border-strong on ${bgKey}`, c["border-strong"], c[bgKey], 3.0);
        check(`${prefix} primary on ${bgKey}`, c.primary, c[bgKey], 3.0);
        check(`${prefix} focus-ring on ${bgKey}`, c["focus-ring"], c[bgKey], 3.0);
      }

      // Text Primary & Text Secondary on primary-subtle (4.5:1; §1 rule: never Text Muted)
      for (const textKey of ["text-primary", "text-secondary"]) {
        check(`${prefix} ${textKey} on primary-subtle`, c[textKey], c["primary-subtle"], 4.5);
      }

      // Status colours on their own background and on surface/background (4.5:1)
      for (const status of ["success", "warning", "error", "info"]) {
        check(`${prefix} ${status} on ${status}-bg`, sem[status], sem[`${status}-bg`], 4.5);
        check(`${prefix} ${status} on surface`, sem[status], c.surface, 4.5);
        check(`${prefix} ${status} on background`, sem[status], c.background, 4.5);
      }
    }
  }

  // Neutral surfaces (default chrome)
  for (const mode of ["light", "dark"]) {
    const n = data.neutral[mode];
    const sem = data.semantic[mode];
    const prefix = `neutral.${mode}`;
    check(`${prefix} navigation-text on navigation`, n["navigation-text"], n.navigation, 4.5);
    for (const bgKey of ["background", "surface", "surface-elevated", "surface-subtle"]) {
      for (const textKey of ["text-primary", "text-secondary", "text-muted"]) {
        check(`${prefix} ${textKey} on ${bgKey}`, n[textKey], n[bgKey], 4.5);
      }
      check(`${prefix} border-strong on ${bgKey}`, n["border-strong"], n[bgKey], 3.0);
    }
    for (const status of ["success", "warning", "error", "info"]) {
      check(`${prefix} ${status} on ${status}-bg`, sem[status], sem[`${status}-bg`], 4.5);
      check(`${prefix} ${status} on surface`, sem[status], n.surface, 4.5);
    }
  }

  return { checked, failures };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const palettesJson = JSON.parse(
    readFileSync(join(root, "packages/tokens/palettes.json"), "utf8"),
  );
  const { checked, failures } = checkPalettesContrast(palettesJson);
  if (failures.length > 0) {
    console.error(`Contrast gate failed (${failures.length}/${checked} pairs):`);
    for (const f of failures) {
      console.error(`  FAIL ${f.label}: ${f.fg} on ${f.bg} = ${f.ratio}:1 (min ${f.minRatio}:1)`);
    }
    process.exit(1);
  }
  console.log(`Contrast gate passed: ${checked} pairs checked across all presets (light & dark).`);
}

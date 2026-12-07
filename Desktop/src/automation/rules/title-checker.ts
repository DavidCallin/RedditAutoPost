export interface TitleCheckResult {
  valid: boolean;
  reasons: string[];
}

export function checkTitle(title: string, rules: Record<string, unknown>): TitleCheckResult {
  const reasons: string[] = [];
  const lowerTitle = title.toLowerCase();

  const toList = (value: unknown): string[] =>
    (Array.isArray(value) ? value : []).filter((v): v is string => typeof v === 'string' && v.length > 0);

  const min = rules.title_text_min_length;
  const max = rules.title_text_max_length;

  if (typeof min === 'number' && min > 0 && title.length < min) {
    reasons.push(`titre trop court (${title.length} caractères, minimum ${min})`);
  }
  if (typeof max === 'number' && max > 0 && title.length > max) {
    reasons.push(`titre trop long (${title.length} caractères, maximum ${max})`);
  }

  const required = toList(rules.title_required_strings);
  if (required.length > 0 && !required.some((m) => lowerTitle.includes(m.toLowerCase()))) {
    reasons.push(`le titre doit contenir : ${required.join(' / ')}`);
  }

  const blacklisted = toList(rules.title_blacklisted_strings).filter(
    (m) => lowerTitle.includes(m.toLowerCase())
  );
  if (blacklisted.length > 0) {
    reasons.push(`le titre contient des termes interdits : ${blacklisted.join(', ')}`);
  }

  const regexes = toList(rules.title_regexes);
  if (regexes.length > 0) {
    let validCount = 0;
    let matches = false;
    for (const rx of regexes) {
      let re: RegExp;
      try {
        re = new RegExp(rx, 'i');
      } catch {
        continue;
      }
      validCount++;
      if (re.test(title)) {
        matches = true;
        break;
      }
    }
    if (validCount > 0 && !matches) {
      reasons.push(`le titre ne respecte pas le format imposé (${regexes.join(' | ')})`);
    }
  }

  return { valid: reasons.length === 0, reasons };
}

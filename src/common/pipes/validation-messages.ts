import { ValidationError } from 'class-validator';

/**
 * Turns class-validator's output into sentences a member of staff can
 * read. The defaults name the DTO property ("agreedPrice must be a number
 * conforming to the specified constraints"); a message a DTO wrote itself
 * (`@IsNotEmpty({ message: 'Pick a project.' })`) is kept as written.
 */

const ACRONYMS: Record<string, string> = {
  id: 'ID',
  ids: 'IDs',
  url: 'URL',
};

/** "agreedPrice" → "Agreed price", "leadId" → "Lead", "plotIds" → "Plots". */
export function humanizeField(property: string): string {
  const words = property
    .replace(/[_-]+/g, ' ')
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .trim()
    .split(/\s+/)
    .map((w) => w.toLowerCase());
  // "leadId" reads as "Lead"; a bare "id" stays "ID".
  if (words.length > 1 && (words.at(-1) === 'id' || words.at(-1) === 'ids')) {
    const plural = words.pop() === 'ids';
    if (plural) words[words.length - 1] = pluralize(words[words.length - 1]);
  }
  const text = words.map((w) => ACRONYMS[w] ?? w).join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function pluralize(word: string): string {
  if (ACRONYMS[word + 's']) return word + 's';
  return word.endsWith('s') ? word : word + 's';
}

const sentence = (text: string): string => {
  const t = text.trim();
  if (!t) return t;
  const capped = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(capped) ? capped : `${capped}.`;
};

/** Plain wording for the constraints DTOs use most; anything else is cleaned up generically. */
function friendly(
  constraint: string,
  label: string,
  defaultText: string,
  each: boolean,
): string {
  const subject = each ? `Every value in ${label.toLowerCase()}` : label;
  switch (constraint) {
    case 'isNotEmpty':
    case 'isDefined':
      return `${label} is required.`;
    case 'isNumber':
    case 'isNumberString':
    case 'isDecimal':
      return `${subject} must be a number.`;
    case 'isInt':
      return `${subject} must be a whole number.`;
    case 'isPositive':
      return `${subject} must be greater than 0.`;
    case 'isString':
      return `${subject} must be text.`;
    case 'isBoolean':
      return `${subject} must be yes or no.`;
    case 'isEmail':
      return `${subject} must be a valid email address.`;
    case 'isDate':
    case 'isDateString':
    case 'isISO8601':
      return `${subject} must be a valid date.`;
    case 'isMilitaryTime':
      return `${subject} must be a valid time.`;
    case 'isEnum':
    case 'isIn':
      return `${subject} has a value that isn't allowed.`;
    case 'isArray':
      return `${label} must be a list.`;
    case 'arrayNotEmpty':
    case 'arrayMinSize':
      return `${label} needs at least one item.`;
    case 'isPhoneNumber':
      return `${subject} must be a valid phone number.`;
    case 'isUrl':
      return `${subject} must be a valid link.`;
    case 'isObject':
    case 'nestedValidation':
      return `${label} is not in the right format.`;
    case 'whitelistValidation':
      return `${label} can't be sent here.`;
    default:
      return sentence(defaultText);
  }
}

/** Does this text start with the property name, i.e. is it class-validator's default wording? */
function defaultWordingFor(
  property: string,
  text: string,
): 'plain' | 'each' | null {
  if (text.startsWith(`${property} `)) return 'plain';
  if (text.startsWith(`each value in ${property} `)) return 'each';
  return null;
}

/** One readable line per failed rule, nested DTOs included, duplicates dropped. */
export function validationMessages(
  errors: ValidationError[],
  rowHint = '',
): string[] {
  const out: string[] = [];
  for (const err of errors) {
    const isIndex = /^\d+$/.test(err.property);
    const label = isIndex ? '' : humanizeField(err.property);
    let failed = Object.entries(err.constraints ?? {});
    // A missing field also fails its type rules; "is required" says it all.
    const missing = failed.filter(
      ([c]) => c === 'isNotEmpty' || c === 'isDefined',
    );
    const blank =
      err.value === undefined || err.value === null || err.value === '';
    if (missing.length && blank) failed = missing.slice(0, 1);
    for (const [constraint, text] of failed) {
      const wording = defaultWordingFor(err.property, text);
      const line = wording
        ? friendly(
            constraint,
            label,
            // Generic fallback: swap the raw property for its label.
            text.replace(err.property, label),
            wording === 'each',
          )
        : sentence(text);
      out.push(rowHint ? `${line.replace(/\.$/, '')} ${rowHint}.` : line);
    }
    if (err.children?.length) {
      const hint = isIndex
        ? `(item ${Number(err.property) + 1}${rowHint ? `, ${rowHint.replace(/^\(|\)$/g, '')}` : ''})`
        : rowHint;
      out.push(...validationMessages(err.children, hint));
    }
  }
  return [...new Set(out)];
}

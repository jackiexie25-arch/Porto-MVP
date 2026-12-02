import { copy } from '../copy/en-AU';
import {
  SECTION_DETAIL_KEYS,
  type CardSection,
  type CardSectionKind,
  type Confidence,
  type ContextTag,
  type Cue,
  type Profile,
} from '../data/types';

export const WORDS_PER_MINUTE = 200;
export const LONG_CARD_WORDS = 350;

export interface CardLine {
  /** Worker-facing label, such as "What to do". Absent for single-answer sections. */
  label?: string;
  text: string;
  /** Which question this answers, such as "what_to_do". Absent for single-answer sections. */
  key?: string;
}

export interface CardBlock {
  key: CardSectionKind;
  title: string;
  lines: CardLine[];
}

export interface CardCueMeaning {
  context: string;
  meaning: string;
  whatToDo: string;
  whatToAvoid: string;
  confidence: Confidence;
}

export interface CardCue {
  id: string;
  label: string;
  meanings: CardCueMeaning[];
}

export interface CardModel {
  name: string;
  /** Plain facts: how they communicate, their languages. */
  about: string[];
  /** The family's own "how to connect" note, in their words. The card opens with it. */
  note: string;
  /** Always in the fixed order; a section with no lines is still listed so families can fill it. */
  sections: CardBlock[];
  cues: CardCue[];
  whoToCall: { name: string; phone: string } | null;
  updatedAt: string;
}

/** "sounds, gestures and an AAC device" */
export function joinList(items: readonly string[], conjunction = 'and'): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} ${conjunction} ${items[items.length - 1]}`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** "At home or at mealtimes", "With Grandma", or "" when no context is given. */
export function contextPhrase(tags: readonly ContextTag[], text: string): string {
  const parts: string[] = tags
    .filter((t) => !(t === 'other' && text.trim()))
    .map((t) => copy.labels.contextPhrase[t]);
  if (text.trim()) parts.push(text.trim());
  return parts.length ? capitalise(joinList(parts, 'or')) : '';
}

/** The fields of a stored meaning that a worker reads, with its place already phrased. */
export interface StoredMeaning {
  context_tags: readonly ContextTag[];
  context_text: string;
  meaning: string;
  what_to_do: string;
  what_to_avoid: string;
  confidence: Confidence;
}

/** One meaning as every screen shows it (see MeaningView). */
export function cardMeaning(m: StoredMeaning): CardCueMeaning {
  return {
    context: contextPhrase(m.context_tags, m.context_text),
    meaning: m.meaning,
    whatToDo: m.what_to_do,
    whatToAvoid: m.what_to_avoid,
    confidence: m.confidence,
  };
}

function aboutLines(profile: Profile): string[] {
  const lines: string[] = [];
  if (profile.communication_modes.length) {
    lines.push(
      copy.card.about.communicates(joinList(profile.communication_modes.map((m) => copy.labels.communicationInline[m]))),
    );
  }
  if (profile.languages.length) lines.push(copy.card.about.languages(joinList(profile.languages)));
  return lines;
}

/** Sections with one answer, kept in `body`. The rest keep two or three answers in `details`. */
export function isSingleAnswer(kind: CardSectionKind): kind is 'calms' | 'everyday' | 'avoid' {
  return SECTION_DETAIL_KEYS[kind].length === 0;
}

/** A section's lines as a worker reads them, from what is saved or from a draft still being typed. */
export function sectionLines(kind: CardSectionKind, section: Pick<CardSection, 'body' | 'details'> | undefined): CardLine[] {
  if (!section) return [];
  if (isSingleAnswer(kind)) {
    return section.body.trim() ? [{ text: section.body.trim() }] : [];
  }
  const fields = copy.sectionFields[kind] as Record<string, { worker: string }>;
  return SECTION_DETAIL_KEYS[kind]
    .map((key) => ({ key, label: fields[key]!.worker, text: (section.details[key] ?? '').trim() }))
    .filter((line) => line.text !== '');
}

const ORDER: readonly CardSectionKind[] = ['toileting', 'food_drink', 'overstimulation', 'calms', 'everyday', 'avoid'];

export function pinnedCues(cues: readonly Cue[]): Cue[] {
  return cues
    .filter((c) => c.pinned)
    .sort((a, b) => (a.pin_order ?? 99) - (b.pin_order ?? 99) || a.created_at.localeCompare(b.created_at))
    .slice(0, 5);
}

export function buildCard(profile: Profile, sections: readonly CardSection[], cues: readonly Cue[], fallbackName: string): CardModel {
  const byKind = new Map(sections.map((s) => [s.section, s]));
  const pinned = pinnedCues(cues);
  const stamps = [profile.updated_at, ...sections.map((s) => s.updated_at), ...pinned.map((c) => c.updated_at)];

  return {
    name: profile.display_name.trim() || fallbackName,
    about: aboutLines(profile),
    note: profile.connect_note.trim(),
    sections: ORDER.map((key) => ({
      key,
      title: copy.card.sections[key],
      lines: sectionLines(key, byKind.get(key)),
    })),
    cues: pinned.map((cue) => ({
      id: cue.id,
      label: cue.label,
      meanings: cue.cue_meanings.map(cardMeaning),
    })),
    whoToCall: profile.who_to_call_phone.trim()
      ? { name: profile.who_to_call_name.trim(), phone: profile.who_to_call_phone.trim() }
      : null,
    updatedAt: stamps.reduce((latest, s) => (s > latest ? s : latest), profile.updated_at),
  };
}

/** Every word a worker reads on the card, including headings and labels. */
export function cardText(model: CardModel): string {
  const parts: string[] = [];
  // The note's "From …'s family" attribution is framing, not the family's words, so it isn't counted.
  const about = [...model.about, model.note].filter(Boolean);
  if (about.length) parts.push(copy.card.sections.about(model.name), ...about);
  for (const block of model.sections) {
    if (!block.lines.length) continue;
    parts.push(block.title, ...block.lines.flatMap((l) => (l.label ? [l.label, l.text] : [l.text])));
  }
  if (model.cues.length) parts.push(copy.card.sections.cues);
  for (const cue of model.cues) {
    parts.push(cue.label);
    for (const m of cue.meanings) {
      parts.push(m.context, m.meaning, m.whatToDo, m.whatToAvoid, copy.labels.confidence[m.confidence]);
    }
  }
  if (model.whoToCall) parts.push(copy.card.sections.who, model.whoToCall.name, model.whoToCall.phone);
  return parts.filter(Boolean).join(' ');
}

export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}

export function readingMinutes(words: number): number {
  return Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
}

export function isEmptyCard(model: CardModel): boolean {
  return !model.note && !model.about.length && model.sections.every((s) => !s.lines.length) && !model.cues.length && !model.whoToCall;
}

/** Every part of the card, in the order a worker reads it. */
export type CardPart = 'about' | CardSectionKind | 'cues' | 'who';

export const CARD_PARTS: readonly CardPart[] = ['about', 'toileting', 'food_drink', 'overstimulation', 'calms', 'everyday', 'avoid', 'cues', 'who'];

/** Whether a worker would read anything in this part. */
export function partWritten(model: CardModel, part: CardPart): boolean {
  if (part === 'about') return Boolean(model.note || model.about.length);
  if (part === 'cues') return model.cues.length > 0;
  if (part === 'who') return model.whoToCall !== null;
  return Boolean(model.sections.find((s) => s.key === part)?.lines.length);
}

/** How many questions each part asks, and roughly how long it takes, for "3 questions · about a minute". */
export const PART_SIZE: Record<Exclude<CardPart, 'cues'>, { questions: number; minutes: number }> = {
  about: { questions: 5, minutes: 3 },
  who: { questions: 2, minutes: 1 },
  toileting: { questions: 3, minutes: 1 },
  food_drink: { questions: 3, minutes: 1 },
  overstimulation: { questions: 2, minutes: 1 },
  calms: { questions: 1, minutes: 1 },
  everyday: { questions: 1, minutes: 1 },
  avoid: { questions: 1, minutes: 1 },
};

/** The model with any parts the family is typing swapped in, so previews keep up with every key. */
export function withSectionDrafts(
  model: CardModel,
  drafts: Partial<Record<CardSectionKind, Pick<CardSection, 'body' | 'details'>>>,
): CardModel {
  return {
    ...model,
    sections: model.sections.map((block) => {
      const draft = drafts[block.key];
      return draft ? { ...block, lines: sectionLines(block.key, draft) } : block;
    }),
  };
}

/** Words and reading minutes for the card; minutes is 0 when nothing is written. */
export function cardLength(model: CardModel): { words: number; minutes: number } {
  const words = countWords(cardText(model));
  return { words, minutes: words ? readingMinutes(words) : 0 };
}

export function formatDate(iso: string): string {
  return new Intl.DateTimeFormat('en-AU', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso));
}

/** Splits "English, Auslan , ,Mandarin" into clean entries. */
export function parseLanguages(text: string): string[] {
  return text
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => s.slice(0, 40))
    .slice(0, 10);
}

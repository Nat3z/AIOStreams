import React from 'react';
import { plural, t } from '@lingui/core/macro';
import {
  LuArrowDown,
  LuArrowUp,
  LuX,
  LuGripVertical,
  LuCheck,
} from 'react-icons/lu';
import { Trans } from '@lingui/react/macro';
import { toast } from '@/lib/toast';
import { Select } from '@aiostreams/ui/select';
import { Button, IconButton } from '@aiostreams/ui/button';
import { BasicField } from '@aiostreams/ui/basic-field';
import { cn } from '@aiostreams/ui/core/styling';
import { LANGUAGES, languageName } from '@/lib/languages';
import { focusOn } from '@/lib/input';
import { useSettingsLayer } from '@/lib/settings';
import {
  holdsIn,
  holdsText,
  SettingsRow,
  useSearchHiding,
  type Holds,
} from './settings-card';

export const deviceOnly = (help: string) =>
  `${help} ${t`Kept on this device.`}`;

/** A device setting among a profile's, shown only for this device's own settings. */
export function DeviceOnly({ children }: { children: React.ReactElement }) {
  return useSettingsLayer() ? null : children;
}

export const DOCS_URL = 'https://aiostreams.org';

export const seconds = (count: number) =>
  plural(count, { one: '# second', other: '# seconds' });

export const languageOptions = () =>
  LANGUAGES.map((l) => ({ value: l.code, label: languageName(l) }));

/** Rows in order, each movable by its buttons or by dragging and, unless `fixed`, removable. */
export function OrderedList<T>({
  ui,
  items,
  keyOf,
  nameOf,
  detail,
  controls,
  muted,
  fixed,
  fallbackFocus,
  onChange,
}: {
  ui: string;
  items: T[];
  keyOf: (item: T) => string;
  nameOf: (item: T) => string;
  /** A line under the name. */
  detail?: (item: T) => React.ReactNode;
  /** Before the move buttons. */
  controls?: (item: T, index: number) => React.ReactNode;
  /** Rows shown dimmed, such as hidden ones. */
  muted?: (item: T) => boolean;
  fixed?: boolean;
  /** Takes focus when the last row goes. */
  fallbackFocus?: React.RefObject<HTMLElement | null>;
  onChange: (next: T[]) => void;
}) {
  const list = React.useRef<HTMLOListElement>(null);
  const move = (from: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    onChange(next);
  };
  // Dragged in a draft of its own, so the order is only saved once dropped.
  const [draft, setDraft] = React.useState<T[] | null>(null);
  const dragged = React.useRef<number | null>(null);
  const shown = draft ?? items;
  const grab = (i: number) => (e: React.PointerEvent<HTMLElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    dragged.current = i;
    setDraft(items);
  };
  const drag = (e: React.PointerEvent<HTMLElement>) => {
    const from = dragged.current;
    if (from === null || !draft) return;
    const rows = [...(list.current?.children ?? [])];
    const to = rows.findIndex((row) => {
      const { top, bottom } = row.getBoundingClientRect();
      return e.clientY >= top && e.clientY < bottom;
    });
    if (to === -1 || to === from) return;
    const next = [...draft];
    next.splice(to, 0, ...next.splice(from, 1));
    dragged.current = to;
    setDraft(next);
  };
  const drop = () => {
    if (draft && draft.some((item, i) => item !== items[i])) onChange(draft);
    dragged.current = null;
    setDraft(null);
  };
  // A removed row takes focus with it, so the next row's button takes it over.
  const removed = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    const at = removed.current;
    if (at === null) return;
    removed.current = null;
    const left =
      list.current?.querySelectorAll<HTMLElement>('[data-name=remove]');
    const next =
      left?.[Math.min(at, left.length - 1)] ?? fallbackFocus?.current;
    if (next) focusOn(next);
  }, [items, fallbackFocus]);
  const remove = (at: number) => {
    removed.current = at;
    onChange(items.filter((_, i) => i !== at));
  };
  const button = (
    name: string,
    label: string,
    icon: React.ReactElement,
    onClick: () => void,
    dim = false
  ) => (
    <IconButton
      data-name={name}
      size="sm"
      intent={name === 'remove' ? 'alert-subtle' : 'gray-subtle'}
      // Enabled at the ends, as a remote's focus can't rest on a disabled button.
      className={cn('size-8 shrink-0 rounded-full', dim && 'opacity-40')}
      icon={icon}
      aria-label={label}
      aria-disabled={dim || undefined}
      onClick={onClick}
    />
  );
  if (!shown.length) return null;
  return (
    <ol ref={list} data-ui={ui} className="space-y-1">
      {shown.map((item, i) => {
        const name = nameOf(item);
        return (
          <li
            key={keyOf(item)}
            className={cn(
              'flex items-center gap-2 rounded-xl bg-[--subtle] py-1 ps-1 pe-1',
              draft && dragged.current === i && 'ring-1 ring-[--brand]'
            )}
          >
            <span
              data-name="grip"
              aria-hidden
              className="flex size-8 shrink-0 cursor-grab touch-none items-center justify-center text-[--muted] active:cursor-grabbing"
              onPointerDown={grab(i)}
              onPointerMove={drag}
              onPointerUp={drop}
              onPointerCancel={drop}
            >
              <LuGripVertical />
            </span>
            <span className="w-4 shrink-0 text-sm tabular-nums text-[--muted]">
              {i + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span
                className={cn(
                  'block truncate text-sm',
                  muted?.(item) && 'text-[--muted] line-through'
                )}
              >
                {name}
              </span>
              {detail && (
                <span className="block truncate text-xs text-[--muted]">
                  {detail(item)}
                </span>
              )}
            </span>
            {controls?.(item, i)}
            {button(
              'up',
              t`Move ${name} up`,
              <LuArrowUp />,
              () => move(i, i - 1),
              i === 0
            )}
            {button(
              'down',
              t`Move ${name} down`,
              <LuArrowDown />,
              () => move(i, i + 1),
              i === items.length - 1
            )}
            {!fixed &&
              button('remove', t`Remove ${name}`, <LuX />, () => remove(i))}
          </li>
        );
      })}
    </ol>
  );
}

/** Languages in order, each movable, with a picker for another. */
export function LanguageList({
  label,
  help,
  options,
  value,
  max,
  fixed,
  actions,
  muted,
  onChange,
}: {
  label: string;
  help: string;
  options: { value: string; label: string }[];
  value: string[];
  /** One for a server that keeps only Jellyfin's single language. */
  max?: number;
  /** Every option always listed, only reordered. */
  fixed?: boolean;
  /** More buttons for a row, before its arrows. */
  actions?: (code: string, name: string) => React.ReactNode;
  /** Rows shown dimmed, such as hidden ones. */
  muted?: (code: string) => boolean;
  onChange: (next: string[]) => void;
}) {
  const add = React.useRef<HTMLButtonElement>(null);
  const nameOf = (code: string) =>
    options.find((o) => o.value === code)?.label ?? code;
  return (
    <BasicField label={label} help={help}>
      <OrderedList
        ui="language-list"
        items={value}
        keyOf={(code) => code}
        nameOf={nameOf}
        controls={actions && ((code) => actions(code, nameOf(code)))}
        muted={muted}
        fixed={fixed}
        fallbackFocus={add}
        onChange={onChange}
      />
      {!fixed && (max === undefined || value.length < max) && (
        <Select
          ref={add}
          // A picker that adds, not a field: nothing to clear, nothing a form waits on.
          clearable={false}
          placeholder={
            value.length ? t`Add another language` : t`Add a language`
          }
          options={options.filter((o) => !value.includes(o.value))}
          value=""
          onValueChange={(v) => v && onChange([...value, v])}
        />
      )}
    </BasicField>
  );
}

export function FilesRow({
  label,
  help,
  accept,
  addLabel,
  names,
  add,
  remove,
}: {
  label: string;
  help: string;
  accept: string;
  addLabel: string;
  /** Null until they are read. */
  names: string[] | null;
  add(file: File): Promise<unknown>;
  remove(name: string): Promise<unknown>;
}) {
  const picker = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const run = (task: Promise<unknown>) => {
    setBusy(true);
    task
      .catch((e: Error) => toast.error(e.message))
      .finally(() => setBusy(false));
  };
  return (
    <div className="flex flex-col gap-3">
      <SettingsRow label={label} help={help}>
        <input
          ref={picker}
          type="file"
          accept={accept}
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) run(add(file));
          }}
        />
        <Button
          intent="gray-outline"
          className="w-full rounded-full sm:w-auto"
          disabled={names === null || busy}
          onClick={() => picker.current?.click()}
        >
          {addLabel}
        </Button>
      </SettingsRow>
      {names?.map((name) => (
        <div key={name} className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate font-mono text-sm">{name}</span>
          <Button
            intent="gray-outline"
            size="sm"
            className="flex-none rounded-full"
            disabled={busy}
            onClick={() => run(remove(name))}
          >
            <Trans>Remove</Trans>
          </Button>
        </div>
      ))}
    </div>
  );
}

export function ShaderFilesRow({
  help,
  accept,
  read,
  add,
  remove,
}: {
  help: string;
  accept: string;
  read(): Promise<string[]>;
  add(name: string, text: string): Promise<string[]>;
  remove(name: string): Promise<string[]>;
}) {
  const [names, setNames] = React.useState<string[] | null>(null);
  React.useEffect(() => {
    read().then(setNames, () => setNames([]));
  }, [read]);
  return (
    <FilesRow
      label={t`Shaders`}
      help={help}
      accept={accept}
      addLabel={t`Add a shader`}
      names={names}
      add={(file) =>
        file
          .text()
          .then((text) => add(file.name, text))
          .then(setNames)
      }
      remove={(name) => remove(name).then(setNames)}
    />
  );
}

/** A headed group of answers, each labelled to its side on wider screens. */
export function AnswerGroup({
  name,
  title,
  holds,
  description,
  children,
}: {
  /** `data-name`, which custom CSS matches, so it stays in English. */
  name: string;
  title: string;
  /** Where its settings are kept, said under the title unless `description` says more. */
  holds?: Holds;
  description?: string;
  children: React.ReactNode;
}) {
  const layer = useSettingsLayer();
  const root = React.useRef<HTMLElement>(null);
  useSearchHiding(root, title, '[data-ui=settings-answer]');
  if (!holdsIn(layer, holds)) return null;
  return (
    <section
      ref={root}
      data-ui="settings-card"
      data-name={name}
      className="space-y-5"
    >
      <div>
        <p data-ui="settings-card-title" className="font-semibold">
          {title}
        </p>
        <p
          data-ui="settings-card-description"
          className="text-sm text-[--muted]"
        >
          {description ?? (holds && holdsText(layer, holds))}
        </p>
      </div>
      {children}
    </section>
  );
}

export function Answer({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div
      data-ui="settings-answer"
      className="grid grid-cols-1 gap-3 border-t border-white/10 pt-5 md:grid-cols-[9rem,minmax(0,1fr)] md:gap-6"
    >
      <p className="text-sm font-medium text-[--muted] md:pt-1.5">{label}</p>
      <div className="min-w-0 space-y-4">
        {children}
        {help && <p className="-mt-2 text-sm text-[--muted]">{help}</p>}
      </div>
    </div>
  );
}

/** Choices as pills, several on when `multiple`; the one pointed at or focused is passed to `onPeek`. */
export function Pills({
  label,
  options,
  isOn,
  onPick,
  onPeek,
  multiple = false,
  stacked = false,
}: {
  label: string;
  options: { value: string; label: string }[];
  isOn: (value: string) => boolean;
  onPick: (value: string) => void;
  /** Null once none is. */
  onPeek?: (value: string | null) => void;
  multiple?: boolean;
  /** One under another, in two columns when there are many. */
  stacked?: boolean;
}) {
  return (
    <div
      role={multiple ? 'group' : 'radiogroup'}
      aria-label={label}
      onMouseLeave={() => onPeek?.(null)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) onPeek?.(null);
      }}
      className={cn(
        stacked
          ? cn('grid gap-2', options.length > 3 && 'grid-cols-2')
          : 'flex flex-wrap gap-2'
      )}
    >
      {options.map((o) => {
        const on = isOn(o.value);
        return (
          <button
            key={o.value}
            type="button"
            role={multiple ? undefined : 'radio'}
            aria-checked={multiple ? undefined : on}
            aria-pressed={multiple ? on : undefined}
            onClick={() => {
              onPick(o.value);
              onPeek?.(null);
            }}
            onMouseEnter={() => onPeek?.(o.value)}
            onFocus={() => onPeek?.(o.value)}
            className={cn(
              'flex items-center gap-2 rounded-full border text-start text-sm font-medium transition active:scale-[0.98]',
              stacked ? 'px-4 py-2.5' : 'px-4 py-1.5',
              on
                ? 'border-[--brand] bg-brand-500/15'
                : 'border-white/15 hover:bg-white/10'
            )}
          >
            {stacked ? (
              <>
                <span className="flex-1">{o.label}</span>
                {on && <LuCheck className="flex-none" />}
              </>
            ) : (
              <>
                {on && <LuCheck />}
                {o.label}
              </>
            )}
          </button>
        );
      })}
    </div>
  );
}

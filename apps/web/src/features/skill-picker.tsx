import { useId, useState } from 'react';
import { X } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { get, qs } from '../lib/api';
import { useDebounced } from '../hooks/use-debounced';

export interface SkillOption {
  id: string;
  name: string;
}

/** Accessible combobox for choosing skills from the managed taxonomy (no free text). */
export function SkillPicker({
  value,
  onChange,
  max = 15,
  label = 'Skills',
}: {
  value: SkillOption[];
  onChange: (v: SkillOption[]) => void;
  max?: number;
  label?: string;
}) {
  const id = useId();
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const q = useDebounced(text, 200);
  const { data = [] } = useQuery({
    queryKey: ['skills', q],
    queryFn: () => get<SkillOption[]>(`/taxonomy/skills${qs({ q, limit: 12 })}`),
    enabled: open,
  });
  const options = data.filter((s) => !value.some((v) => v.id === s.id));
  const add = (s: SkillOption) => {
    if (value.length >= max) return;
    onChange([...value, { id: s.id, name: s.name }]);
    setText('');
    setActive(0);
  };
  return (
    <div>
      <label htmlFor={id} className="text-sm font-medium text-ink">
        {label}
      </label>
      <div className="mt-1.5 flex flex-wrap gap-1.5">
        {value.map((s) => (
          <span
            key={s.id}
            className="inline-flex h-7 items-center gap-1 rounded-xs border border-line bg-paper pl-2 pr-1 font-mono text-2xs text-ink"
          >
            {s.name}
            <button
              type="button"
              aria-label={`Remove ${s.name}`}
              onClick={() => onChange(value.filter((v) => v.id !== s.id))}
              className="rounded-xs p-0.5 text-ink-3 hover:bg-sunken hover:text-ink"
            >
              <X className="size-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="relative mt-2">
        <input
          id={id}
          role="combobox"
          aria-expanded={open && options.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          aria-activedescendant={
            open && options[active] ? `${id}-opt-${options[active].id}` : undefined
          }
          value={text}
          disabled={value.length >= max}
          placeholder={value.length >= max ? `Maximum ${max} skills` : 'Type to search skills'}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 120)}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setActive(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setActive((a) => Math.min(a + 1, options.length - 1));
            }
            if (e.key === 'ArrowUp') {
              e.preventDefault();
              setActive((a) => Math.max(a - 1, 0));
            }
            if (e.key === 'Enter' && options[active]) {
              e.preventDefault();
              add(options[active]);
            }
            if (e.key === 'Escape') setOpen(false);
          }}
          className="h-10 w-full rounded-sm border border-line-strong bg-surface px-3 text-sm focus:border-pine focus:outline-none disabled:bg-sunken"
        />
        {open && options.length > 0 ? (
          <ul
            id={`${id}-list`}
            role="listbox"
            className="absolute z-[var(--z-dropdown)] mt-1 max-h-60 w-full overflow-auto rounded-sm border border-line bg-surface py-1 shadow-overlay"
          >
            {options.map((s, i) => (
              <li
                key={s.id}
                id={`${id}-opt-${s.id}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  add(s);
                }}
                className={`cursor-pointer px-3 py-1.5 font-mono text-xs ${i === active ? 'bg-sunken text-ink' : 'text-ink-2'}`}
              >
                {s.name}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
      <p className="mt-1 text-2xs text-ink-3">
        {value.length} of {max} selected
      </p>
    </div>
  );
}

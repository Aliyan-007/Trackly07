import { useId } from 'react';
import { Check } from '../shared/Icons';

export const JOURNAL_MOODS = ['Reflective', 'Calm', 'Happy', 'Focused', 'Tired'] as const;

const moodClass = (mood: string) => mood.toLowerCase();

/** A compact segmented mood picker; the value remains the existing journal field. */
export function MoodSelector({
  value,
  onChange,
}: {
  value: string;
  onChange: (mood: string) => void;
}) {
  const labelId = useId();
  return (
    <div className="mood-selector-field">
      <span className="mood-selector-label" id={labelId}>
        Mood
      </span>
      <div className="mood-selector" role="group" aria-labelledby={labelId}>
        {JOURNAL_MOODS.map((mood) => {
          const selected = value === mood;
          return (
            <button
              type="button"
              key={mood}
              className={`mood-option mood-${moodClass(mood)}${selected ? ' selected' : ''}`}
              aria-pressed={selected}
              onClick={() => onChange(mood)}
            >
              <span className="mood-dot" aria-hidden="true" />
              {mood}
              {selected && <Check size={14} aria-hidden="true" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}

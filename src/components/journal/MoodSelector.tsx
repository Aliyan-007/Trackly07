import { useId } from 'react';

export const JOURNAL_MOODS = ['Reflective', 'Calm', 'Happy', 'Focused', 'Tired'] as const;

/** Native select keeps every mood available without a permanent button grid. */
export function MoodSelector({
  value,
  onChange,
  disabled = false,
}: {
  value: string;
  onChange: (mood: string) => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="mood-selector-field">
      <label className="mood-selector-label" htmlFor={id}>
        Mood
      </label>
      <select
        id={id}
        className="mood-select"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {JOURNAL_MOODS.map((mood) => (
          <option key={mood} value={mood}>
            {mood}
          </option>
        ))}
      </select>
    </div>
  );
}

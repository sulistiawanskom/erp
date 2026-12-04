import { useRef, type ChangeEvent, type InputHTMLAttributes } from "react";

interface RupiahInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value: string;
  onValueChange: (value: string) => void;
}

function formatThousands(value: string): string {
  const digits = value.replace(/\D/g, "");
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function RupiahInput({ value, onValueChange, className = "", ...props }: RupiahInputProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const caret = input.selectionStart ?? input.value.length;
    const digitsBeforeCaret = input.value.slice(0, caret).replace(/\D/g, "").length;
    const nextValue = input.value.replace(/\D/g, "");
    onValueChange(nextValue);

    requestAnimationFrame(() => {
      if (!inputRef.current) return;
      const formatted = formatThousands(nextValue);
      let nextCaret = 0;
      let digitsSeen = 0;
      while (nextCaret < formatted.length && digitsSeen < digitsBeforeCaret) {
        const character = formatted[nextCaret];
        if (character === undefined) break;
        if (/\d/.test(character)) digitsSeen += 1;
        nextCaret += 1;
      }
      inputRef.current.setSelectionRange(nextCaret, nextCaret);
    });
  }

  return (
    <input
      {...props}
      ref={inputRef}
      className={`text-input rupiah-input ${className}`}
      type="text"
      inputMode="numeric"
      value={formatThousands(value)}
      onChange={handleChange}
    />
  );
}
